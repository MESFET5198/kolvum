# Kolvum gradient strip

The thickness ladder as one 230 × 30 × 3.0 mm strip that slides under the probe in the strip track
(supplied with the probe).
The track clicks into a notch at every patch, so each patch stops exactly under the probe.

![layout](layout.png)

## Two versions
| File | Layer height | Steps (P1…P9) | Use for |
|---|---|---|---|
| `box_gradient_strip_04.3mf` | 0.04 | 0, 0.04 … 1.0 mm | most filaments |
| `box_gradient_strip_08.3mf` | 0.08 | 0, 0.08 … 2.0 mm | very translucent filaments, where 1 mm is not yet opaque (white and black strips still differ at P9) |

Both are 3.0 mm thick in total, so P1 (bare substrate) is the same for every strip and one track fits both.
The back is engraved with `P1`…`P9`, the layer height and `W / B` (mark which one it is).

## Files
| File | Contents |
|---|---|
| **`box_gradient_strip_04.3mf`, `box_gradient_strip_08.3mf`** | **Print these.** One object, two aligned parts: slot 1 = filament being calibrated, slot 2 = substrate (white or black). Object layer height preset. |
| `box_gradient_strip.scad` | Parametric source: `part = "filament" / "substrate"`, `layer_h = 0.04 / 0.08`. |
| `stl/` | The parts as STL (only needed to rebuild the 3MFs). |
| `make_3mf.py` | Packs the STLs into the two 3MFs (uses `tools/bambu3mf.py`). |
| `manifest_004.json`, `manifest_008.json` / `make_manifest.py` | Patch IDs, layer counts, thicknesses, positions along the strip, plus `layout.png`. **Parameters must match the .scad.** |

Rebuild after changing the .scad:
```
for lh in 0.04 0.08; do for p in filament substrate; do
  openscad -D "part=\"$p\"" -D "layer_h=$lh" -o stl/${p}_${lh/0./}.stl box_gradient_strip.scad; done; done
python make_3mf.py && python make_manifest.py
```

## Printing
- **Face down** on a smooth plate. **First layer = the object layer height** (0.04 or 0.08); set it yourself, it can't be stored per object. The thinnest patches are just these first layers.
- **White and black strips on the same plate in one job** (copy the object, give each copy a substrate). T and E come from the white/black pair at the same step and assume the filament is equally thick on both.
- 230 mm long: place both strips along the long direction of the plate.
- About 25 g per strip, mostly substrate.

## Measuring
1. Use the black strip track that comes with the probe. Its floor is the backing under every patch.
2. Strip **face up**, chamfered end first, into the channel until the first click: P1 is under the probe.
3. Put the probe into the track. It only fits one way round.
4. **White reference = P1 of the white strip**, in the track.
5. Measure P1 → P9, pushing the strip one click per patch. Then measure **back from P9 → P1**: that is the second, independently seated reading of every patch.
6. Swap to the black strip and repeat.

