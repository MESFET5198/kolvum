# Firmware: printer and inventory integrations

`integrations.cpp` is the part of the probe firmware that talks to other systems, published so you can see
exactly what the probe sends to your printer and your Spoolman server.

- **Snapmaker U1 (Moonraker / Klipper):** reads the filament channels (`/printer/objects/query`), writes the
  measured optical profile to the Moonraker database (namespace `filament_optics`, keys `channels.<n>` and
  `spools.<card_uid>`), and, when the printer supports it, the colour (`/printer/filament_detect/set`).
- **Spoolman:** finds or creates the vendor, filament and spool, sets `color_hex`, and stores the optical
  profile in the extra fields `optical_profile` and `optical_measured_at` (filament) and `rfid_uid` (spool).
  It creates those extra fields if they do not exist yet, and changes no other keys.
- **Discovery:** mDNS lookup of Moonraker hosts for the setup page.

This file is a reference: it is built as part of the probe firmware, not on its own.
Formats: `docs/export-formats.md`. HTTP endpoints: `docs/protocol.md`.
