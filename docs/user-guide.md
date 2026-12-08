# Measuring a filament

You need the probe, the strip track, and two gradient strips of the filament: one on a white substrate and
one on a black substrate, printed **in the same job** (files: `cards/strip/`).

1. **Open the WebUI**: join the probe's hotspot `Kolvum-XXXX` and open `http://192.168.4.1/`, or open its
   LAN address once it is on your Wi-Fi. In Lumina Studio you can use the plugin instead (`lumina-plugin/`).
2. **New session**: enter brand, material and colour. One session = one filament.
3. **White reference**: seat the probe on P1 of the white strip and calibrate. The white stays valid for
   8 h or until the LED temperature drifts; the page asks again when needed.
4. **Patches**: follow *Next step*. Each patch is read twice, with the probe seated again in between.
   If two readings disagree, the page asks for a third.
5. **Result**: the filament's colour, transparency, fit quality and any warnings.
6. **Use it**: download the Lumina material ZIP and import it on Lumina's material page, or send the profile to
   Spoolman or your printer (*Integrations*).

Try the WebUI without hardware: `node tools/webui_mock.mjs`, then `http://localhost:8765/`
(needs the measurement core, see `webui/core/README.md`).
