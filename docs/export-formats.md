# Export formats

All results leave the probe in open formats. None of them needs Kolvum software to read.

## 1. Lumina material bundle (ZIP)
Written by `webui/lumina_export.js`, byte-compatible with what Lumina Studio's own *export material* writes,
so Lumina's material page imports it directly.
```
lumina_material_export.json            {kind:"lumina_material_export", directory_names:[...]}
materials/<brand>/<name>/material.json
materials/<brand>/<name>/stage_A_parameters.json
lumina_material_bundle.json            per-file sha256, content_hash, material_id, revision_id
```
- `stage_A_parameters.json` holds, per colour channel, `E` (the filament's own colour, linear RGB) and `k`
  (transparency per mm), plus the substrates `C0`.
- Lumina checks every sha256 and the content hash, so do not edit the files inside the ZIP by hand.
- One bundle can carry several materials.
- Examples: `docs/examples/`.

## 2. Optical profile (JSON)
The compact result the probe writes to Spoolman and to the printer (Moonraker database):
```json
{
  "rgb_hex": "D9381E",
  "E": [0.6, 0.1, 0.05],
  "k": [8, 12, 15],
  "band": {"E": [8 values], "k": [8 values]},
  "c0_white": 0.81, "c0_black": 0.04,
  "layer_height_mm": 0.04,
  "fit_error": {"mean_delta_e": 1.1, "max_delta_e": 2.3},
  "swatch_rgb_hex": "D63A22", "swatch_lab": [48.1, 60.2, 50.3]
}
```
`E`, `k`: linear RGB; `band`: the same for each of the eight bands; `fit_error`: ΔE2000 between the model and the
measured patches.

- **Spoolman:** filament `color_hex`, extra fields `optical_profile` (this JSON as a string) and
  `optical_measured_at`; spool extra field `rfid_uid`.
- **Moonraker (Klipper, Snapmaker U1):** database namespace `filament_optics`, keys `channels.<n>` and
  `spools.<card_uid>`.

## 3. Raw session (JSON)
`/api/session/<id>/export`: every reading, see `docs/protocol.md`. Keep it if you might want to refit later.
