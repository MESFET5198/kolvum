// Kolvum gradient STRIP: the thickness ladder in one row, for the probe's sliding track.
// A detent clicks at every patch.
// One model, two parts: the filament being calibrated + a substrate. Print it twice per filament,
// once on white and once on black, on the same plate in one job.
// Printed FACE DOWN: z = 0 is the viewing face (flat, on the bed). In the track the face points UP
// at the probe. Each patch is n layers of the test filament against the face, substrate behind it.
//
// Two versions, same 3.0 mm total thickness (so P1 is the same white for every strip and one
// track fits both):
//   layer_h = 0.04 -> steps up to 1.0 mm (most filaments)
//   layer_h = 0.08 -> steps up to 2.0 mm (very translucent filaments)
//
//   part = "filament" | "substrate" | "preview"
part = "preview";
layer_h = 0.04;
$fn = 48;

/* ---------- ladder ---------- */
steps    = [0, 1, 2, 3, 4, 6, 8, 12, 25];   // layers of test filament per patch (P1..P9)
strip_t  = 3.0;                             // total thickness, both versions

/* ---------- geometry (view coordinates: x from the P1 end, y across, face up) ---------- */
patch    = 22;     // patch = pitch: patches touch; the Φ22 port sees one patch, lit spot Φ10–14
band     = 22;     // patch width across the strip
strip_w  = 30;     // 4 mm substrate margins: the probe face rests on them, never on a patch
lead     = 16;     // before P1 and after P9 (the probe face is 60 long)
nose     = 5;      // P1 end corners chamfered: marks the start, eases insertion
notch_d  = 1.0;    // V notch depth on both edges at every patch centre (detent)
notch_w  = 2.0;    // V opening at the edge (90°)
label_d  = 0.4;    // engraving depth on the back

strip_l  = 2 * lead + len(steps) * patch;
function pc(i) = lead + patch / 2 + i * patch;     // patch centre x

// view -> model: the face is on the bed, so mirror Y (x stays along the strip)
module v2m() { mirror([0, 1, 0]) children(); }

module outline2d() {
    difference() {
        polygon([[nose, -strip_w / 2], [strip_l, -strip_w / 2], [strip_l, strip_w / 2], [nose, strip_w / 2],
                 [0, strip_w / 2 - nose], [0, -strip_w / 2 + nose]]);
        for (i = [0 : len(steps) - 1], s = [-1, 1])
            translate([pc(i), s * strip_w / 2])
                polygon([[-notch_w / 2, 0], [notch_w / 2, 0], [0, -s * notch_d]]);
    }
}

module filament_part() {
    v2m() for (i = [0 : len(steps) - 1]) if (steps[i] > 0)
        translate([pc(i) - patch / 2, -band / 2, 0]) cube([patch, band, steps[i] * layer_h]);
}

module labels() {   // on the back (top of the print), readable from the back
    lh_txt = layer_h == 0.04 ? "0.04" : "0.08";
    for (i = [0 : len(steps) - 1])
        translate([pc(i), 0, strip_t - label_d]) linear_extrude(label_d + 0.01)
            text(str("P", i + 1), size = 5, halign = "center", valign = "center");
    translate([lead / 2 + 1, 0, strip_t - label_d]) linear_extrude(label_d + 0.01)
        rotate(90) text(lh_txt, size = 3.6, halign = "center", valign = "center");
    translate([strip_l - lead / 2, 0, strip_t - label_d]) linear_extrude(label_d + 0.01)
        rotate(90) text("W / B", size = 3.6, halign = "center", valign = "center");
}

module substrate_part() {
    difference() {
        v2m() linear_extrude(strip_t) outline2d();
        filament_part();
        labels();
    }
}

if (part == "filament") filament_part();
if (part == "substrate") substrate_part();
if (part == "preview") { color("deepskyblue") filament_part(); color("white") substrate_part(); }

echo(str("strip ", strip_l, " x ", strip_w, " x ", strip_t, " mm, layer ", layer_h));
