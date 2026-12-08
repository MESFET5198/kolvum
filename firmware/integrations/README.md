# Firmware: printer and inventory integrations

`integrations.cpp` is the part of the probe firmware that talks to other systems. It is published as
reference source so you can see exactly what the probe sends to your printer and your Spoolman server.

- **Snapmaker U1 (Moonraker / Klipper):** reads the filament channels (`/printer/objects/query`), writes the
  measured optical profile to the Moonraker database (namespace `filament_optics`, keys `channels.<n>` and
  `spools.<card_uid>`), and, when the printer supports it, the colour (`/printer/filament_detect/set`).
- **Spoolman:** finds or creates the vendor, filament and spool, sets `color_hex`, and stores the optical
  profile in the extra fields `optical_profile` and `optical_measured_at` (filament) and `rfid_uid` (spool).
  It creates those extra fields if they do not exist yet. It only ever changes these keys.
- **Discovery:** mDNS lookup of Moonraker hosts for the setup page.

The rest of the firmware (sensor driver, measurement sequence, factory calibration) is distributed as a
binary. This file does not build on its own: it is compiled together with the closed parts.
Formats: `docs/export-formats.md`. HTTP endpoints: `docs/protocol.md`.
