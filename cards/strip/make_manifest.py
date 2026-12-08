"""Write the manifests + a viewing-side layout image for the Lumina-Box gradient strip.

Keep the parameters below identical to box_gradient_strip.scad.
    python make_manifest.py   -> manifest_004.json, manifest_008.json, layout.png
"""
import json
from PIL import Image, ImageDraw, ImageFont

STEPS = [0, 1, 2, 3, 4, 6, 8, 12, 25]
STRIP_T = 3.0
PATCH = BAND = 22
STRIP_W, LEAD = 30, 16
STRIP_L = 2 * LEAD + len(STEPS) * PATCH


def centre(i):
    return LEAD + PATCH / 2 + i * PATCH


def manifest(layer_h):
    patches = [{"id": f"P{i + 1}", "layers": n, "thickness_mm": round(n * layer_h, 4),
                "centre_mm": [round(centre(i), 2), 0.0]}       # along the strip from the P1 (chamfered) end
               for i, n in enumerate(STEPS)]
    return {
        "format": "lumina-box-gradient-strip",
        "version": 3,
        "variant": f"strip-{layer_h:.2f}",
        "substrate": "chosen when printing: print once on white and once on black",
        "layer_height_mm": layer_h,
        "base_mm": round(STRIP_T - STEPS[-1] * layer_h, 3),
        "card_mm": [STRIP_L, STRIP_W, STRIP_T],
        "patch_mm": PATCH,
        "pitch_mm": PATCH,
        "detent": "V notch on both edges at every patch centre",
        "white_reference": "P1 of the white-substrate strip, measured in the track",
        "measure_order": [p["id"] for p in patches],
        "patches": patches,
    }


for lh, name in ((0.04, "manifest_004.json"), (0.08, "manifest_008.json")):
    json.dump(manifest(lh), open(name, "w"), indent=2)

S = 5
font = ImageFont.truetype("/usr/share/fonts/opentype/noto/NotoSansCJK-Medium.ttc", 18, index=2)
img = Image.new("RGB", (STRIP_L * S + 40, STRIP_W * S + 110), "white")
d = ImageDraw.Draw(img)
ox, oy = 20, 55
d.text((20, 12), f"Gradient strip, viewing side, {STRIP_L}×{STRIP_W}×{STRIP_T} mm  (chamfered end = P1; "
                 f"0.04 version: 0–1.0 mm, 0.08 version: 0–2.0 mm)", font=font, fill="black")
X = lambda x: ox + x * S
Y = lambda y: oy + (y + STRIP_W / 2) * S
d.polygon([(X(5), Y(-15)), (X(STRIP_L), Y(-15)), (X(STRIP_L), Y(15)), (X(5), Y(15)), (X(0), Y(10)), (X(0), Y(-10))],
          outline="black", width=2)
for i, n in enumerate(STEPS):
    c = centre(i)
    t = n / STEPS[-1]
    col = tuple(int(b + (cc - b) * min(1, t * 2.5)) for b, cc in zip((245, 245, 245), (40, 160, 220)))
    d.rectangle([X(c - 11), Y(-11), X(c + 11), Y(11)], fill=col, outline=(150, 150, 150))
    d.ellipse([X(c - 11), Y(-11), X(c + 11), Y(11)], outline=(220, 40, 40), width=2)
    for s in (-1, 1):
        d.polygon([(X(c - 1), Y(s * 15)), (X(c + 1), Y(s * 15)), (X(c), Y(s * 14))], fill="black")
    d.text((X(c), Y(0)), f"P{i + 1}\n{n} L", font=font, fill="black", anchor="mm", align="center")
d.text((20, Y(15) + 12), "red circle = Φ22 port; black ticks = detent notches; probe face rests on the 4 mm margins only",
       font=font, fill="black")
img.save("layout.png")
print("wrote manifest_004.json, manifest_008.json, layout.png")
