from __future__ import annotations

import json
import os
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
WEBUI = ROOT.parent / "webui"
# Measurement core is loaded from the connected probe at runtime (/reconstruction.js, /fit.js).
OUT_HTML = ROOT / "ui" / "index.html"
OUT_PKG = ROOT / "kolvum-probe-1.0.0.lumina-workshop"


def read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def build_inline_libs() -> str:
    zip_js = read_text(WEBUI / "zip.js")
    export_js = read_text(WEBUI / "lumina_export.js")

    zip_js_clean = re.sub(r"\bexport\s+(const|function|let|var)\b", r"\1", zip_js)
    export_js_clean = re.sub(r"^\s*import\s+.*?;\s*$", "", export_js, flags=re.MULTILINE)
    export_js_clean = re.sub(r"\bexport\s+(const|function|let|var)\b", r"\1", export_js_clean)

    return f"""<script>
let F = null;
const __LUMINA_EXPORT__ = (() => {{
{zip_js_clean}
{export_js_clean}
return {{ luminaBundleZip, luminaBundleZipMulti, swatch3mfBytes, sha256hex }};
}})();
const {{ luminaBundleZip, luminaBundleZipMulti, swatch3mfBytes, sha256hex }} = __LUMINA_EXPORT__;
</script>"""



def _sub(html: str, old: str, new: str, *rest) -> str:
    """str.replace that fails the build when the WebUI no longer contains the text (a silent miss ships a
    plugin without its Workshop bridge)."""
    if old not in html:
        raise SystemExit("build_plugin: WebUI text not found, update the generator:\n" + old[:300])
    return html.replace(old, new, *rest)

WORKSHOP_BRIDGE_JS = r"""
/* ---------- Lumina Workshop RPC Bridge ---------- */
const __WS__ = (() => {
  let port = null;
  let readyPromise = null;
  let reqSeq = 0;
  const pending = new Map();

  function ensurePort() {
    if (readyPromise) return readyPromise;
    readyPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Workshop host handshake timed out")), 15000);
      function onMsg(ev) {
        if (ev.source !== window.parent) return;
        const d = ev.data;
        if (!d || d.type !== "lumina.workshop.connect" || !ev.ports || !ev.ports[0]) return;
        window.removeEventListener("message", onMsg);
        clearTimeout(timer);
        port = ev.ports[0];
        port.onmessage = (pe) => {
          const msg = pe.data;
          if (!msg || msg.protocol !== "lumina-workshop-rpc") return;
          if (msg.kind === "control" && msg.action === "material-import-prepared") {
            const p = pending.get(msg.requestId);
            if (p) {
              try {
                port.postMessage({ protocol: "lumina-workshop-rpc", version: 1, kind: "control", requestId: msg.requestId, action: "material-import-commit" });
              } catch {}
            }
            return;
          }
          if (msg.kind === "response" && msg.requestId) {
            const p = pending.get(msg.requestId);
            if (!p) return;
            pending.delete(msg.requestId);
            if (msg.ok) p.resolve(msg.result);
            else p.reject(new Error((msg.error && msg.error.message) || (msg.error && msg.error.code) || "RPC error"));
          }
        };
        port.start();
        rpc("lifecycle.ready", {}).then(() => resolve(port)).catch(reject);
      }
      window.addEventListener("message", onMsg);
      window.parent.postMessage({
        type: "lumina.workshop.ready",
        moduleId: "kolvum.probe",
        moduleVersion: "1.0.0",
        apiVersion: "1.2.0",
        events: ["ui.stateChanged"],
        features: ["backend.tasks", "materials.import"]
      }, "*");
    });
    return readyPromise;
  }

  function rpc(method, payload) {
    if (!port) return Promise.reject(new Error("Workshop port not ready"));
    const requestId = "fs-" + (++reqSeq) + "-" + Date.now();
    return new Promise((resolve, reject) => {
      pending.set(requestId, { resolve, reject });
      port.postMessage({ protocol: "lumina-workshop-rpc", version: 1, kind: "request", requestId, method, payload });
    });
  }

  async function callRpc(method, payload) {
    await ensurePort();
    return rpc(method, payload);
  }

  return { ensurePort, callRpc };
})();

let __probeTaskChain = Promise.resolve();
function getProbeHost() {
  const saved = store.get("fs-probe-host", "http://192.168.1.70");
  return String(saved || "http://192.168.1.70").trim();
}
function setProbeHost(v) {
  store.set("fs-probe-host", String(v || "").trim() || "http://192.168.1.70");
}

/* Transport: Wi-Fi (HTTP to the probe's address) or USB (the probe's USB bridge, serial port on this computer). */
function getProbeTransport() { return store.get("fs-probe-transport", "wifi") === "usb" ? "usb" : "wifi"; }
function getProbePort() { return String(store.get("fs-probe-port", "") || ""); }

async function backendTask(operation, params) {
  const submitted = await __WS__.callRpc("backend.submit", { operation, params, inputs: [] });
  const taskId = submitted.taskId;
  for (;;) {
    const task = await __WS__.callRpc("backend.get", { taskId });
    if (task.status === "succeeded") break;
    if (task.status === "failed" || task.status === "cancelled" || task.status === "interrupted") {
      throw new Error((task.error && task.error.message) || ("Backend task " + task.status));
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  const out = await __WS__.callRpc("backend.readOutput", { taskId, name: "response" });
  const text = new TextDecoder().decode(new Uint8Array(out.bytes));
  try { await __WS__.callRpc("backend.remove", { taskId }); } catch {}
  return JSON.parse(text);
}

async function probeBackendHttp(url, opt = {}) {
  const method = (opt.method || "GET").toUpperCase();
  const body = opt.body !== undefined ? opt.body : null;
  const usb = getProbeTransport() === "usb";
  if (usb && !getProbePort()) throw new Error(T("Choose the probe's USB port in the header.", "请在顶部选择探头的 USB 端口。"));
  const parsed = usb
    ? await backendTask("probe.usb", { port: getProbePort(), method, path: url, body })
    : await backendTask("probe.http", { host: getProbeHost(), method, path: url, body });
  if (parsed.status >= 400) {
    const b = parsed.body || {};
    const e = new Error(b.msg || b.error || (typeof b === "string" ? b : "HTTP " + parsed.status));
    e.code = b.code;
    throw e;
  }
  return parsed.body;
}

function bytesToBase64(bytes) {
  let bin = "";
  const chunk = 8192;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

async function probeBackendOta(file) {
  let host = getProbeHost();
  if (getProbeTransport() === "usb") {
    const ip = dev && dev.wifi_connected && dev.sta_ip && dev.sta_ip !== "0.0.0.0" ? dev.sta_ip : "";
    if (!ip) throw new Error(T("Wireless OTA requires Wi-Fi. Connect the probe to Wi-Fi and switch to Wi-Fi in the header.", "无线 OTA 需要通过 Wi-Fi 连接探头。请先给探头配网，并在顶部切换为 Wi-Fi。"));
    host = "http://" + ip;
  }
  const buf = new Uint8Array(await file.arrayBuffer());
  const firmware_b64 = bytesToBase64(buf);
  const run = () => backendTask("probe.ota", { host, filename: file.name || "firmware.bin", firmware_b64 });
  const next = __probeTaskChain.then(run, run);
  __probeTaskChain = next.catch(() => {});
  const parsed = await next;
  if (parsed.status >= 400) {
    const b = parsed.body || {};
    throw new Error(b.msg || b.error || (typeof b === "string" ? b : "HTTP " + parsed.status));
  }
  return parsed.body;
}

/* Measurement core (/reconstruction.js and /fit.js) is loaded from the connected probe at runtime. */
let __qLoadedFor = null, __qState = "built-in", __coreLoading = null;
function __evalModuleText(codeText, argNames, returnExpr) {
  const pairs = [];
  const src = String(codeText || "");
  let out = "", i = 0, quote = "", esc = false;
  const skipWs = (p) => { while (p < src.length && /\s/.test(src[p])) p++; return p; };
  const readWord = (p) => {
    let s = "";
    while (p < src.length && /[A-Za-z0-9_$]/.test(src[p])) s += src[p++];
    return [s, p];
  };
  while (i < src.length) {
    const ch = src[i];
    if (quote) {
      out += ch;
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === quote) quote = "";
      i++;
      continue;
    }
    if (ch === "/" && src[i + 1] === "/") {
      const nl = src.indexOf("\n", i + 2);
      if (nl < 0) break;
      out += "\n";
      i = nl + 1;
      continue;
    }
    if (ch === "/" && src[i + 1] === "*") {
      const ec = src.indexOf("*/", i + 2);
      out += " ";
      i = ec >= 0 ? ec + 2 : src.length;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch; out += ch; i++; continue;
    }
    const prev = i > 0 ? src[i - 1] : "";
    if (!/[A-Za-z0-9_$.]/.test(prev) && (src.startsWith("import", i) || src.startsWith("export", i))) {
      const kw = src.startsWith("import", i) ? "import" : "export";
      const after = src[i + kw.length] || "";
      if (!/[A-Za-z0-9_$]/.test(after)) {
        const p = skipWs(i + kw.length);
        if (kw === "import") {
          if (src[p] === "{") {
            const endBrace = src.indexOf("}", p);
            const fromPos = src.indexOf("from", endBrace);
            const qPos = skipWs(fromPos + 4);
            const qChar = src[qPos];
            const qEnd = src.indexOf(qChar, qPos + 1);
            if (endBrace > 0 && fromPos > 0 && qEnd > 0) {
              for (const part of src.slice(p + 1, endBrace).split(",")) {
                const m = part.trim().match(/^([A-Za-z0-9_$]+)(?:\s+as\s+([A-Za-z0-9_$]+))?$/);
                if (m && m[2] && m[2] !== m[1]) out += "const " + m[2] + "=" + m[1] + ";";
              }
              i = src[qEnd + 1] === ";" ? qEnd + 2 : qEnd + 1;
              continue;
            }
          }
          const semi = src.indexOf(";", p), nl = src.indexOf("\n", p);
          const end = semi >= 0 && (nl < 0 || semi < nl) ? semi + 1 : (nl >= 0 ? nl + 1 : src.length);
          i = end;
          continue;
        }
        if (kw === "export" && src[p] === "{") {
          const endBrace = src.indexOf("}", p);
          if (endBrace > 0) {
            for (const part of src.slice(p + 1, endBrace).split(",")) {
              const m = part.trim().match(/^([A-Za-z0-9_$]+)(?:\s+as\s+([A-Za-z0-9_$]+))?$/);
              if (m) pairs.push([m[1], m[2] || m[1]]);
            }
            i = src[endBrace + 1] === ";" ? endBrace + 2 : endBrace + 1;
            continue;
          }
        }
        if (kw === "export") {
          const [declKw, p2] = readWord(p);
          if (declKw === "function") {
            const [fnName] = readWord(skipWs(p2));
            if (fnName) pairs.push([fnName, fnName]);
            i = p;
            continue;
          }
          if (declKw === "const" || declKw === "let" || declKw === "var") {
            let depth = 0, q = "", e = false, need = true, cur = "", k = p2;
            while (k < src.length) {
              const c = src[k];
              if (q) { if (e) e = false; else if (c === "\\") e = true; else if (c === q) q = ""; k++; continue; }
              if (c === "/" && src[k + 1] === "/") { const nl = src.indexOf("\n", k + 2); k = nl >= 0 ? nl + 1 : src.length; continue; }
              if (c === "/" && src[k + 1] === "*") { const ec = src.indexOf("*/", k + 2); k = ec >= 0 ? ec + 2 : src.length; continue; }
              if (c === "'" || c === '"' || c === "`") { q = c; k++; continue; }
              if (c === "(" || c === "[" || c === "{") { depth++; need = false; k++; continue; }
              if (c === ")" || c === "]" || c === "}") { depth = Math.max(0, depth - 1); k++; continue; }
              if (depth === 0) {
                if (need) {
                  if (/[A-Za-z0-9_$]/.test(c)) { cur += c; k++; continue; }
                  if (cur) { pairs.push([cur, cur]); cur = ""; need = false; }
                  else if (!/\s/.test(c)) need = false;
                }
                if (c === ",") { need = true; cur = ""; }
                else if (c === ";") break;
              }
              k++;
            }
            if (cur) pairs.push([cur, cur]);
            i = p;
            continue;
          }
        }
      }
    }
    out += ch;
    i++;
  }
  const seen = new Set();
  const ret = returnExpr || ("{" + pairs.filter(([, pub]) => !seen.has(pub) && seen.add(pub)).map(([loc, pub]) => loc === pub ? pub : JSON.stringify(pub) + ":" + loc).join(",") + "}");
  window.__KOLVUM_MOD__ = null;
  const el = document.createElement("script");
  el.textContent = "window.__KOLVUM_MOD__=((" + argNames.join(", ") + ")=>{\n" + out + "\nreturn " + ret + ";});";
  document.head.appendChild(el);
  el.remove();
  const fn = window.__KOLVUM_MOD__;
  window.__KOLVUM_MOD__ = null;
  return fn;
}

async function loadDeviceQ(force = false) {
  const key = getProbeTransport() + "|" + (getProbeTransport() === "usb" ? getProbePort() : getProbeHost()) + "|" + ((dev && dev.reconstruction) || "");
  if (!force && F && key === __qLoadedFor) return F;
  if (__coreLoading && !force) return __coreLoading;
  __coreLoading = (async () => {
    try {
      const reconCode = await api("/reconstruction.js");
      const fitCode = await api("/fit.js");
      if (typeof reconCode !== "string" || typeof fitCode !== "string") throw new Error("bad core response");
      const reconMod = __evalModuleText(reconCode, [], "{ RECONSTRUCTION }")();
      if (!reconMod || !reconMod.RECONSTRUCTION || !Array.isArray(reconMod.RECONSTRUCTION.Q)) throw new Error("bad reconstruction");
      F = __evalModuleText(fitCode, ["RECONSTRUCTION"], null)(reconMod.RECONSTRUCTION);
      __qLoadedFor = key;
      __qState = (dev && dev.reconstruction && dev.reconstruction !== "built-in") ? "per-unit" : "built-in";
      const c = document.getElementById("chipQ");
      if (c) {
        c.textContent = "Q " + F.RECONSTRUCTION_INFO.version;
        c.classList.toggle("hide", false);
      }
      return F;
    } catch (e) {
      __qLoadedFor = null;
      const c = document.getElementById("chipQ");
      if (c && !F) {
        c.textContent = T("Core not loaded", "未加载核心");
        c.classList.toggle("hide", false);
      }
      throw e;
    } finally {
      __coreLoading = null;
    }
  })();
  return __coreLoading;
}

async function listProbePorts() {
  const sel = document.getElementById("probePortIn");
  if (!sel) return;
  sel.innerHTML = '<option value="">' + T("Searching…", "正在查找……") + "</option>";
  try {
    const r = await backendTask("probe.ports", {});
    const ports = (r.body && r.body.ports) || [];
    const cur = getProbePort();
    sel.innerHTML = ports.length
      ? ports.map(p => '<option value="' + esc(p.device) + '"' + (p.device === cur ? " selected" : "") + ">" + esc(p.device) + (p.espressif ? " · ESP32" : "") + (p.description ? " · " + esc(p.description) : "") + "</option>").join("")
      : '<option value="">' + T("No serial port found", "没有找到串口") + "</option>";
    if (!cur && ports.length && ports[0].espressif) sel.value = ports[0].device;
  } catch (e) {
    sel.innerHTML = '<option value="">' + esc(e.message) + "</option>";
  }
}

function applyTransportUi() {
  const usb = getProbeTransport() === "usb";
  const tr = document.getElementById("probeTr"), host = document.getElementById("probeHostIn"), port = document.getElementById("probePortIn"), ref = document.getElementById("probePortRefresh");
  if (!tr) return;
  tr.value = usb ? "usb" : "wifi";
  host.classList.toggle("hide", usb); port.classList.toggle("hide", !usb); ref.classList.toggle("hide", !usb);
  if (usb && !port.options.length) listProbePorts();
}

/* Over USB, once the probe is on the home network, offer to switch to Wi-Fi at its address. */
function renderTransportHint() {
  const b = document.getElementById("probeToWifi");
  if (!b) return;
  const ip = dev && dev.wifi_connected && dev.sta_ip && dev.sta_ip !== "0.0.0.0" ? dev.sta_ip : "";
  b.classList.toggle("hide", !(getProbeTransport() === "usb" && ip));
  if (ip) { b.textContent = T("Use Wi-Fi (", "改用 Wi-Fi（") + ip + T(")", "）"); b.dataset.ip = ip; }
}

async function importArchiveToLumina(fileName, bytes, items) {
  const archiveBytes = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  let safeName = String(fileName || "kolvum-material.zip")
    .replace(/\.zip$/i, "")
    .replace(/[^A-Za-z0-9._ -]+/g, "-")
    .replace(/^[^A-Za-z0-9]+/, "")
    .slice(0, 120)
    .trim();
  if (!safeName) safeName = "kolvum-material";
  safeName += ".zip";
  const summary = {
    materials: (items || []).slice(0, 16).map((it) => ({
      name: String(it.name || "Material").trim().slice(0, 120) || "Material",
      brand: String(it.brand || "Kolvum").trim().slice(0, 120) || "Kolvum"
    }))
  };
  return __WS__.callRpc("material.import", { fileName: safeName, archiveBytes, summary });
}
"""


def build_ui() -> None:
    html = read_text(WEBUI / "index.html")
    libs = build_inline_libs()

    # Replace <script type="module"> + ES imports with inline libs + plain <script>
    html = _sub(html, 
        '<script type="module">\nimport * as F from \'/fit.js\';\nimport {luminaBundleZip,luminaBundleZipMulti,swatch3mfBytes,sha256hex} from \'/lumina_export.js\';',
        libs + "\n<script>\n" + WORKSHOP_BRIDGE_JS
    )

    # Add Probe Host bar inside <header>
    html = _sub(html, 
        '<div class="chips"><span id="chipHost" class="chip">',
        '<div class="chips"><label class="chip" style="gap:6px;padding:3px 8px"><span>探头</span><select id="probeTr" style="height:26px;font-size:12px;padding:0 4px"><option value="wifi">Wi-Fi</option><option value="usb">USB</option></select><input id="probeHostIn" style="height:26px;width:155px;font-size:12px;padding:0 6px" placeholder="http://192.168.1.70"><select id="probePortIn" class="hide" style="height:26px;max-width:220px;font-size:12px;padding:0 4px"></select><button id="probePortRefresh" type="button" class="hide" title="刷新端口" style="height:26px;padding:0 6px;font-size:12px">↻</button><button id="probeHostBtn" type="button" style="height:26px;padding:0 8px;font-size:12px">连接</button><button id="probeToWifi" type="button" class="hide" style="height:26px;padding:0 8px;font-size:12px"></button></label><span id="chipQ" class="chip mono hide"></span><span id="chipHost" class="chip">'
    )

    # Replace api() to serialize backend tasks (backend runs one task at a time)
    old_api = """async function api(url,opt={}){
  inFlight++;try{const r=await fetch(url,opt),t=await r.text();let x;try{x=JSON.parse(t)}catch{x={error:t}}
  if(!r.ok){const e=Error(x.msg||x.error||t);e.code=x.code;throw e;}return x;}finally{inFlight--;}
}"""
    new_api = """async function api(url,opt={}){
  const run = async () => {
    inFlight++;
    try { return await probeBackendHttp(url, opt); }
    finally { inFlight--; }
  };
  const next = __probeTaskChain.then(run, run);
  __probeTaskChain = next.catch(() => {});
  return next;
}"""
    assert old_api in html, "Could not locate api() in index.html"
    html = _sub(html, old_api, new_api)

    # Replace uploadOtaFirmware() + post-OTA reload so OTA runs through backend probe.ota without breaking iframe RPC
    old_ota_fn = """function uploadOtaFirmware(f,onProgress){
  return new Promise((resolve,reject)=>{
    const fd=new FormData();fd.append('firmware',f,f.name);
    const x=new XMLHttpRequest();x.open('POST','/api/ota');
    x.upload.onprogress=e=>{if(e.lengthComputable&&onProgress)onProgress(Math.round(100*e.loaded/e.total));};
    x.onload=()=>{let r={};try{r=JSON.parse(x.responseText);}catch{}if(x.status===200&&r.ok){resolve(r);}else{reject(Error(r.error||('HTTP '+x.status)));}};
    x.onerror=()=>reject(Error(T('Network error.','网络错误。')));
    x.send(fd);
  });
}"""
    new_ota_fn = """async function uploadOtaFirmware(f,onProgress){
  if(onProgress)onProgress(10);
  const res=await probeBackendOta(f);
  if(onProgress)onProgress(100);
  return res;
}"""
    html = _sub(html, old_ota_fn, new_ota_fn)
    html = _sub(html, "setTimeout(()=>location.reload(),6000);", "setTimeout(()=>pollStatus().then(()=>fillDevice()),6000);")

    # Update exportZip() and exportBatch() to import directly into Lumina via material.import
    old_export_zip = """function exportZip(spectral=false){
  if(!fitResult)return null;
  const it=luminaItem({spectral});
  if(it.forced&&!confirm(T('This fit failed quality checks. Export anyway?\\n','此拟合未通过质量检查。仍要导出吗？\\n')+it.qualityReasons.join('\\n')))return null;
  const {dir,bytes}=luminaBundleZip({brand:it.brand,name:it.name,material:it.material,stage:it.stage});
  download(bytes,it.zipName,'application/zip');
  return {dir,bytes,zipName:it.zipName};
}"""
    new_export_zip = """async function exportZip(spectral=false){
  if(!fitResult)return null;
  const it=luminaItem({spectral});
  if(it.forced&&!confirm(T('This fit failed quality checks. Sync anyway?\\n','此拟合未通过质量检查。仍要同步吗？\\n')+it.qualityReasons.join('\\n')))return null;
  const {dir,bytes}=luminaBundleZip({brand:it.brand,name:it.name,material:it.material,stage:it.stage});
  const res=await importArchiveToLumina(it.zipName,bytes,[it]);
  return {dir,bytes,zipName:it.zipName,res};
}"""
    assert old_export_zip in html, "Could not locate exportZip()"
    html = _sub(html, old_export_zip, new_export_zip)

    old_export_batch_dl = """  download(bytes,zipName,'application/zip');
  msg.innerHTML='<span class="ok">'+T('Saved '+zipName+' with '+use.length+' materials.','已保存 '+zipName+'，共 '+use.length+' 种耗材。')+'</span>'+(skipped.length?'<div class="muted">'+T('Left out: ','未导出：')+esc(skipped.join('; '))+'</div>':'');"""
    new_export_batch_dl = """  const res=await importArchiveToLumina(zipName,bytes,use);
  if(res&&res.status==='imported'){
    msg.innerHTML='<span class="ok">'+T('Imported '+use.length+' materials into Lumina.','已将 '+use.length+' 种耗材导入 Lumina 耗材库。')+'</span>'+(skipped.length?'<div class="muted">'+T('Left out: ','未导入：')+esc(skipped.join('; '))+'</div>':'');
  }else{
    msg.innerHTML='<span class="warn">'+T('Import cancelled.','已取消导入。')+'</span>';
  }"""
    assert old_export_batch_dl in html, "Could not locate exportBatch download"
    html = _sub(html, old_export_batch_dl, new_export_batch_dl)

    # q_source follows the Q the plugin actually loaded, not the device status alone
    old_qsrc = "function qSource(){return dev&&dev.reconstruction&&dev.reconstruction!=='built-in'?'per-unit':'built-in';}"
    assert old_qsrc in html, "Could not locate qSource()"
    html = _sub(html, old_qsrc, "function qSource(){return __qState==='per-unit'?'per-unit':'built-in';}")

    # Reload the device core whenever the status reports a different unit or reconstruction
    old_poll = "  renderHeader();"
    assert html.count(old_poll) >= 1, "Could not locate renderHeader() in pollStatus"
    html = _sub(html, "async function pollStatus(){\n  try{dev=await api('/api/status');}catch{dev=null;}",
                        "async function pollStatus(){\n  try{dev=await api('/api/status');}catch{dev=null;}\n  if(dev){try{await loadDeviceQ();}catch{}}\n  renderTransportHint();", 1)
    assert "await loadDeviceQ();" in html, "Could not hook loadDeviceQ into pollStatus"

    # Ensure measurement core is loaded before viewMeasure / viewResult run
    html = _sub(html,
        "  if(r.view==='measure'){if(r.id&&(!session||session.id!==r.id))await openSession(r.id);if(!r.id){session=null;}return viewMeasure();}\n  if(r.view==='result'){if(r.id&&(!session||session.id!==r.id))await openSession(r.id);return viewResult();}",
        "  if(r.view==='measure'){if(!F)await loadDeviceQ();if(r.id&&(!session||session.id!==r.id))await openSession(r.id);if(!r.id){session=null;}return viewMeasure();}\n  if(r.view==='result'){if(!F)await loadDeviceQ();if(r.id&&(!session||session.id!==r.id))await openSession(r.id);return viewResult();}")

    # Update button labels and async handler for Sync to Lumina Material
    html = _sub(html, "T('Download Lumina material (.zip)','下载 Lumina 材料（.zip）')", "T('Sync to Lumina Material','同步到 Lumina 耗材库')")
    html = _sub(html, "T('Export selected','导出所选')", "T('Sync to Lumina Material','同步到 Lumina 耗材库')")
    old_rzip = "$('rZip').onclick=()=>{const z=exportZip();if(z)msg.innerHTML='<span style=\"color:#7FE0D5\">'+T('Saved ','已保存 ')+esc(z.zipName)+T('. In Lumina it shows as ','。在 Lumina 中显示为 ')+esc(z.dir)+'</span>';};"
    new_rzip = "$('rZip').onclick=async()=>{const b=$('rZip');b.disabled=true;msg.innerHTML='<span class=\"muted\">'+T('Syncing to Lumina…','正在同步到 Lumina……')+'</span>';try{const z=await exportZip();if(z&&z.res&&z.res.status==='imported'){msg.innerHTML='<span style=\"color:#7FE0D5\">'+T('Synced to Lumina: ','已同步到 Lumina 耗材库：')+esc(z.dir)+'</span>';}else if(z){msg.innerHTML='<span class=\"warn\">'+T('Sync cancelled.','已取消同步。')+'</span>';}else{msg.innerHTML='';}}catch(e){msg.innerHTML='<span style=\"color:#FF9A90\">'+esc(e.message)+'</span>';}finally{b.disabled=false;}};"
    assert old_rzip in html, "Could not locate rZip onclick"
    html = _sub(html, old_rzip, new_rzip)
    # Experimental spectral data (per-band E/k under meta.box.bands): its own button, same import path
    html = _sub(html, "T('Spectral data for Lumina (.zip)','光谱数据 Lumina 材料（.zip）')", "T('Sync spectral data to Lumina','同步光谱数据到 Lumina 耗材库')")
    old_rzips = "if($('rZipS'))$('rZipS').onclick=()=>{const z=exportZip(true);if(z)msg.innerHTML='<span style=\"color:#7FE0D5\">'+T('Saved ','已保存 ')+esc(z.zipName)+T(' (experimental spectral data). In Lumina it shows as ','（实验性光谱数据）。在 Lumina 中显示为 ')+esc(z.dir)+'</span>';};"
    new_rzips = "if($('rZipS'))$('rZipS').onclick=async()=>{const b=$('rZipS');b.disabled=true;msg.innerHTML='<span class=\"muted\">'+T('Syncing to Lumina…','正在同步到 Lumina……')+'</span>';try{const z=await exportZip(true);if(z&&z.res&&z.res.status==='imported'){msg.innerHTML='<span style=\"color:#7FE0D5\">'+T('Synced to Lumina with experimental spectral data: ','已同步到 Lumina 耗材库（含实验性光谱数据）：')+esc(z.dir)+'</span>';}else if(z){msg.innerHTML='<span class=\"warn\">'+T('Sync cancelled.','已取消同步。')+'</span>';}else{msg.innerHTML='';}}catch(e){msg.innerHTML='<span style=\"color:#FF9A90\">'+esc(e.message)+'</span>';}finally{b.disabled=false;}};"
    assert old_rzips in html, "Could not locate rZipS onclick"
    html = _sub(html, old_rzips, new_rzips)

    # Add in-memory fallback for store when localStorage is blocked in sandboxed iframe
    old_store = "const store={get(k,d=null){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch{return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}},del(k){try{localStorage.removeItem(k)}catch{}}};"
    new_store = "const __memStore=new Map();const store={get(k,d=null){try{const v=localStorage.getItem(k);return v==null?(__memStore.has(k)?__memStore.get(k):d):JSON.parse(v)}catch{return __memStore.has(k)?__memStore.get(k):d}},set(k,v){__memStore.set(k,v);try{localStorage.setItem(k,JSON.stringify(v))}catch{}},del(k){__memStore.delete(k);try{localStorage.removeItem(k)}catch{}}};"
    assert old_store in html, "Could not locate store"
    html = _sub(html, old_store, new_store)

    # Guard viewLibrary() against route changes while awaiting /api/sessions, and ensure core is loaded before rendering rows
    old_lib_guard = "sessionsList.sort((a,b)=>String(b.id).localeCompare(String(a.id)));\n  $('libCount').textContent="
    new_lib_guard = "if(!F)try{await loadDeviceQ();}catch{}\n  if(route().view!=='library'||!$('libCount'))return;\n  sessionsList.sort((a,b)=>String(b.id).localeCompare(String(a.id)));\n  $('libCount').textContent="
    assert old_lib_guard in html, "Could not locate libCount guard"
    html = _sub(html, old_lib_guard, new_lib_guard)

    # Wire probeHostIn and wrap top-level await startup inside async IIFE after __WS__.ensurePort()
    old_boot = """await pollStatus();
await loadIntegrations();
if(dev&&!dev.wifi_connected&&!dev.sta_configured&&!wifiDismissed&&!location.hash)location.hash='#/wifi';
else if(!location.hash)location.hash='#/library';
await go().catch(showError);
if(kvLoader){
  if(kvFirst){const wait=Math.max(0,2400-performance.now());if(wait>0)await new Promise(r=>setTimeout(r,wait));try{sessionStorage.setItem('kv-seen','1');}catch{}}
  clearTimeout(kvSlowTimer);
  kvLoader.classList.add('fade');setTimeout(()=>kvLoader.remove(),200);
}
async function statusLoop(){if(!busy&&!inFlight)await pollStatus();const r=route();let wait=(r.view==='measure'&&session)||(r.view==='result'&&$('fGo'))?700:3000;setTimeout(statusLoop,wait);}
setTimeout(statusLoop,1000);"""
    new_boot = """if($('probeHostIn')){$('probeHostIn').value=getProbeHost();$('probeTr').onchange=()=>{store.set('fs-probe-transport',$('probeTr').value);applyTransportUi();};$('probePortRefresh').onclick=()=>listProbePorts();$('probeHostBtn').onclick=()=>{store.set('fs-probe-transport',$('probeTr').value);if($('probeTr').value==='usb')store.set('fs-probe-port',$('probePortIn').value);else setProbeHost($('probeHostIn').value);__qLoadedFor=null;F=null;pollStatus().then(()=>go());};$('probeToWifi').onclick=()=>{const ip=$('probeToWifi').dataset.ip;if(!ip)return;setProbeHost('http://'+ip);$('probeHostIn').value='http://'+ip;store.set('fs-probe-transport','wifi');applyTransportUi();__qLoadedFor=null;F=null;pollStatus().then(()=>go());};applyTransportUi();$('probeHostIn').onkeydown=e=>{if(e.key==='Enter')$('probeHostBtn').click();};}
async function statusLoop(){if(!busy&&!inFlight)await pollStatus();const r=route();let wait=(r.view==='measure'&&session)||(r.view==='result'&&$('fGo'))?700:3000;setTimeout(statusLoop,wait);}
__WS__.ensurePort().then(async()=>{
  await pollStatus();
  await loadIntegrations();
  if(dev&&!dev.wifi_connected&&!dev.sta_configured&&!wifiDismissed&&!location.hash)location.hash='#/wifi';
  else if(!location.hash)location.hash='#/library';
  await go().catch(showError);
  if(kvLoader){
    if(kvFirst){const wait=Math.max(0,2400-performance.now());if(wait>0)await new Promise(r=>setTimeout(r,wait));try{sessionStorage.setItem('kv-seen','1');}catch{}}
    clearTimeout(kvSlowTimer);
    kvLoader.classList.add('fade');setTimeout(()=>kvLoader.remove(),200);
  }
  setTimeout(statusLoop,1500);
}).catch(e=>showError(e));"""
    assert old_boot in html, "Could not locate boot line"
    html = _sub(html, old_boot, new_boot)

    OUT_HTML.parent.mkdir(parents=True, exist_ok=True)
    OUT_HTML.write_text(html, encoding="utf-8")
    print(f"Wrote {OUT_HTML} ({len(html)} chars)")


def build_package() -> None:
    files = [
        "manifest.json",
        "LICENSE",
        "README.md",
        "assets/icon.png",
        "ui/index.html",
        "backend/main.py",
        "backend/pylock.toml",
        "backend/lumina_workshop_backend/__init__.py",
        "backend/lumina_workshop_backend/_backend.py",
        "backend/lumina_workshop_backend/_channel.py",
        "backend/lumina_workshop_backend/testing.py",
        "backend/lumina_workshop_backend/LICENSE.txt",
    ]
    with zipfile.ZipFile(OUT_PKG, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for rel in files:
            zf.write(ROOT / rel, rel)
    print(f"Built {OUT_PKG} ({OUT_PKG.stat().st_size} bytes)")


if __name__ == "__main__":
    build_ui()
    build_package()
