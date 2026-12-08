"""Pack the strip STLs into Bambu Studio 3MFs (one object, two aligned parts, layer height preset).

Export the STLs first (see README), then:
    python make_3mf.py   -> box_gradient_strip_004.3mf, box_gradient_strip_008.3mf
Slots: 1 = filament being calibrated, 2 = substrate (pick white or black in the slicer).
"""
import os
import sys
import trimesh

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "tools"))
from bambu3mf import write_parts_3mf  # noqa: E402

here = os.path.dirname(os.path.abspath(__file__))
for v, lh in (("04", "0.04"), ("08", "0.08")):
    parts = [("Filament (calibrate)", f"filament_{v}", 1), ("Substrate (white or black)", f"substrate_{v}", 2)]
    meshes = {k: trimesh.load(os.path.join(here, "stl", f"{k}.stl")) for _, k, _ in parts}
    lo = [min(m.bounds[0][i] for m in meshes.values()) for i in (0, 1)]
    hi = [max(m.bounds[1][i] for m in meshes.values()) for i in (0, 1)]
    for m in meshes.values():
        m.apply_translation([-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, 0])
    out = os.path.join(here, f"box_gradient_strip_{v}.3mf")
    write_parts_3mf(out, [(name, meshes[k], slot) for name, k, slot in parts],
                    object_name=f"Lumina-Box gradient strip {lh}", object_settings={"layer_height": lh})
    print("wrote", os.path.basename(out))
