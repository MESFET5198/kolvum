# Measurement core (not in this repository)

The WebUI and the Lumina plugin call a closed module, the **Kolvum measurement core**, for everything that
turns raw sensor readings into material parameters:

| File | Role |
|---|---|
| `fit.js` | Spectral reconstruction, E/k fit, fluorescence correction, measurement-quality checks |
| `reconstruction.js`, `reconstruction.json` | Built-in calibration data |

The core ships inside the official firmware releases. It is not open source.

## What this means for you
- Running the WebUI mock needs these three files. Put them in `webui/core/` or point
  `KOLVUM_CORE_DIR` at a folder that has them.
- The probe itself always serves its own copy (`/fit.js`, `/reconstruction.js`,
  `/reconstruction.json`), and clients (including the Lumina plugin) load and use the device's copy at runtime (see `docs/protocol.md`).
- Everything the core produces leaves the device in the open formats described in `docs/export-formats.md`,
  so you never need the core to read, store or forward results.

## Interface
`webui/index.html` imports the core as `import * as F from '/fit.js'`. The functions it uses are the
contract; their names are visible in `index.html` (`F.<name>`).
