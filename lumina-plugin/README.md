# Kolvum Probe

Lumina Studio Creative Workshop module for the Kolvum S1 filament probe: connect over USB or Wi-Fi, calibrate,
measure gradient strips and import the measured materials straight into Lumina's material library
(under `Kolvum/`).

Install it from the Workshop, or download the `.lumina-workshop` package from the
[releases](https://github.com/MESFET5198/kolvum-probe-workshop/releases).

## Requirements

- Desktop Lumina Studio (the browser build runs official modules only) with Workshop API ≥ 1.2.0.
- The host must grant the `material.import` permission.
- **Wi-Fi:** the probe and the PC on the same network; enter the probe's address (IP or
  `kolvum-xxxx.local`) in the header.
- **USB:** plug the probe into the PC that runs Lumina, choose USB and its port (Espressif ports are listed first).
  Everything works over USB, including the Wi-Fi page to put the probe on the network; once it has joined, the
  header offers "Use Wi-Fi (ip)". Close serial monitors / flashers first: one program at a time can hold the port.
  Uses pyserial (locked in `backend/pylock.toml`) and declares `external-files` for the serial device.

## Colour model

The plugin uses the colour model of the connected probe (loaded over USB or Wi-Fi when it connects), so its
results always match the probe's own WebUI. Connect a probe before measuring.

## Tests

`python -m pytest lumina-plugin/tests` (USB transport and wireless HTTP OTA against a fake probe).

## Build

`python build_plugin.py` regenerates `ui/index.html` from `webui/` and packs the `.lumina-workshop` package.
Rebuild after any WebUI change.

## License

GPL-3.0-or-later (`LICENSE`), the same licence as the bundled Workshop SDK
(`backend/lumina_workshop_backend/`).
