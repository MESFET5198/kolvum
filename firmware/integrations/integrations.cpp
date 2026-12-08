#include <WiFi.h>
#include <WebServer.h>
#include <HTTPClient.h>
#include <ESPmDNS.h>
#include <esp_system.h>
#if __has_include(<esp_mac.h>)
#include <esp_mac.h>   /* esp_read_mac moved here in ESP-IDF 5 (Arduino core 3.x) */
#endif
#include <ArduinoJson.h>
#include "app.h"
#include "uid_format.h"

static bool canWriteChecked = false;
static bool canWriteColour = false;
static bool spoolmanFieldsEnsured = false;

static void sendJson(WebServer& server, const String& body, int code = 200) {
  server.send(code, "application/json", body);
}

static bool rejectIfBusy(WebServer& server) {
  if (!measurementBusy) return false;
  sendJson(server, "{\"ok\":false,\"error\":\"busy\"}", 503);
  return true;
}

static void sendProxyErr(WebServer& server, const char* where, int httpCode, const char* msg) {
  JsonDocument d;
  d["ok"] = false;
  d["where"] = where;
  d["http"] = httpCode < 0 ? 0 : httpCode;
  d["msg"] = msg ? msg : "request failed";
  String out;
  serializeJson(d, out);
  sendJson(server, out, 502);
}

static void formatCardUid(JsonVariantConst v, char* out, size_t outSize) {
  out[0] = 0;
  if (v.is<JsonArrayConst>()) {
    uint8_t bytes[16];
    size_t n = 0;
    for (JsonVariantConst elem : v.as<JsonArrayConst>()) {
      if (n >= sizeof(bytes)) break;
      int val = elem | -1;
      if (val < 0 || val > 255) { out[0] = 0; return; }
      bytes[n++] = (uint8_t)val;
    }
    formatCardUidFromBytes(bytes, n, out, outSize);
  } else if (v.is<uint64_t>()) {
    formatCardUidFromU64(v.as<uint64_t>(), out, outSize);
  } else if (v.is<int64_t>()) {
    int64_t s = v.as<int64_t>();
    formatCardUidFromU64(s > 0 ? uint64_t(s) : 0, out, outSize);
  } else if (v.is<const char*>()) {
    formatCardUidFromStr(v.as<const char*>(), out, outSize);
  }
}

static bool isSafeHexUid(const char* s) {
  if (!s || !*s || strlen(s) > 32) return false;
  for (const char* p = s; *p; p++) {
    if (!isxdigit((unsigned char)*p)) return false;
  }
  return true;
}

static void deviceIdHex(char* out, size_t outSize) {
  uint8_t mac[6] = {0};
  esp_read_mac(mac, ESP_MAC_WIFI_STA);
  formatDeviceIdFromMac(mac, out, outSize);
}

static String urlEncode(const String& s) {
  String out;
  out.reserve(s.length() * 2);
  const char* hex = "0123456789ABCDEF";
  for (size_t i = 0; i < s.length(); i++) {
    unsigned char c = (unsigned char)s[i];
    if (isalnum(c) || c == '-' || c == '_' || c == '.' || c == '~') {
      out += char(c);
    } else {
      out += '%';
      out += hex[(c >> 4) & 0xF];
      out += hex[c & 0xF];
    }
  }
  return out;
}

static String u1BaseUrl() {
  String host(integrations.u1Host);
  host.trim();
  if (host.startsWith("http://")) host = host.substring(7);
  if (host.startsWith("https://")) return "";
  int slash = host.indexOf('/');
  if (slash >= 0) host = host.substring(0, slash);
  if (!host.length()) return "";
  uint16_t port = integrations.u1Port ? integrations.u1Port : 80;
  return "http://" + host + (port == 80 ? String("") : ":" + String(port));
}

static String spoolmanBaseUrl() {
  String u(integrations.spoolmanUrl);
  u.trim();
  while (u.endsWith("/")) u.remove(u.length() - 1);
  if (!u.startsWith("http://")) return "";
  return u;
}

/* allowRetry=false MUST be used for non-idempotent POST creates (e.g. Spoolman vendor/filament/spool). */
static bool httpRequestWithRetry(const char* method, const String& url, const char* apiKey,
                                 const String& reqBody, String& respBody, int& httpCode,
                                 bool allowRetry = true) {
  if (!url.startsWith("http://")) {
    httpCode = 0;
    respBody = "only http:// URLs are allowed";
    return false;
  }
  const uint8_t maxAttempts = allowRetry ? 2 : 1;
  for (uint8_t attempt = 0; attempt < maxAttempts; attempt++) {
    WiFiClient client;
    HTTPClient http;
    http.setConnectTimeout(PROXY_TIMEOUT_MS);
    http.setTimeout(PROXY_TIMEOUT_MS);
    if (!http.begin(client, url)) {
      httpCode = 0;
      respBody = "http begin failed";
      continue;
    }
    if (apiKey && apiKey[0]) http.addHeader("X-Api-Key", apiKey);
    if (reqBody.length() > 0 || !strcmp(method, "POST") || !strcmp(method, "PATCH")) {
      http.addHeader("Content-Type", "application/json");
    }
    int code = 0;
    if (!strcmp(method, "GET")) code = http.GET();
    else if (!strcmp(method, "POST")) code = http.POST(reqBody);
    else if (!strcmp(method, "PATCH")) code = http.PATCH(reqBody);
    else code = http.sendRequest(method, reqBody);
    httpCode = code;
    if (code > 0) {
      respBody = http.getString();
      http.end();
      if (allowRetry && code >= 500 && attempt == 0) continue;
      return true;
    }
    respBody = http.errorToString(code);
    http.end();
  }
  return false;
}

/* Stream GET response directly into ArduinoJson with a Filter so large tables never buffer a full String in RAM. */
static bool httpGetJsonFiltered(const String& url, const char* apiKey, const JsonDocument& filter,
                                JsonDocument& outDoc, int& httpCode, String& errMsg) {
  if (!url.startsWith("http://")) {
    httpCode = 0;
    errMsg = "only http:// URLs are allowed";
    return false;
  }
  for (uint8_t attempt = 0; attempt < 2; attempt++) {
    WiFiClient client;
    HTTPClient http;
    http.setConnectTimeout(PROXY_TIMEOUT_MS);
    http.setTimeout(PROXY_TIMEOUT_MS);
    if (!http.begin(client, url)) {
      httpCode = 0;
      errMsg = "http begin failed";
      continue;
    }
    if (apiKey && apiKey[0]) http.addHeader("X-Api-Key", apiKey);
    int code = http.GET();
    httpCode = code;
    if (code > 0) {
      if (code >= 500 && attempt == 0) {
        http.end();
        continue;
      }
      if (code < 200 || code >= 300) {
        errMsg = "HTTP " + String(code);
        http.end();
        return false;
      }
      outDoc.clear();
      DeserializationError derr = deserializeJson(outDoc, http.getStream(), DeserializationOption::Filter(filter));
      http.end();
      if (derr) {
        errMsg = String("JSON parse failed: ") + derr.c_str();
        return false;
      }
      return true;
    }
    errMsg = http.errorToString(code);
    http.end();
  }
  return false;
}

static void integrationsGetHandler(WebServer& server) {
  JsonDocument d;
  d["u1_host"] = integrations.u1Host;
  d["u1_port"] = integrations.u1Port ? integrations.u1Port : 80;
  d["u1_api_key_set"] = integrations.u1ApiKey[0] != 0;
  d["u1_api_key_masked"] = integrations.u1ApiKey[0] ? "****" : "";
  d["spoolman_url"] = integrations.spoolmanUrl;
  String out;
  serializeJson(d, out);
  sendJson(server, out);
}

static void integrationsPostHandler(WebServer& server) {
  JsonDocument req;
  if (deserializeJson(req, server.arg("plain"))) {
    sendJson(server, "{\"ok\":false,\"error\":\"bad json\"}", 400);
    return;
  }
  if (req["u1_host"].is<const char*>()) {
    String h = req["u1_host"].as<const char*>();
    h.trim();
    if (h.startsWith("https://")) { sendJson(server, "{\"ok\":false,\"error\":\"http only\"}", 400); return; }
    snprintf(integrations.u1Host, sizeof(integrations.u1Host), "%s", h.c_str());
  }
  if (req["u1_port"].is<int>()) {
    int p = req["u1_port"].as<int>();
    if (p < 1 || p > 65535) { sendJson(server, "{\"ok\":false,\"error\":\"invalid port\"}", 400); return; }
    integrations.u1Port = uint16_t(p);
  }
  if (req["u1_api_key"].is<const char*>()) {
    const char* k = req["u1_api_key"].as<const char*>();
    if (strcmp(k, "****") != 0) snprintf(integrations.u1ApiKey, sizeof(integrations.u1ApiKey), "%s", k);
  }
  if (req["spoolman_url"].is<const char*>()) {
    String s = req["spoolman_url"].as<const char*>();
    s.trim();
    while (s.endsWith("/")) s.remove(s.length() - 1);
    if (s.length() && !s.startsWith("http://")) {
      sendJson(server, "{\"ok\":false,\"error\":\"spoolman_url must start with http://\"}", 400);
      return;
    }
    snprintf(integrations.spoolmanUrl, sizeof(integrations.spoolmanUrl), "%s", s.c_str());
    spoolmanFieldsEnsured = false;
  }
  canWriteChecked = false;
  storageSaveIntegrations();
  integrationsGetHandler(server);
}

static void u1DiscoverHandler(WebServer& server) {
  if (rejectIfBusy(server)) return;
  JsonDocument d;
  d["ok"] = true;
  JsonArray hosts = d["hosts"].to<JsonArray>();
  if (WiFi.status() == WL_CONNECTED) {
    int n = MDNS.queryService("moonraker", "tcp");
    for (int i = 0; i < n && i < 8; i++) {
      JsonObject o = hosts.add<JsonObject>();
      o["name"] = MDNS.hostname(i);
      #if ESP_ARDUINO_VERSION_MAJOR >= 3
      o["ip"] = MDNS.address(i).toString();
#else
      o["ip"] = MDNS.IP(i).toString();
#endif
      o["port"] = MDNS.port(i);
    }
  }
  String out;
  serializeJson(d, out);
  sendJson(server, out);
}

static void probeCanWriteColour(const String& base) {
  if (canWriteChecked) return;
  String body;
  int code = 0;
  bool ok = httpRequestWithRetry("GET", base + "/printer/filament_detect/set", integrations.u1ApiKey, "", body, code, true);
  canWriteColour = ok && code > 0 && code != 404;
  canWriteChecked = true;
}

static void u1ChannelsHandler(WebServer& server) {
  if (rejectIfBusy(server)) return;
  String base = u1BaseUrl();
  if (!base.length()) { sendProxyErr(server, "u1", 0, "U1 host not configured"); return; }

  JsonDocument filter;
  filter["result"]["status"]["filament_detect"]["info"] = true;
  filter["result"]["status"]["filament_detect"]["state"] = true;
  filter["result"]["status"]["print_task_config"]["filament_exist"] = true;
  filter["result"]["status"]["print_task_config"]["filament_vendor"] = true;
  filter["result"]["status"]["print_task_config"]["filament_type"] = true;
  filter["result"]["status"]["print_task_config"]["filament_sub_type"] = true;
  filter["result"]["status"]["print_task_config"]["filament_color_rgba"] = true;
  filter["result"]["status"]["print_task_config"]["filament_official"] = true;
  filter["result"]["status"]["print_task_config"]["filament_sku"] = true;
  filter["result"]["status"]["print_stats"]["state"] = true;
  JsonDocument parsed;
  int code = 0;
  String err;
  String url = base + "/printer/objects/query?filament_detect=info,state&print_task_config=filament_exist,filament_vendor,filament_type,filament_sub_type,filament_color_rgba,filament_official,filament_sku&print_stats=state";
  if (!httpGetJsonFiltered(url, integrations.u1ApiKey, filter, parsed, code, err)) {
    sendProxyErr(server, "u1", code, err.c_str());
    return;
  }

  probeCanWriteColour(base);

  JsonDocument out;
  out["ok"] = true;
  out["reachable"] = true;
  const char* pstate = parsed["result"]["status"]["print_stats"]["state"] | "standby";
  out["printing"] = !strcmp(pstate, "printing") || !strcmp(pstate, "paused");
  out["print_state"] = pstate;
  out["can_write_colour"] = canWriteColour;

  JsonArray chArr = out["channels"].to<JsonArray>();
  JsonArrayConst info = parsed["result"]["status"]["filament_detect"]["info"].as<JsonArrayConst>();
  JsonObjectConst ptc = parsed["result"]["status"]["print_task_config"].as<JsonObjectConst>();
  for (uint8_t i = 0; i < 4; i++) {
    JsonObjectConst src = (i < info.size()) ? info[i].as<JsonObjectConst>() : JsonObjectConst();
    JsonObject c = chArr.add<JsonObject>();
    const char* vendor = src["VENDOR"] | "NONE";
    const char* manufacturer = src["MANUFACTURER"] | "NONE";
    const char* mtype = src["MAIN_TYPE"] | "NONE";
    const char* stype = src["SUB_TYPE"] | "NONE";
    char uidHex[24];
    formatCardUid(src["CARD_UID"], uidHex, sizeof(uidHex));
    bool fdEmpty = (!strcmp(vendor, "NONE") || !vendor[0]) && uidHex[0] == 0;
    bool empty = fdEmpty;
    char rgbHex[8];
    formatRgbHex(src["RGB_1"] | 0xFFFFFFUL, rgbHex, sizeof(rgbHex));
    int alpha = src["ALPHA"] | 255;
    bool official = src["OFFICIAL"] | false;
    int sku = src["SKU"] | 0;

    /* On stock U1 firmware, user-configured (non-RFID / 3rd-party) channels live in
     * print_task_config while filament_detect.info[i] stays VENDOR="NONE", CARD_UID=0. */
    if (fdEmpty && !ptc.isNull()) {
      bool ptcExist = ptc["filament_exist"][i] | false;
      const char* pv = ptc["filament_vendor"][i] | "";
      const char* pt = ptc["filament_type"][i] | "";
      const char* ps = ptc["filament_sub_type"][i] | "";
      const char* prgba = ptc["filament_color_rgba"][i] | "";
      if (ptcExist || (pv[0] && strcmp(pv, "NONE")) || (pt[0] && strcmp(pt, "NONE"))) {
        empty = false;
        vendor = pv[0] ? pv : "Generic";
        manufacturer = vendor;
        mtype = pt[0] ? pt : "NONE";
        stype = ps[0] ? ps : "NONE";
        if (strlen(prgba) >= 6) {
          for (int k = 0; k < 6; k++) rgbHex[k] = (char)toupper((unsigned char)prgba[k]);
          rgbHex[6] = 0;
        }
        if (strlen(prgba) >= 8) {
          char aBuf[3] = {prgba[6], prgba[7], 0};
          alpha = (int)strtol(aBuf, nullptr, 16);
        }
        official = ptc["filament_official"][i] | false;
        sku = ptc["filament_sku"][i] | 0;
      }
    }

    c["channel"] = i;
    c["empty"] = empty;
    c["vendor"] = vendor;
    c["manufacturer"] = manufacturer;
    c["type"] = mtype;
    c["subtype"] = stype;
    c["rgb_hex"] = rgbHex;
    c["alpha"] = alpha;
    c["official"] = official;
    if (uidHex[0]) c["card_uid"] = uidHex;
    else c["card_uid"] = nullptr;
    c["sku"] = sku;
  }

  JsonArray stOut = out["state_raw"].to<JsonArray>();
  JsonArrayConst stIn = parsed["result"]["status"]["filament_detect"]["state"].as<JsonArrayConst>();
  for (JsonVariantConst v : stIn) stOut.add(v);

  String json;
  serializeJson(out, json);
  sendJson(server, json);
}

static bool moonrakerDbGet(const String& base, const String& key, JsonDocument& valOut, bool& found, int& httpCode, String& errMsg) {
  found = false;
  String resp;
  String url = base + "/server/database/item?namespace=filament_optics&key=" + key;
  if (!httpRequestWithRetry("GET", url, integrations.u1ApiKey, "", resp, httpCode, true)) {
    errMsg = resp;
    return false;
  }
  if (httpCode == 404) return true;
  if (httpCode < 200 || httpCode >= 300) { errMsg = "database GET failed"; return false; }
  JsonDocument doc;
  if (deserializeJson(doc, resp)) { errMsg = "invalid database JSON"; return false; }
  if (!doc["result"]["value"].isNull()) {
    valOut.set(doc["result"]["value"]);
    found = true;
  }
  return true;
}

static void u1ProfileGetHandler(WebServer& server) {
  if (rejectIfBusy(server)) return;
  String base = u1BaseUrl();
  if (!base.length()) { sendProxyErr(server, "u1", 0, "U1 host not configured"); return; }

  if (!server.hasArg("channel")) { sendJson(server, "{\"ok\":false,\"error\":\"channel required\"}", 400); return; }
  int ch = server.arg("channel").toInt();
  if (ch < 0 || ch > 3) { sendJson(server, "{\"ok\":false,\"error\":\"channel must be 0..3\"}", 400); return; }

  String uid = server.hasArg("card_uid") ? server.arg("card_uid") : "";
  uid.trim();
  if (uid.length() && !isSafeHexUid(uid.c_str())) {
    sendJson(server, "{\"ok\":false,\"error\":\"invalid card_uid\"}", 400);
    return;
  }

  JsonDocument chRec, spRec;
  bool chFound = false, spFound = false;
  int code = 0;
  String err;
  if (!moonrakerDbGet(base, "channels." + String(ch), chRec, chFound, code, err)) {
    sendProxyErr(server, "u1", code, err.c_str());
    return;
  }
  if (!uid.length() && chFound && chRec["u1"]["card_uid"].is<const char*>()) {
    const char* u = chRec["u1"]["card_uid"].as<const char*>();
    if (isSafeHexUid(u)) uid = u;
  }
  if (uid.length()) {
    if (!moonrakerDbGet(base, "spools." + uid, spRec, spFound, code, err)) {
      sendProxyErr(server, "u1", code, err.c_str());
      return;
    }
  }

  JsonDocument out;
  out["ok"] = true;
  if (chFound) out["channel_record"] = chRec.as<JsonVariant>();
  else out["channel_record"] = nullptr;
  if (spFound) out["spool_record"] = spRec.as<JsonVariant>();
  else out["spool_record"] = nullptr;
  String json;
  serializeJson(out, json);
  sendJson(server, json);
}

static bool moonrakerDbPost(const String& base, const String& key, JsonVariantConst val, int& httpCode, String& errMsg) {
  JsonDocument payload;
  payload["namespace"] = "filament_optics";
  payload["key"] = key;
  payload["value"] = val;
  String body, resp;
  serializeJson(payload, body);
  /* Moonraker database POST is idempotent (upsert by key), so retry is safe. */
  if (!httpRequestWithRetry("POST", base + "/server/database/item", integrations.u1ApiKey, body, resp, httpCode, true)) {
    errMsg = resp;
    return false;
  }
  if (httpCode < 200 || httpCode >= 300) { errMsg = "database POST failed"; return false; }
  return true;
}

static void u1ProfilePostHandler(WebServer& server) {
  if (rejectIfBusy(server)) return;
  String base = u1BaseUrl();
  if (!base.length()) { sendProxyErr(server, "u1", 0, "U1 host not configured"); return; }

  JsonDocument req;
  if (deserializeJson(req, server.arg("plain"))) {
    sendJson(server, "{\"ok\":false,\"error\":\"bad json\"}", 400);
    return;
  }
  if (!req["channel"].is<int>() || !req["record"].is<JsonObject>()) {
    sendJson(server, "{\"ok\":false,\"error\":\"channel and record required\"}", 400);
    return;
  }
  int ch = req["channel"].as<int>();
  if (ch < 0 || ch > 3) { sendJson(server, "{\"ok\":false,\"error\":\"channel must be 0..3\"}", 400); return; }
  bool writeChannel = req["write_channel"].is<bool>() ? req["write_channel"].as<bool>() : true;

  JsonObject rec = req["record"].as<JsonObject>();
  char devId[16];
  deviceIdHex(devId, sizeof(devId));
  JsonObject src = rec["source"].is<JsonObject>() ? rec["source"].as<JsonObject>() : rec["source"].to<JsonObject>();
  src["device"] = "Kolvum S1";
  src["device_id"] = devId;
  src["fw"] = FW_VERSION;

  String uid = "";
  if (req["card_uid"].is<const char*>()) uid = req["card_uid"].as<const char*>();
  else if (rec["u1"]["card_uid"].is<const char*>()) uid = rec["u1"]["card_uid"].as<const char*>();
  uid.trim();
  if (uid.length() && !isSafeHexUid(uid.c_str())) {
    sendJson(server, "{\"ok\":false,\"error\":\"invalid card_uid\"}", 400);
    return;
  }
  if (!writeChannel && !uid.length()) {
    sendJson(server, "{\"ok\":false,\"error\":\"card_uid required when write_channel is false\"}", 400);
    return;
  }

  JsonDocument out;
  out["ok"] = true;
  JsonArray keys = out["keys"].to<JsonArray>();
  int code = 0;
  String err;
  if (writeChannel) {
    String chKey = "channels." + String(ch);
    if (!moonrakerDbPost(base, chKey, rec, code, err)) {
      sendProxyErr(server, "u1", code, err.c_str());
      return;
    }
    keys.add(chKey);
  }
  if (uid.length()) {
    String spKey = "spools." + uid;
    if (!moonrakerDbPost(base, spKey, rec, code, err)) {
      sendProxyErr(server, "u1", code, err.c_str());
      return;
    }
    keys.add(spKey);
  }
  String json;
  serializeJson(out, json);
  sendJson(server, json);
}

static bool ensureSpoolmanField(const String& base, const char* entity, const char* key, const char* name, int& code, String& err) {
  JsonDocument filter;
  filter[0]["key"] = true;
  JsonDocument fields;
  String listUrl = base + "/api/v1/field/" + entity;
  if (!httpGetJsonFiltered(listUrl, nullptr, filter, fields, code, err)) {
    err = "Spoolman field list failed";
    return false;
  }
  if (fields.is<JsonArray>()) {
    for (JsonObject f : fields.as<JsonArray>()) {
      if (!strcmp(f["key"] | "", key)) return true;
    }
  }
  JsonDocument create;
  create["name"] = name;
  create["field_type"] = "text";
  String body, resp;
  serializeJson(create, body);
  if (!httpRequestWithRetry("POST", listUrl + "/" + key, nullptr, body, resp, code, false) || code < 200 || code >= 300) {
    err = "Spoolman field create failed";
    return false;
  }
  return true;
}

static String jsonEncodeString(const String& raw) {
  JsonDocument d;
  d.set(raw);
  String out;
  serializeJson(d, out);
  return out;
}

/* Placeholder density used only when creating a new filament (Spoolman 0.27+
 * requires density on POST /api/v1/filament). Never sent on PATCH; the user can
 * edit the exact value in Spoolman. */
static float defaultDensityForMaterial(const String& mat) {
  String m = mat;
  m.toUpperCase();
  if (m.indexOf("PCTG") >= 0) return 1.23f;
  if (m.indexOf("PETG") >= 0) return 1.27f;
  if (m.indexOf("ABS") >= 0) return 1.04f;
  if (m.indexOf("ASA") >= 0) return 1.07f;
  if (m.indexOf("TPU") >= 0 || m.indexOf("TPE") >= 0) return 1.21f;
  if (m.indexOf("PA") >= 0 || m.indexOf("NYLON") >= 0) return 1.14f;
  if (m.indexOf("PC") >= 0) return 1.20f;
  return 1.24f;
}

static void spoolmanSyncHandler(WebServer& server) {
  if (rejectIfBusy(server)) return;
  String base = spoolmanBaseUrl();
  if (!base.length()) { sendProxyErr(server, "spoolman", 0, "Spoolman URL not configured"); return; }

  JsonDocument req;
  if (deserializeJson(req, server.arg("plain"))) {
    sendJson(server, "{\"ok\":false,\"error\":\"bad json\"}", 400);
    return;
  }
  String vendorName = req["vendor"] | "Generic";
  if (!vendorName.length() || vendorName == "NONE") vendorName = "Generic";
  String matType = req["material"] | "PLA";
  if (!matType.length() || matType == "NONE") matType = "PLA";
  String filName = req["name"] | "Filament";
  String colorHex = req["rgb_hex"] | "FFFFFF";
  if (colorHex.startsWith("#")) colorHex = colorHex.substring(1);
  String cardUid = req["card_uid"] | "";
  cardUid.trim();
  String measuredAt = req["measured_at"] | "";
  int existingFilId = req["existing_filament_id"] | 0;
  int existingSpoolId = req["existing_spool_id"] | 0;

  String profileStr;
  serializeJson(req["profile"], profileStr);

  int code = 0;
  String err, resp;
  if (!spoolmanFieldsEnsured) {
    if (!ensureSpoolmanField(base, "filament", "optical_profile", "Optical Profile", code, err) ||
        !ensureSpoolmanField(base, "filament", "optical_measured_at", "Optical Measured At", code, err) ||
        !ensureSpoolmanField(base, "spool", "rfid_uid", "RFID UID", code, err)) {
      sendProxyErr(server, "spoolman", code, err.c_str());
      return;
    }
    spoolmanFieldsEnsured = true;
  }

  /* 1. Find or create vendor using query filter + ArduinoJson Filter */
  int vendorId = 0;
  {
    JsonDocument vFilter;
    vFilter[0]["id"] = true;
    vFilter[0]["name"] = true;
    JsonDocument vdoc;
    if (!httpGetJsonFiltered(base + "/api/v1/vendor?name=" + urlEncode(vendorName), nullptr, vFilter, vdoc, code, err)) {
      sendProxyErr(server, "spoolman", code, "Spoolman vendor list failed");
      return;
    }
    if (vdoc.is<JsonArray>()) {
      for (JsonObject v : vdoc.as<JsonArray>()) {
        if (vendorName.equalsIgnoreCase(v["name"] | "")) { vendorId = v["id"] | 0; break; }
      }
    }
  }
  if (vendorId <= 0) {
    JsonDocument vreq;
    vreq["name"] = vendorName;
    String body;
    serializeJson(vreq, body);
    /* No retry on POST create */
    if (!httpRequestWithRetry("POST", base + "/api/v1/vendor", nullptr, body, resp, code, false) || code < 200 || code >= 300) {
      sendProxyErr(server, "spoolman", code, "Spoolman vendor create failed");
      return;
    }
    JsonDocument vres;
    if (!deserializeJson(vres, resp)) vendorId = vres["id"] | 0;
  }

  /* 2. Match spool by rfid_uid using streaming ArduinoJson Filter (only id, filament.id, extra.rfid_uid) */
  int filamentId = existingFilId;
  int spoolId = existingSpoolId;
  auto findSpoolByUid = [&](int& outSpoolId, int& outFilId) {
    if (!cardUid.length()) return;
    JsonDocument sFilter;
    sFilter[0]["id"] = true;
    sFilter[0]["filament"]["id"] = true;
    sFilter[0]["extra"]["rfid_uid"] = true;
    JsonDocument sdoc;
    if (httpGetJsonFiltered(base + "/api/v1/spool", nullptr, sFilter, sdoc, code, err) && sdoc.is<JsonArray>()) {
      String wantEncoded = jsonEncodeString(cardUid);
      for (JsonObject sp : sdoc.as<JsonArray>()) {
        String got = sp["extra"]["rfid_uid"] | "";
        if (got == wantEncoded || got == cardUid) {
          if (outSpoolId <= 0) outSpoolId = sp["id"] | 0;
          if (outFilId <= 0) outFilId = sp["filament"]["id"] | 0;
          break;
        }
      }
    }
  };
  if (cardUid.length() && (spoolId <= 0 || filamentId <= 0)) {
    findSpoolByUid(spoolId, filamentId);
  }

  /* Helper lambda to search filament by vendor.id + material + name */
  auto findFilament = [&]() -> int {
    JsonDocument fFilter;
    fFilter[0]["id"] = true;
    fFilter[0]["vendor"]["id"] = true;
    fFilter[0]["material"] = true;
    fFilter[0]["name"] = true;
    JsonDocument fdoc;
    String q = base + "/api/v1/filament?vendor.id=" + String(vendorId) +
               "&material=" + urlEncode(matType) + "&name=" + urlEncode(filName);
    if (!httpGetJsonFiltered(q, nullptr, fFilter, fdoc, code, err)) return -1;
    if (fdoc.is<JsonArray>()) {
      for (JsonObject f : fdoc.as<JsonArray>()) {
        int vid = f["vendor"]["id"] | 0;
        if (vid == vendorId && matType.equalsIgnoreCase(f["material"] | "") && filName.equalsIgnoreCase(f["name"] | "")) {
          return f["id"] | 0;
        }
      }
    }
    return 0;
  };

  /* 3. Update existing filament (PATCH owns only color_hex + optical_* extra;
   *    verified on Spoolman 0.27.1 that PATCH merges extra without dropping other keys),
   *    or create a new filament with full required fields (density, diameter). */
  {
    JsonDocument patchDoc;
    patchDoc["color_hex"] = colorHex;
    JsonObject pExtra = patchDoc["extra"].to<JsonObject>();
    pExtra["optical_profile"] = jsonEncodeString(profileStr);
    pExtra["optical_measured_at"] = jsonEncodeString(measuredAt);
    String patchBody;
    serializeJson(patchDoc, patchBody);

    bool filUpdated = false;
    if (filamentId > 0) {
      if (httpRequestWithRetry("PATCH", base + "/api/v1/filament/" + String(filamentId), nullptr, patchBody, resp, code, true) &&
          code >= 200 && code < 300) {
        filUpdated = true;
      } else if (code == 404) {
        filamentId = 0; /* stale id: fall back to find-or-create */
      } else {
        sendProxyErr(server, "spoolman", code, "Spoolman filament update failed");
        return;
      }
    }
    if (!filUpdated) {
      int found = findFilament();
      if (found < 0) { sendProxyErr(server, "spoolman", code, "Spoolman filament list failed"); return; }
      if (found > 0) {
        filamentId = found;
        if (!httpRequestWithRetry("PATCH", base + "/api/v1/filament/" + String(filamentId), nullptr, patchBody, resp, code, true) ||
            code < 200 || code >= 300) {
          sendProxyErr(server, "spoolman", code, "Spoolman filament update failed");
          return;
        }
      } else {
        JsonDocument createDoc;
        createDoc["name"] = filName;
        createDoc["vendor_id"] = vendorId;
        createDoc["material"] = matType;
        createDoc["color_hex"] = colorHex;
        createDoc["diameter"] = 1.75;
        createDoc["density"] = defaultDensityForMaterial(matType);
        JsonObject cExtra = createDoc["extra"].to<JsonObject>();
        cExtra["optical_profile"] = jsonEncodeString(profileStr);
        cExtra["optical_measured_at"] = jsonEncodeString(measuredAt);
        String createBody;
        serializeJson(createDoc, createBody);
        /* No retry on POST create */
        if (!httpRequestWithRetry("POST", base + "/api/v1/filament", nullptr, createBody, resp, code, false) ||
            code < 200 || code >= 300) {
          sendProxyErr(server, "spoolman", code, "Spoolman filament create failed");
          return;
        }
        JsonDocument fres;
        if (!deserializeJson(fres, resp)) filamentId = fres["id"] | 0;
      }
    }
  }

  /* 4. Update existing spool (PATCH owns only extra.rfid_uid; never overwrite filament_id
   *    on an existing spool), or create a new spool linked to filamentId. */
  {
    String spPatchBody;
    if (cardUid.length()) {
      JsonDocument spPatch;
      JsonObject extra = spPatch["extra"].to<JsonObject>();
      extra["rfid_uid"] = jsonEncodeString(cardUid);
      serializeJson(spPatch, spPatchBody);
    }

    auto patchOrVerifySpool = [&](int id) -> int {
      if (spPatchBody.length()) {
        if (httpRequestWithRetry("PATCH", base + "/api/v1/spool/" + String(id), nullptr, spPatchBody, resp, code, true)) {
          if (code >= 200 && code < 300) return 1;
          if (code == 404) return 0;
        }
        return -1;
      }
      /* No rfid_uid to write: just verify the spool still exists without modifying it */
      if (httpRequestWithRetry("GET", base + "/api/v1/spool/" + String(id), nullptr, "", resp, code, true)) {
        if (code >= 200 && code < 300) return 1;
        if (code == 404) return 0;
      }
      return -1;
    };

    bool spUpdated = false;
    if (spoolId > 0) {
      int r = patchOrVerifySpool(spoolId);
      if (r == 1) {
        spUpdated = true;
      } else if (r == 0) {
        spoolId = 0; /* stale id: fall back to RFID lookup or create */
      } else {
        sendProxyErr(server, "spoolman", code, "Spoolman spool update failed");
        return;
      }
    }
    if (!spUpdated && cardUid.length()) {
      int dummyFil = filamentId;
      findSpoolByUid(spoolId, dummyFil);
      if (spoolId > 0) {
        int r = patchOrVerifySpool(spoolId);
        if (r == 1) {
          spUpdated = true;
        } else {
          sendProxyErr(server, "spoolman", code, "Spoolman spool update failed");
          return;
        }
      }
    }
    if (!spUpdated) {
      JsonDocument sreq;
      sreq["filament_id"] = filamentId;
      if (cardUid.length()) {
        JsonObject extra = sreq["extra"].to<JsonObject>();
        extra["rfid_uid"] = jsonEncodeString(cardUid);
      }
      String createBody;
      serializeJson(sreq, createBody);
      /* No retry on POST create */
      if (!httpRequestWithRetry("POST", base + "/api/v1/spool", nullptr, createBody, resp, code, false) ||
          code < 200 || code >= 300) {
        sendProxyErr(server, "spoolman", code, "Spoolman spool create failed");
        return;
      }
      JsonDocument sres;
      if (!deserializeJson(sres, resp)) spoolId = sres["id"] | 0;
    }
  }

  JsonDocument out;
  out["ok"] = true;
  out["vendor_id"] = vendorId;
  out["filament_id"] = filamentId;
  out["spool_id"] = spoolId;
  String json;
  serializeJson(out, json);
  sendJson(server, json);
}

void integrationsRegisterRoutes(WebServer& server) {
  server.on("/api/integrations", HTTP_GET, [&server]() { integrationsGetHandler(server); });
  server.on("/api/integrations", HTTP_POST, [&server]() { integrationsPostHandler(server); });
  server.on("/api/u1/discover", HTTP_GET, [&server]() { u1DiscoverHandler(server); });
  server.on("/api/u1/channels", HTTP_GET, [&server]() { u1ChannelsHandler(server); });
  server.on("/api/u1/profile", HTTP_GET, [&server]() { u1ProfileGetHandler(server); });
  server.on("/api/u1/profile", HTTP_POST, [&server]() { u1ProfilePostHandler(server); });
  server.on("/api/spoolman/sync", HTTP_POST, [&server]() { spoolmanSyncHandler(server); });
}
