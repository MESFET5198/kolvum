# Measuring a filament

You need the probe with its dock and strip track, and two gradient strips of the filament: one printed on a
white base and one on a black base, **in the same print job** (files: `cards/strip/`). The strips come in 0.04 and
0.08 mm layers; print the one closest to the layer height you print with, without changing its layer height,
because the measurement assumes the strip's own patch thicknesses.

The screenshots below show the English interface with an example session.

## 1. Open the web page
Join the probe's hotspot `Kolvum-XXXX` and open `http://192.168.4.1/`, or open its address on your own Wi-Fi
(shown under *Device → Network*, for example `kolvum-XXXX.local`). No app is needed. In Lumina Studio you can use
the plugin instead (`lumina-plugin/`). The button at the top right switches between English and Chinese.

## 2. Connect the U1 and Spoolman (once)
Under *Device → Integrations*, enter the Snapmaker U1's address (or press *Find*), the Moonraker API key if your
printer uses one, and optionally your Spoolman URL. *Test U1* checks the connection.

![Device page, Integrations](images/webui-en-integrations.png)

## 3. Start a filament
Open *Measure*. Optionally pick the U1 channel the spool is loaded in: name, brand and material are filled in
from the printer, and if that channel was measured before, the page says when. Choose the layer height of your
strips and the kind of filament:
- **Coloured**: both strips, white base first, then black base.
- **White** or very light: only the black-base strip is needed.
- **Black**: only the white-base strip is needed.
- **Swatch only**: just the 3 mm solid swatch.

![Measure a new filament](images/webui-en-new.png)

## 4. White reference
When asked, put the probe on the white dock and press the key on the probe (or the button on the page). It takes
about 2 s. The white reference is renewed before a measurement when it is older than 8 h or the probe's
temperature has moved by more than 3 °C; readings taken so far are kept.

## 5. Measure the patches
Insert the strip until the first click and press the key for P1, then push the strip one click per patch. The
page always shows which patch comes next; you can also press Space on the page. Each patch is read once. If a
reading does not fit its neighbours (strip not clicked in, probe tilted), the page asks for that patch again.
Click any patch to see its readings, measure it again or drop a bad reading. The 3 mm solid swatch (S1) is
optional.

![Measuring the black-base strip](images/webui-en-measure.png)

## 6. Check the result
The result page shows the filament's colour, its per-layer transparency for each colour channel, and the fit
quality (*good*, *fair* or *check*). *Notes* explains anything worth a look, for example patches to measure again.

![Result page](images/webui-en-result.png)

## 7. Send it on
- **Download Lumina material (.zip)**: import it on Lumina's material page.
- **Save to U1**: writes the profile to that toolhead channel on the printer, where it can be read back later.
- **Sync to Spoolman**: shown when a Spoolman URL is set.
- **Raw data (.json)**: the full session, for your own tools. The formats are in `docs/export-formats.md`.

![Send to](images/webui-en-send.png)

All measurements stay on the probe and are listed under *Library*. *Device → Data* exports them all at once.

## Try the WebUI on a computer
`tools/webui_mock.mjs` runs the WebUI against a simulated probe. It needs the colour model files that come with
the probe firmware and are not in this repository, so download them from your own probe first (see
`webui/core/README.md`). Then run `node tools/webui_mock.mjs` and open `http://localhost:8765/`.
