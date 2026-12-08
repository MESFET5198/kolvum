// Mock tests for the printer integrations (U1 Moonraker database, optional Spoolman, Wi-Fi auth error, proxy allow-list).
// Run: node tools/test_u1_integration.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 18765;
const BASE = `http://127.0.0.1:${PORT}`;

const child = spawn(process.execPath, [path.join(ROOT, 'tools/webui_mock.mjs'), String(PORT)], {
  stdio: ['ignore', 'pipe', 'pipe'],
});

await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('mock startup timeout')), 5000);
  child.stdout.on('data', d => {
    if (String(d).includes('mock on')) { clearTimeout(t); resolve(); }
  });
  child.stderr.on('data', d => process.stderr.write(d));
  child.on('exit', code => reject(new Error('mock exited early: ' + code)));
});

async function req(p, opt = {}) {
  const r = await fetch(BASE + p, opt);
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}
const post = (p, body) => req(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

try {
  // 1. Proxy allow-list: arbitrary paths rejected with 404
  {
    const r1 = await req('/api/u1/gcode');
    assert.equal(r1.status, 404);
    const r2 = await req('/api/proxy?url=http://192.168.1.107/printer/gcode/script');
    assert.equal(r2.status, 404);
  }

  // 2. Channels + CARD_UID > 2^53 preserved as exact uppercase hex string + can_write_colour false
  {
    const r = await req('/api/u1/channels');
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
    assert.equal(r.json.can_write_colour, false);
    assert.equal(r.json.channels.length, 4);
    assert.equal(r.json.channels[1].card_uid, '04A1B2C3D4E5F607');
    assert.equal(typeof r.json.channels[1].card_uid, 'string');
    assert.equal(r.json.channels[2].card_uid, null);
    assert.equal(r.json.channels[3].empty, true);
  }

  // 3. Save to printer (RFID > 2^53), reload, then move RFID spool to another channel and verify record follows
  {
    const record = {
      schema: 1,
      source: { device: 'Kolvum S1', reconstruction: 'task06-v3-card', session_id: 's-rfid' },
      measured_at: '2026-11-23T16:20:00+08:00',
      u1: { channel: 1, card_uid: '04A1B2C3D4E5F607', vendor: 'Snapmaker', type: 'PLA', subtype: 'Matte', rgb_hex: 'D9381E' },
      profile: { rgb_hex: 'D9381E', E: [0.6, 0.1, 0.05], k: [8, 12, 15], band: { E: Array(8).fill(0.2), k: Array(8).fill(10) }, c0_white: 0.81, c0_black: 0.04, layer_height_mm: 0.04, fit_error: { mean_delta_e: 1.1, max_delta_e: 2.3 } },
    };
    const sv = await post('/api/u1/profile', { channel: 1, card_uid: '04A1B2C3D4E5F607', record });
    assert.equal(sv.status, 200);
    assert.deepEqual(sv.json.keys, ['channels.1', 'spools.04A1B2C3D4E5F607']);

    const ld1 = await req('/api/u1/profile?channel=1&card_uid=04A1B2C3D4E5F607');
    assert.equal(ld1.json.channel_record.u1.card_uid, '04A1B2C3D4E5F607');
    assert.equal(ld1.json.spool_record.u1.card_uid, '04A1B2C3D4E5F607');
    assert.equal(ld1.json.spool_record.source.fw, '0.9.1');

    // Move RFID spool from channel 1 to channel 0
    await post('/__ctl', { moveSpool: { from: 1, to: 0 } });
    const chAfter = await req('/api/u1/channels');
    assert.equal(chAfter.json.channels[0].card_uid, '04A1B2C3D4E5F607');
    const ldMoved = await req('/api/u1/profile?channel=0&card_uid=04A1B2C3D4E5F607');
    assert.equal(ldMoved.json.spool_record.u1.card_uid, '04A1B2C3D4E5F607');
    assert.equal(ldMoved.json.spool_record.profile.rgb_hex, 'D9381E');
  }

  // 4. Non-RFID record flagged as different spool after channel vendor/colour changes
  {
    const rec = {
      schema: 1,
      source: { device: 'Kolvum S1', reconstruction: 'task06-v3-card', session_id: 's-nonrfid' },
      measured_at: '2026-11-23T16:25:00+08:00',
      u1: { channel: 2, card_uid: null, vendor: 'Sunlu', type: 'PLA', subtype: 'Yellow', rgb_hex: 'F5C518' },
      profile: { rgb_hex: 'F5C518', E: [0.8, 0.7, 0.1], k: [6, 7, 14], band: { E: Array(8).fill(0.4), k: Array(8).fill(8) }, c0_white: 0.81, c0_black: 0.04, layer_height_mm: 0.04, fit_error: { mean_delta_e: 1.0, max_delta_e: 2.0 } },
    };
    const sv = await post('/api/u1/profile', { channel: 2, card_uid: '', record: rec });
    assert.deepEqual(sv.json.keys, ['channels.2']);

    await post('/__ctl', { mutateChannel: { channel: 2, vendor: 'Bambu', rgb_hex: '00FF00' } });
    const ch = (await req('/api/u1/channels')).json.channels[2];
    const ld = (await req('/api/u1/profile?channel=2')).json.channel_record;
    const mismatch = ld.u1.vendor !== ch.vendor || ld.u1.rgb_hex !== ch.rgb_hex;
    assert.equal(mismatch, true);
  }

  // 5. Spoolman: hidden when no URL, idempotent sync when URL set, network errors returned
  {
    const cfg0 = await req('/api/integrations');
    assert.equal(cfg0.json.spoolman_url, '');
    const failNoUrl = await post('/api/spoolman/sync', { vendor: 'Sunlu', material: 'PLA', name: 'Yellow', rgb_hex: 'F5C518', profile: {} });
    assert.equal(failNoUrl.status, 502);
    assert.equal(failNoUrl.json.ok, false);
    assert.equal(failNoUrl.json.where, 'spoolman');

    await post('/api/integrations', { spoolman_url: 'http://192.168.1.99:7912' });
    const syncBody = { vendor: 'Snapmaker', material: 'PLA', name: 'Matte Red', rgb_hex: 'D9381E', card_uid: '04A1B2C3D4E5F607', measured_at: '2026-11-23T16:20:00Z', profile: { rgb_hex: 'D9381E', E: [0.6, 0.1, 0.05], k: [8, 12, 15] } };
    const s1 = await post('/api/spoolman/sync', syncBody);
    assert.equal(s1.status, 200);
    assert.equal(s1.json.ok, true);
    const s2 = await post('/api/spoolman/sync', { ...syncBody, existing_filament_id: s1.json.filament_id, existing_spool_id: s1.json.spool_id });
    assert.equal(s2.status, 200);
    assert.equal(s2.json.filament_id, s1.json.filament_id);
    assert.equal(s2.json.spool_id, s1.json.spool_id);
    const counts = (await post('/__ctl', {})).json.spoolmanCounts;
    assert.equal(counts.vendors, 1);
    assert.equal(counts.filaments, 1);
    assert.equal(counts.spools, 1);

    // Network error reporting (not swallowed)
    await post('/__ctl', { u1Down: true });
    const u1Err = await req('/api/u1/channels');
    assert.equal(u1Err.status, 502);
    assert.equal(u1Err.json.ok, false);
    assert.equal(u1Err.json.where, 'u1');
    await post('/__ctl', { u1Down: false });
  }

  // 6. Busy while measuring
  {
    await post('/__ctl', { busy: true });
    const b1 = await req('/api/u1/channels');
    assert.equal(b1.status, 503);
    assert.equal(b1.json.error, 'busy');
    const b2 = await post('/api/spoolman/sync', {});
    assert.equal(b2.status, 503);
    assert.equal(b2.json.error, 'busy');
    await post('/__ctl', { busy: false });
  }

  // 7. Wi-Fi wrong password: AP stays at default power (15 dBm), sta_error: "auth", mdns_host exposed
  {
    await post('/api/wifi/connect', { ssid: 'Example-WiFi-1', password: 'wrongpass' });
    const st = await req('/api/status');
    assert.equal(st.json.sta_error, 'auth');
    assert.equal(st.json.wifi_connected, false);
    assert.equal(st.json.wifi_adapt, 'AP');
    assert.equal(st.json.wifi_tx_dbm, 15);
    assert.match(st.json.mdns_host, /^kolvum-[0-9a-f]{4}$/);
  }

  // 8. Review item 2: unmeasured RFID spool on a channel with another spool's channel_record must NOT match
  {
    // Channel 1 still holds channels.1 for 04A1B2C3D4E5F607, while live channel 1 now holds 04A1B2C3D4E5F6 (never measured)
    const ch1 = (await req('/api/u1/channels')).json.channels[1];
    assert.equal(ch1.card_uid, '04A1B2C3D4E5F6');
    const r = (await req('/api/u1/profile?channel=1&card_uid=' + ch1.card_uid)).json;
    assert.equal(r.spool_record, null);
    assert.equal(r.channel_record.u1.card_uid, '04A1B2C3D4E5F607');
    const chMatch = !!(r.channel_record && r.channel_record.u1 && r.channel_record.u1.card_uid === ch1.card_uid);
    const rec = ch1.card_uid ? (r.spool_record || (chMatch ? r.channel_record : null)) : r.channel_record;
    assert.equal(rec, null);
  }

  // 9. Review item 3: write_channel=false writes only spools.<uid> and preserves channels.<n>
  {
    const before = (await req('/api/u1/profile?channel=1&card_uid=04A1B2C3D4E5F607')).json.channel_record;
    const recNew = {
      schema: 1,
      source: { device: 'Kolvum S1', reconstruction: 'task06-v3-card', session_id: 's-rfid-only' },
      measured_at: '2026-11-23T17:00:00+08:00',
      u1: { channel: 1, card_uid: '04A1B2C3D4E5F6', vendor: 'Snapmaker', type: 'PLA', subtype: 'Basic', rgb_hex: '3A7BD5' },
      profile: { rgb_hex: '3A7BD5', E: [0.2, 0.4, 0.8], k: [9, 7, 5] },
    };
    const sv = await post('/api/u1/profile', { channel: 1, card_uid: '04A1B2C3D4E5F6', write_channel: false, record: recNew });
    assert.equal(sv.status, 200);
    assert.deepEqual(sv.json.keys, ['spools.04A1B2C3D4E5F6']);
    const after = (await req('/api/u1/profile?channel=1&card_uid=04A1B2C3D4E5F6')).json;
    assert.equal(after.channel_record.u1.card_uid, before.u1.card_uid);
    assert.equal(after.spool_record.u1.card_uid, '04A1B2C3D4E5F6');
  }

  // 10. Review items 5 & 9: Spoolman sync with 200 seeded spools and stale existing IDs falls back cleanly
  {
    await post('/__ctl', { seedSpools: 200 });
    const syncBody = {
      vendor: 'Snapmaker', material: 'PLA', name: 'Matte Red', rgb_hex: 'D9381E',
      card_uid: '04A1B2C3D4E5F607', measured_at: '2026-11-23T17:10:00Z',
      profile: { rgb_hex: 'D9381E', E: [0.6, 0.1, 0.05], k: [8, 12, 15] },
      existing_filament_id: 99999, existing_spool_id: 99999,
    };
    const r = await post('/api/spoolman/sync', syncBody);
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
    assert.ok(r.json.filament_id > 0 && r.json.filament_id !== 99999);
    assert.ok(r.json.spool_id > 0 && r.json.spool_id !== 99999);
  }

  // 11. Review 2 items 2 & 3: Spoolman PATCH preserves user filament fields and unrelated extra keys
  {
    const seeded = (await post('/__ctl', {
      seedCustomFilament: {
        vendor: 'UserBrand',
        material: 'PETG',
        name: 'My Special PETG',
        diameter: 2.85,
        density: 1.29,
        color_hex: '112233',
        extra: { user_note: '"keep me"' },
        card_uid: 'AABBCCDDEEFF0011',
        spool_extra: { shelf: '"A3"' },
      },
    })).json;
    const synced = await post('/api/spoolman/sync', {
      vendor: 'Generic',
      material: 'PLA',
      name: 'Overwriting Name Attempt',
      rgb_hex: '445566',
      card_uid: 'AABBCCDDEEFF0011',
      measured_at: '2026-11-24T18:00:00Z',
      profile: { rgb_hex: '445566', E: [0.3, 0.3, 0.3], k: [7, 7, 7] },
      existing_filament_id: seeded.filament_id,
      existing_spool_id: seeded.spool_id,
    });
    assert.equal(synced.status, 200);
    assert.equal(synced.json.filament_id, seeded.filament_id);
    assert.equal(synced.json.spool_id, seeded.spool_id);

    const sm = (await post('/__ctl', { inspectSpoolman: true })).json.spoolman;
    const fil = sm.filaments.find(f => f.id === seeded.filament_id);
    const sp = sm.spools.find(s => s.id === seeded.spool_id);
    assert.equal(fil.name, 'My Special PETG');
    assert.equal(fil.material, 'PETG');
    assert.equal(fil.diameter, 2.85);
    assert.equal(fil.density, 1.29);
    assert.equal(fil.color_hex, '445566');
    assert.equal(fil.extra.user_note, '"keep me"');
    assert.ok(fil.extra.optical_profile);
    assert.equal(sp.filament_id, seeded.filament_id);
    assert.equal(sp.extra.shelf, '"A3"');
    assert.equal(sp.extra.rfid_uid, '"AABBCCDDEEFF0011"');
  }

  console.log('ALL INTEGRATION MOCK TESTS PASSED');
} finally {
  child.kill();
}
