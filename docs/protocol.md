# Device protocol

The probe exposes one HTTP API. The WebUI, the Lumina plugin and any third-party tool all use it.
It is reachable two ways, and both carry exactly the same requests and responses.

## Transports

### Wi-Fi (HTTP)
- On first start the probe opens its own access point `Kolvum-XXXX` (password on the label / screen) and serves
  the WebUI at `http://192.168.4.1/`.
- After you join it to your 2.4 GHz network (WebUI → Wi-Fi), it is reachable at its LAN address and as
  `kolvum-xxxx.local` (mDNS).

### USB serial bridge
Plug the probe into a computer; it appears as a USB CDC serial port. Every HTTP endpoint below is available
through a simple framed bridge, with no network setup.

Request: one line, then exactly `<len>` body bytes:
```
api <id> <METHOD> <path> <len>\n
<body>
```
Response: one header line, `<n>` body bytes, newline:
```
{"type":"api","id":<id>,"status":<http status>,"len":<n>,"crc32":<crc>}\n
<body>\n
```
- `id` is chosen by the client; skip any line that is not a header with your `id` (log lines can appear).
- Check `crc32` (zlib CRC-32 of the body).
- Limits: request body 32 kB, response 256 kB, one request at a time (a second one gets `503 bridge-busy`).
- Open the port with DTR and RTS low: an ESP32-S3 can reset when they change.

A reference client is `lumina-plugin/backend/main.py` (pyserial).

## Conventions
- JSON, UTF-8. Numbers are always finite (`null` instead of NaN/inf).
- Clients must ignore fields they do not know; new fields are added without notice.

## Endpoints

### Device
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/status` | State, firmware, board, white-reference age, LED temperature, supply voltage, Wi-Fi |
| GET | `/reconstruction.json` | Colour model data used by the WebUI (`version` and data). Clients should use the device's copy |
| POST | `/api/settings` | Device settings |
| POST | `/api/display` | Screen on/off |
| POST | `/api/ota` | Firmware update (binary body) |

### Wi-Fi
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/wifi/scan` | Nearby networks |
| POST | `/api/wifi/connect` | `{"ssid","password"}` join a network |
| POST | `/api/wifi/forget` | Forget the stored network |

### Measuring
| Method | Path | Purpose |
|---|---|---|
| GET/POST | `/api/cal` | Read / take the white calibration |
| GET | `/api/measure` | One reading outside a session |
| POST | `/api/session` | Create a session `{"id","material":{"name","brand","type"},"card":{...},"repeats":2}` (`card` optional: the strip manifest from `cards/strip/`) |
| GET | `/api/sessions` | List sessions (summaries) |
| GET | `/api/session/<id>` | The raw session file (schema below) |
| GET | `/api/session/<id>/export` | Same, as a download |
| DELETE | `/api/session/<id>` | Delete |
| POST | `/api/session/<id>/measure` | `{"substrate":"white"\|"black","patch":"P1"}` take and store a reading |
| POST | `/api/session/<id>/discard` | `{"substrate","patch","index"}` drop one reading |
| POST | `/api/session/<id>/fluo` | `{"substrate","patch"}` fluorescence reading of a patch |
| POST | `/api/session/<id>/meta` | Update name / brand / type and other metadata |

### Integrations (see `firmware/integrations/`)
| Method | Path | Purpose |
|---|---|---|
| GET/POST | `/api/integrations` | `{"u1_host","u1_port","u1_api_key","spoolman_url"}` (the key is never returned, only `u1_api_key_set`) |
| GET | `/api/u1/discover` | mDNS search for Moonraker hosts |
| GET | `/api/u1/channels` | The printer's filament channels (vendor, type, colour, RFID card UID) |
| GET/POST | `/api/u1/profile` | Read / write the optical profile of a channel and its spool |
| POST | `/api/spoolman/sync` | Write the optical profile to Spoolman |

Errors: an HTTP status plus `{"ok":false,"code":"...","msg":"..."}` (some older endpoints send `{"error":"..."}`).

## Session file (schema 2)
The raw data of one measured filament: everything needed to fit it again later with any software.
```text
schema 2, id, material {name, brand, type},
card {format, version, variant, layer_height_mm, base_mm, patches[{id, layers, thickness_mm}], measure_order},
repeats,
whites {<white_id>: {ref, rho, gain, int_ms, t_ms, temp_c, W {<source>: [12]}}},
substrates {white|black: {patches {P1..Pn: [entry...]}}}
entry = {source, white_id, dark[12], lit[12], sd[12], R[12], gain, int_ms, white_age_s, t_ms}
fluo (optional) = {version, white {...}, patches {...}, black_patches {...}}
```
- The 12 values per reading are the sensor channels in a fixed order; the colour bands F1–F8 are indices 0–3
  and 6–9.
- `R` is band reflectance against the white reference stated by `white_id` (times its `rho`).
- `source` is `"W"` (older files: `"blue"` or `"violet"`, treat as `"W"`).
- Times are `t_ms` since boot (the probe has no clock); `created_at` is the client's wall-clock time.
