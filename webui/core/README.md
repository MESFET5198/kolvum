# webui/core

The probe serves its colour model to the WebUI as `/fit.js`, `/reconstruction.js` and `/reconstruction.json`.
These files come with the probe firmware and are not part of this repository.

To run the WebUI mock (`tools/webui_mock.mjs`), download the three files from your probe
(`http://<probe address>/fit.js` and so on) and put them in this folder, or point `KOLVUM_CORE_DIR` at a folder
that has them.

Results leave the probe in the open formats in `docs/export-formats.md`; reading or forwarding them needs none
of these files.
