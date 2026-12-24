// Mock Kolvum S1 device (with fake Moonraker + fake Spoolman) for trying the WebUI on a computer.
// Needs the colour model files from your own probe in webui/core/ (see webui/core/README.md).
// node tools/webui_mock.mjs [port]  ->  http://localhost:8765/
// POST /__ctl {"clock":700} ages white, {"glitchNext":true} spoils next reading,
// {"busy":true} simulates active measurement, {"u1Down":true} / {"spoolmanDown":true} simulates network errors,
// {"moveSpool":{"from":1,"to":0}} swaps/moves a channel, {"mutateChannel":{"channel":2,"vendor":"Bambu","rgb_hex":"00FF00"}} mutates a channel,
// {"wifiAuthFail":true} simulates wrong Wi-Fi password.
// Maker: {"maker":600} unlocks maker mode for N s (0 locks), {"patchR":{"G1":[12 values],...}} fixes the spectrum a patch id returns.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WEB = process.env.WEBUI_DIR || path.join(ROOT, 'webui');
// Colour model files served by the probe (fit.js, reconstruction.*); see webui/core/README.md.
const CORE = process.env.KOLVUM_CORE_DIR || path.join(WEB, 'core');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'cards/gradient/manifest.json'), 'utf8'));
const PORT = +process.argv[2] || 8765;

function makeChannel(ch, overrides = {}) {
  return {
    channel: ch,
    empty: true,
    vendor: 'NONE',
    manufacturer: 'NONE',
    type: 'NONE',
    subtype: 'NONE',
    rgb_hex: 'FFFFFF',
    alpha: 255,
    official: false,
    card_uid: null,
    sku: 0,
    ...overrides,
  };
}

function defaultChannels() {
  return [
    makeChannel(0, { empty: false, vendor: 'Snapmaker', manufacturer: 'Snapmaker', type: 'PLA', subtype: 'Basic', rgb_hex: '3A7BD5', official: true, card_uid: '04A1B2C3D4E5F6', sku: 1001 }),
    // CARD_UID > 2^53 (0x04A1B2C3D4E5F607 = 333743517488051719)
    makeChannel(1, { empty: false, vendor: 'Snapmaker', manufacturer: 'Snapmaker', type: 'PLA', subtype: 'Matte', rgb_hex: 'D9381E', official: true, card_uid: '04A1B2C3D4E5F607', sku: 1002 }),
    makeChannel(2, { empty: false, vendor: 'Sunlu', manufacturer: 'Sunlu', type: 'PLA', subtype: 'Yellow', rgb_hex: 'F5C518', official: false, card_uid: null, sku: 0 }),
    makeChannel(3, { empty: true }),
  ];
}

const state = {
  autoSummarize: false, bootAnim: true,
  serial: '', apPassword: '', recon: null, makerUntil: 0, patchR: {}, whiteRef: 'none', dockRho: 0.98,
  whiteId: 0,
  fluoDockId: 0, noDockFluo: false,
  whiteAt: null,
  maxAge: 600,
  clock: 0,
  sessions: {},
  glitchNext: false,
  rho: 0.98,
  busy: false,
  wifiConnected: true,
  staConfigured: true,
  staSsid: 'studio-24g',
  staError: '',
  wifiTxDbm: 15.0,
  wifiAdapt: 'SAVED',
  integrations: { u1_host: '192.168.1.107', u1_port: 80, u1_api_key: '', spoolman_url: '' },
  u1Down: false,
  spoolmanDown: false,
  u1Printing: false,
  u1CanWriteColour: false,
  u1Channels: defaultChannels(),
  moonrakerDb: {}, // key -> record
  spoolman: {
    fields: { filament: {}, spool: {} },
    vendors: [],
    filaments: [],
    spools: [],
  },
};

const E = [0.30, 0.55, 0.20], K = [6, 9, 4], C0W = 0.88, C0B = 0.04;
function spectrum(sub, t, noise) {
  const c0 = sub === 'white' ? C0W : C0B;
  const rgb = [0, 1, 2].map(c => E[c] + (c0 - E[c]) * Math.exp(-K[c] * t));
  const f = [rgb[2], rgb[2], rgb[2], rgb[1], rgb[1], rgb[1], rgb[0], rgb[0]].map(v => Math.max(0, v + noise()));
  return [f[0], f[1], f[2], f[3], 0.5, 0.1, f[4], f[5], f[6], f[7], 0.5, 0.1];
}
const now = () => Date.now() / 1000 + state.clock;
const makerS = () => Math.max(0, Math.round(state.makerUntil - now()));
const whiteAge = () => state.whiteAt == null ? -1 : Math.floor(now() - state.whiteAt);
let gain = 16;

function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  let body = '';
  for await (const c of req) body += c;
  const J = () => JSON.parse(body || '{}');

  if (req.method === 'GET' && !(u.pathname === '/reconstruction.js' && state.recon) && (u.pathname === '/' || u.pathname.endsWith('.js') || u.pathname.endsWith('.json'))) {
    const f = u.pathname === '/' ? 'index.html' : u.pathname.slice(1);
    let fp = path.join(WEB, f);
    if (!fs.existsSync(fp)) fp = path.join(CORE, f);
    if (fs.existsSync(fp)) {
      const ct = f.endsWith('.js') ? 'text/javascript; charset=utf-8' : f.endsWith('.json') ? 'application/json; charset=utf-8' : 'text/html; charset=utf-8';
      res.writeHead(200, { 'Content-Type': ct });
      res.end(fs.readFileSync(fp));
      return;
    }
  }

  if (u.pathname === '/reconstruction.js' && state.recon) {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
    return res.end('export const RECONSTRUCTION=' + JSON.stringify(state.recon) + ';\n');
  }
  if (u.pathname === '/api/status') {
    const a = whiteAge();
    return send(res, 200, {
      fw: '0.9.1', fluo: true, auto_summarize: state.autoSummarize, boot_anim: state.bootAnim, serial: state.serial, maker_s: makerS(), reconstruction: state.recon ? state.recon.version : 'built-in', ap_ssid: 'Kolvum-0000', white_ref: state.whiteRef, dock_rho: state.dockRho,
      sensor: 'colour sensor', sensor_ok: true,
      white_present: state.whiteId > 0, white_stale: a < 0 || a > state.maxAge,
      white_id: state.whiteId, fluo_dock_white_id: state.fluoDockId, white_age_s: a > state.maxAge ? -1 : a, white_max_age_s: state.maxAge,
      rho: state.rho, supply_sense: true, supply_v: 9.6, supply_ok: true,
      ntc: true, led_temp_c: 29.5, ntc_ok: true, cooling: false,
      has_button: true, button: { short: 0, long: 0 },
      chip_temp_c: 42, loop_hz: 430, busy_pct: 5, cpu_mhz: 240,
      last_measure_ms: 1840, last_append_ms: 62,
      free_heap: 250000, min_free_heap: 230000, heap_size: 337748,
      littlefs_free: 3522560, uptime_ms: Math.round(process.uptime() * 1000),
      wifi_connected: state.wifiConnected, sta_configured: state.staConfigured,
      sta_ssid: state.staSsid, sta_error: state.staError, mdns_host: 'kolvum-0000',
      wifi_tx_dbm: state.wifiTxDbm, wifi_auto: true, wifi_adapt: state.wifiAdapt,
      rssi: state.wifiConnected ? -45 : 0, ap_clients: 1,
      sta_ip: state.wifiConnected ? '192.168.1.176' : '0.0.0.0', ap_ip: '192.168.4.1',
    });
  }

  if (u.pathname === '/api/wifi/scan') {
    return send(res, 200, { networks: [{ ssid: 'Example-WiFi-1', rssi: -41, open: false }, { ssid: 'Example-WiFi-2', rssi: -50, open: false }] });
  }
  if (u.pathname === '/api/settings' && req.method === 'POST') {
    const b = J();
    if (typeof b.auto_summarize === 'boolean') state.autoSummarize = b.auto_summarize;
    if (typeof b.boot_anim === 'boolean') state.bootAnim = b.boot_anim;
    return send(res, 200, { ok: true, auto_summarize: state.autoSummarize, boot_anim: state.bootAnim });
  }
  if (u.pathname === '/api/wifi/connect' && req.method === 'POST') {
    const b = J();
    state.staSsid = b.ssid || '';
    if (b.password === 'wrongpass') {
      state.wifiConnected = false;
      state.staConfigured = false;
      state.staError = 'auth';
      state.wifiAdapt = 'AP';
      state.wifiTxDbm = 15.0;
    } else {
      state.wifiConnected = true;
      state.staConfigured = true;
      state.staError = '';
      state.wifiAdapt = 'SAVED';
    }
    return send(res, 200, { ok: true, ssid: state.staSsid });
  }
  if (u.pathname === '/api/wifi/forget' && req.method === 'POST') {
    state.staSsid = ''; state.staConfigured = false; state.wifiConnected = false; state.staError = ''; state.wifiAdapt = 'AP';
    return send(res, 200, { ok: true });
  }

  if (u.pathname === '/api/integrations') {
    if (req.method === 'GET') {
      return send(res, 200, {
        u1_host: state.integrations.u1_host,
        u1_port: state.integrations.u1_port,
        u1_api_key_set: !!state.integrations.u1_api_key,
        u1_api_key_masked: state.integrations.u1_api_key ? '****' : '',
        spoolman_url: state.integrations.spoolman_url,
      });
    }
    if (req.method === 'POST') {
      const b = J();
      if (typeof b.u1_host === 'string') state.integrations.u1_host = b.u1_host.trim();
      if (typeof b.u1_port === 'number') state.integrations.u1_port = b.u1_port;
      if (typeof b.u1_api_key === 'string' && b.u1_api_key !== '****') state.integrations.u1_api_key = b.u1_api_key;
      if (typeof b.spoolman_url === 'string') state.integrations.spoolman_url = b.spoolman_url.trim().replace(/\/+$/, '');
      return send(res, 200, {
        u1_host: state.integrations.u1_host,
        u1_port: state.integrations.u1_port,
        u1_api_key_set: !!state.integrations.u1_api_key,
        u1_api_key_masked: state.integrations.u1_api_key ? '****' : '',
        spoolman_url: state.integrations.spoolman_url,
      });
    }
  }

  if (u.pathname === '/api/u1/discover') {
    if (state.busy) return send(res, 503, { ok: false, error: 'busy' });
    return send(res, 200, { ok: true, hosts: [{ name: 'snapmaker-u1', ip: '192.168.1.107', port: 80 }] });
  }

  if (u.pathname === '/api/u1/channels') {
    if (state.busy) return send(res, 503, { ok: false, error: 'busy' });
    if (!state.integrations.u1_host || state.u1Down) return send(res, 502, { ok: false, where: 'u1', http: 0, msg: 'U1 unreachable' });
    return send(res, 200, {
      ok: true, reachable: true, printing: state.u1Printing, print_state: state.u1Printing ? 'printing' : 'standby',
      can_write_colour: state.u1CanWriteColour,
      channels: state.u1Channels,
      state_raw: state.u1Channels.map(c => c.empty ? 0 : 1),
    });
  }

  if (u.pathname === '/api/u1/profile') {
    if (state.busy) return send(res, 503, { ok: false, error: 'busy' });
    if (!state.integrations.u1_host || state.u1Down) return send(res, 502, { ok: false, where: 'u1', http: 0, msg: 'U1 unreachable' });
    if (req.method === 'GET') {
      const ch = Number(u.searchParams.get('channel'));
      if (!Number.isInteger(ch) || ch < 0 || ch > 3) return send(res, 400, { ok: false, error: 'invalid channel' });
      const chRec = state.moonrakerDb['channels.' + ch] || null;
      const uid = u.searchParams.get('card_uid') || (chRec && chRec.u1 && chRec.u1.card_uid) || '';
      const spRec = uid ? (state.moonrakerDb['spools.' + uid] || null) : null;
      return send(res, 200, { ok: true, channel_record: chRec, spool_record: spRec });
    }
    if (req.method === 'POST') {
      const b = J();
      const ch = b.channel;
      const writeChannel = b.write_channel !== false;
      if (!Number.isInteger(ch) || ch < 0 || ch > 3 || !b.record) return send(res, 400, { ok: false, error: 'channel and record required' });
      const rec = structuredClone(b.record);
      rec.source = { ...(rec.source || {}), device: 'Kolvum S1', device_id: '001122334455', fw: '0.9.1' };
      const uid = b.card_uid || (rec.u1 && rec.u1.card_uid) || '';
      if (!writeChannel && !uid) return send(res, 400, { ok: false, error: 'write_channel=false requires card_uid' });
      const keys = [];
      if (writeChannel) {
        state.moonrakerDb['channels.' + ch] = rec;
        keys.push('channels.' + ch);
      }
      if (uid) {
        state.moonrakerDb['spools.' + uid] = rec;
        keys.push('spools.' + uid);
      }
      return send(res, 200, { ok: true, keys });
    }
  }

  if (u.pathname === '/api/spoolman/sync' && req.method === 'POST') {
    if (state.busy) return send(res, 503, { ok: false, error: 'busy' });
    if (!state.integrations.spoolman_url || state.spoolmanDown) return send(res, 502, { ok: false, where: 'spoolman', http: 0, msg: 'Spoolman unreachable' });
    const b = J();
    const sm = state.spoolman;
    sm.fields.filament.optical_profile = 'text';
    sm.fields.filament.optical_measured_at = 'text';
    sm.fields.spool.rfid_uid = 'text';

    const vName = (b.vendor && b.vendor !== 'NONE') ? b.vendor : 'Generic';
    let vendor = sm.vendors.find(v => v.name.toLowerCase() === vName.toLowerCase());
    if (!vendor) { vendor = { id: sm.vendors.length + 1, name: vName }; sm.vendors.push(vendor); }

    let spool = b.existing_spool_id ? sm.spools.find(s => s.id === b.existing_spool_id) : null;
    if (!spool && b.card_uid) spool = sm.spools.find(s => s.extra.rfid_uid === JSON.stringify(b.card_uid));

    let fil = b.existing_filament_id ? sm.filaments.find(f => f.id === b.existing_filament_id) : null;
    if (!fil && spool) fil = sm.filaments.find(f => f.id === spool.filament_id);
    if (!fil) fil = sm.filaments.find(f => f.vendor_id === vendor.id && f.material.toLowerCase() === (b.material || 'PLA').toLowerCase() && f.name.toLowerCase() === (b.name || 'Filament').toLowerCase());

    const extraFil = {
      optical_profile: JSON.stringify(JSON.stringify(b.profile || {})),
      optical_measured_at: JSON.stringify(b.measured_at || ''),
    };
    if (fil) {
      fil.color_hex = String(b.rgb_hex || 'FFFFFF').replace(/^#/, '');
      fil.extra = { ...fil.extra, ...extraFil };
    } else {
      fil = { id: sm.filaments.length + 1, vendor_id: vendor.id, material: b.material || 'PLA', name: b.name || 'Filament', diameter: 1.75, density: 1.24, color_hex: String(b.rgb_hex || 'FFFFFF').replace(/^#/, ''), extra: extraFil };
      sm.filaments.push(fil);
    }

    if (spool) {
      if (b.card_uid) spool.extra = { ...spool.extra, rfid_uid: JSON.stringify(b.card_uid) };
    } else {
      spool = { id: sm.spools.length + 1, filament_id: fil.id, extra: b.card_uid ? { rfid_uid: JSON.stringify(b.card_uid) } : {} };
      sm.spools.push(spool);
    }
    return send(res, 200, { ok: true, vendor_id: vendor.id, filament_id: fil.id, spool_id: spool.id });
  }

  if (u.pathname === '/api/maker') {
    const armed = makerS() > 0;
    return send(res, 200, { armed, remaining_s: makerS(), serial: state.serial, ap_ssid: 'Kolvum-0000', ap_password_set: !!state.apPassword, ...(armed && state.apPassword ? { ap_password: state.apPassword } : {}), reconstruction: { custom: !!state.recon, version: state.recon ? state.recon.version : '' }, fw: '0.9.1' });
  }
  if (u.pathname.startsWith('/api/maker/')) {
    if (makerS() <= 0) return send(res, 403, { error: 'maker-not-armed' });
    if (u.pathname === '/api/maker/identity' && req.method === 'POST') {
      const b = J();
      if (typeof b.serial === 'string') state.serial = b.serial.slice(0, 31);
      if (typeof b.ap_password === 'string') { if (b.ap_password && b.ap_password.length < 8) return send(res, 400, { error: 'password must be 8-63 characters' }); state.apPassword = b.ap_password; }
      return send(res, 200, { ok: true, serial: state.serial, ap_password_set: !!state.apPassword });
    }
    if (u.pathname === '/api/maker/reconstruction' && req.method === 'POST') {
      const b = J();
      if (!b.version || !Array.isArray(b.Q) || b.Q.length !== 3 || b.Q.some(r => !Array.isArray(r) || r.length !== 8)) return send(res, 400, { error: 'bad reconstruction' });
      state.recon = b;
      return send(res, 200, { ok: true, version: b.version });
    }
    if (u.pathname === '/api/maker/reconstruction' && req.method === 'DELETE') { state.recon = null; return send(res, 200, { ok: true }); }
  }
  if (u.pathname === '/api/cal') {
    const b = J();
    const ref = b.ref || 'other';
    if (ref === 'dock' && b.rho && makerS() <= 0) return send(res, 403, { error: 'maker-not-armed' });
    const rho = b.rho || (ref === 'dock' ? state.dockRho : state.rho);
    state.rho = rho; state.whiteRef = ref; if (ref === 'dock') state.dockRho = rho;
    state.whiteId++;
    state.whiteAt = now();
    gain = state.whiteId % 2 ? 16 : 32;
    state.fluoDockId = state.noDockFluo ? 0 : state.whiteId;
    return send(res, 200, { type: 'cal', ok: true, white_id: state.whiteId, dock_fluo: !state.noDockFluo });
  }
  if (u.pathname === '/api/sessions') {
    return send(res, 200, { sessions: Object.values(state.sessions).map(s => ({ id: s.id, name: s.material.name, readings: Object.values(s.substrates).reduce((n, sub) => n + Object.values(sub.patches).reduce((a, r) => a + r.length, 0), 0) })) });
  }
  if (u.pathname === '/api/session' && req.method === 'POST') {
    const b = J();
    if (state.sessions[b.id]) return send(res, 400, { error: 'exists' });
    const s = { schema: 2, id: b.id, material: b.material, card: b.card || MANIFEST, whites: {}, substrates: { white: { patches: {} }, black: { patches: {} } } };
    if (b.u1) s.u1 = b.u1;
    if (b.spoolman) s.spoolman = b.spoolman;
    if (b.repeats) s.repeats = Math.max(1, Math.min(2, b.repeats | 0));
    for (const sub of ['white', 'black']) {
      const patches = (s.card.patches || s.card[sub].patches);
      for (const p of patches) s.substrates[sub].patches[p.id] = [];
    }
    state.sessions[b.id] = s;
    return send(res, 201, s);
  }
  const m = u.pathname.match(/^\/api\/session\/([^/]+)(?:\/(\w+))?$/);
  if (m) {
    const s = state.sessions[m[1]];
    if (!s) return send(res, 404, { error: 'session not found' });
    if (req.method === 'GET') return send(res, 200, s);
    if (req.method === 'DELETE') { delete state.sessions[m[1]]; return send(res, 200, { ok: true }); }
    if (m[2] === 'meta' && req.method === 'POST') {
      const b = J();
      if (b.u1) s.u1 = b.u1;
      if (b.spoolman) s.spoolman = b.spoolman;
      return send(res, 200, { ok: true, u1: s.u1, spoolman: s.spoolman });
    }
    if (m[2] === 'measure') {
      const a = whiteAge();
      if (state.whiteId === 0) return send(res, 503, { ok: false, code: 'NOWHITE', msg: 'calibrate white first' });
      if (a > state.maxAge) return send(res, 503, { ok: false, code: 'WHITESTALE', msg: 'white reference expired, calibrate again' });
      const b = J();
      // same rule as firmware parseTarget(): short [A-Za-z0-9_] id that the session has
      if (!['white', 'black'].includes(b.substrate) || !/^[A-Za-z0-9_]{1,8}$/.test(b.patch || '') || !s.substrates[b.substrate].patches[b.patch]) return send(res, 400, { ok: false, msg: 'bad substrate or patch in the request' });
      const patches = (s.card.patches || s.card[b.substrate].patches);
      const p = patches.find(x => x.id === b.patch);
      let noise = () => (Math.random() - 0.5) * 0.002;
      if (state.glitchNext) { state.glitchNext = false; noise = () => 0.08; }
      const fixed = state.patchR[b.patch];
      const R = fixed ? fixed.map(x => x * (1 + noise() * 0.5)) : spectrum(b.substrate, p.thickness_mm, noise);
      const W = 1000 * gain / 16;
      const entry = { source: 'blue', white_id: state.whiteId, dark: Array(12).fill(10), lit: R.map(r => Math.round(10 + r / state.rho * W)), sd: Array(12).fill(2), R, gain, int_ms: 154, white_age_s: a, t_ms: 0 };
      if (!s.whites[state.whiteId]) s.whites[state.whiteId] = { rho: state.rho, gain, W: { blue: Array(12).fill(W) } };
      const arr = s.substrates[b.substrate].patches[b.patch];
      arr.push(entry);
      while (arr.length > 4) arr.shift();
      return send(res, 200, { ok: true, substrate: b.substrate, patch: b.patch, count: arr.length, entry });
    }
    if (m[2] === 'fluo') {
      const b = J();
      if (state.whiteId === 0) return send(res, 503, { ok: false, code: 'NOWHITE', msg: 'calibrate white first' });
      const wB = [0, 0, 0, 0, 0, 0, 0, 120, 3000, 2400, 0, 0], shapeA = [0, 0, 0, 0, 0, 0, 0, 1.4, 1, 0.45, 0, 0];
      const ch = (sig, gain) => ({ gain, int_ms: 154, sat: false, sag: false, dark: Array(12).fill(10), lit: sig.map(x => Math.round(10 + x)), signal: sig.map(x => Math.round(x)) });
      let entry;
      if (b.patch === 'DOCK' && b.reuse && state.fluoDockId !== state.whiteId) return send(res, 409, { ok: false, code: 'NODOCK', msg: 'no red + UV reading for the current white reference' });
      if (b.patch === 'DOCK') entry = { white_id: state.whiteId, rho: state.rho, white_ref: state.whiteRef, B: ch(wB.map(x => x * state.rho), 16), A: ch(Array(12).fill(3), 512), t_ms: 0, ...(b.reuse ? { source: 'white_cal', reused: true } : {}) };
      else {
        const sub = b.substrate === 'black' ? 'black' : 'white';
        const arr = s.substrates[sub] && s.substrates[sub].patches[b.patch];
        if (!arr || !arr.length) return send(res, 400, { ok: false, msg: 'session has no ' + sub + ' patch with this id' });
        const p = (s.card.patches || s.card[sub].patches).find(x => x.id === b.patch), t = p.thickness_mm ?? 0.5;
        const R = Array.from({ length: 12 }, (_, c) => arr.reduce((a, e) => a + e.R[c], 0) / arr.length);
        const rate = sub === 'black' ? 4 : 12;
        const e = [7, 8, 9].reduce((o, c) => (o[c] = (state.fluoE || 0) * shapeA[c] * (1 - Math.exp(-rate * t)), o), {});
        const bright = sub === 'white' ? [200, 150, 100, 90, 0, 0, 60, 50, 40, 30, 0, 0].map(x => x * Math.exp(-8 * t)) : Array(12).fill(0);
        entry = { white_id: state.whiteId, rho: state.rho, white_ref: state.whiteRef, B: ch(wB.map((x, c) => x * Math.max(0, R[c] - (e[c] || 0))), 16), A: ch(shapeA.map((x, c) => 4000 * x * (e[8] || 0) + 3 + bright[c]), 512), t_ms: 0 };
      }
      if (!s.whites) s.whites = {};
      if (!s.whites[state.whiteId]) s.whites[state.whiteId] = { rho: state.rho, gain: 16, W: { blue: Array(12).fill(20000) } };
      s.fluo = s.fluo || { version: 1 };
      if (b.patch === 'DOCK') s.fluo.white = entry; else { const k = b.substrate === 'black' ? 'black_patches' : 'patches'; s.fluo[k] = s.fluo[k] || {}; s.fluo[k][b.patch] = entry; }
      return send(res, 200, { ok: true, patch: b.patch, substrate: b.substrate === 'black' ? 'black' : 'white', entry, whites: s.whites });
    }
    if (m[2] === 'fluo_swap') {
      if (!s.fluo) return send(res, 400, { ok: false, msg: 'session has no fluorescence pass' });
      const w = s.fluo.patches, b = s.fluo.black_patches; delete s.fluo.patches; delete s.fluo.black_patches;
      if (b) s.fluo.patches = b; if (w) s.fluo.black_patches = w;
      return send(res, 200, { ok: true, fluo: s.fluo });
    }
    if (m[2] === 'discard') {
      const b = J();
      const arr = s.substrates[b.substrate].patches[b.patch];
      let i = b.index ?? -1;
      if (i < 0) i += arr.length;
      if (i < 0 || i >= arr.length) return send(res, 404, { ok: false });
      arr.splice(i, 1);
      return send(res, 200, { ok: true, count: arr.length });
    }
  }
  if (u.pathname === '/__ctl') {
    const b = J();
    if (b.loadSession) state.sessions[b.loadSession.id] = b.loadSession;
    if ('noDockFluo' in b) state.noDockFluo = !!b.noDockFluo;
    if (b.white) { state.whiteId++; state.whiteAt = now(); state.fluoDockId = state.noDockFluo ? 0 : state.whiteId; }
    if (typeof b.maker === 'number') state.makerUntil = now() + b.maker;
    if (b.patchR) Object.assign(state.patchR, b.patchR);
    if (b.moveSpool) {
      const { from, to } = b.moveSpool;
      const src = { ...state.u1Channels[from], channel: to };
      const dst = { ...state.u1Channels[to], channel: from };
      state.u1Channels[to] = src;
      state.u1Channels[from] = dst;
    }
    if (b.mutateChannel) {
      const { channel, ...rest } = b.mutateChannel;
      Object.assign(state.u1Channels[channel], rest);
    }
    if (b.wifiAuthFail) {
      state.wifiConnected = false; state.staConfigured = false; state.staError = 'auth'; state.wifiAdapt = 'AP'; state.wifiTxDbm = 15.0;
    }
    if (typeof b.seedSpools === 'number' && b.seedSpools > 0) {
      const sm = state.spoolman;
      let v = sm.vendors.find(x => x.name === 'SeedVendor');
      if (!v) { v = { id: sm.vendors.length + 1, name: 'SeedVendor' }; sm.vendors.push(v); }
      let f = sm.filaments.find(x => x.name === 'SeedFil');
      if (!f) { f = { id: sm.filaments.length + 1, vendor_id: v.id, material: 'PLA', name: 'SeedFil', color_hex: '888888', extra: {} }; sm.filaments.push(f); }
      for (let i = 0; i < b.seedSpools; i++) {
        const sid = sm.spools.length + 1;
        sm.spools.push({ id: sid, filament_id: f.id, extra: { rfid_uid: JSON.stringify('AA0000' + String(sid).padStart(8, '0')) } });
      }
    }
    if (b.deleteSpoolmanIds) {
      state.spoolman.filaments = [];
      state.spoolman.spools = [];
    }
    if (b.seedCustomFilament) {
      const sm = state.spoolman;
      const c = b.seedCustomFilament;
      let v = sm.vendors.find(x => x.name === (c.vendor || 'CustomVendor'));
      if (!v) { v = { id: sm.vendors.length + 1, name: c.vendor || 'CustomVendor' }; sm.vendors.push(v); }
      const f = {
        id: sm.filaments.length + 1,
        vendor_id: v.id,
        material: c.material || 'PETG',
        name: c.name || 'User Custom Name',
        diameter: c.diameter ?? 2.85,
        density: c.density ?? 1.29,
        color_hex: c.color_hex || '112233',
        extra: { ...(c.extra || {}) },
      };
      sm.filaments.push(f);
      const sp = {
        id: sm.spools.length + 1,
        filament_id: f.id,
        extra: c.card_uid ? { rfid_uid: JSON.stringify(c.card_uid), ...(c.spool_extra || {}) } : { ...(c.spool_extra || {}) },
      };
      sm.spools.push(sp);
      return send(res, 200, { ok: true, vendor_id: v.id, filament_id: f.id, spool_id: sp.id });
    }
    if (b.inspectSpoolman) {
      return send(res, 200, { ok: true, spoolman: state.spoolman });
    }
    for (const k of ['fluoE', 'clock', 'glitchNext', 'busy', 'u1Down', 'spoolmanDown', 'u1Printing', 'u1CanWriteColour']) {
      if (k in b) state[k] = b[k];
    }
    return send(res, 200, { ok: true, spoolmanCounts: { vendors: state.spoolman.vendors.length, filaments: state.spoolman.filaments.length, spools: state.spoolman.spools.length } });
  }
  send(res, 404, { error: 'not found' });
});

server.listen(PORT, () => console.log('mock on', PORT));
