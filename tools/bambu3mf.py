"""Minimal Bambu Studio 3MF writer: one object made of several parts, each part with its own
filament slot. Geometry only — the slicer keeps your current printer/process/filament presets.

    from bambu3mf import write_parts_3mf
    write_parts_3mf("card.3mf", [("Filament", mesh, 1), ("White", mesh2, 2)],
                    object_name="card", object_settings={"layer_height": "0.04"})
Meshes are trimesh.Trimesh objects in one shared coordinate system.
"""
import uuid
import zipfile

_NS = ('xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" '
       'xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" '
       'xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p"')


def _u():
    return str(uuid.uuid4())


def _mesh_xml(m):
    v = "\n".join(f'     <vertex x="{a:.4f}" y="{b:.4f}" z="{c:.4f}"/>' for a, b, c in m.vertices)
    t = "\n".join(f'     <triangle v1="{a}" v2="{b}" v3="{c}"/>' for a, b, c in m.faces)
    return f"   <mesh>\n    <vertices>\n{v}\n    </vertices>\n    <triangles>\n{t}\n    </triangles>\n   </mesh>"


def write_parts_3mf(path, parts, object_name="object", object_settings=None, plate_xy=(128, 128), project_settings=None):
    """parts: list of (name, trimesh mesh, filament slot 1-based)."""
    object_settings = object_settings or {}
    objs = "\n".join(f'  <object id="{i + 1}" p:UUID="{_u()}" type="model">\n{_mesh_xml(m)}\n  </object>'
                     for i, (_, m, _) in enumerate(parts))
    obj_model = (f'<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" {_NS}>\n'
                 f' <metadata name="BambuStudio:3mfVersion">1</metadata>\n <resources>\n{objs}\n </resources>\n <build/>\n</model>\n')
    oid = len(parts) + 1
    comps = "\n".join(f'    <component p:path="/3D/Objects/object_1.model" objectid="{i + 1}" p:UUID="{_u()}" '
                      f'transform="1 0 0 0 1 0 0 0 1 0 0 0"/>' for i in range(len(parts)))
    top = f'''<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" {_NS}>
 <metadata name="Application">BambuStudio-02.08.02.61</metadata>
 <metadata name="BambuStudio:3mfVersion">1</metadata>
 <metadata name="Title">{object_name}</metadata>
 <resources>
  <object id="{oid}" p:UUID="{_u()}" type="model">
   <components>
{comps}
   </components>
  </object>
 </resources>
 <build p:UUID="{_u()}">
  <item objectid="{oid}" p:UUID="{_u()}" transform="1 0 0 0 1 0 0 0 1 {plate_xy[0]} {plate_xy[1]} 0" printable="1"/>
 </build>
</model>
'''
    part_xml = "\n".join(f'''    <part id="{i + 1}" subtype="normal_part">
      <metadata key="name" value="{name}"/>
      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>
      <metadata key="extruder" value="{slot}"/>
      <mesh_stat face_count="{len(m.faces)}" edges_fixed="0" degenerate_facets="0" facets_removed="0" facets_reversed="0" backwards_edges="0"/>
    </part>''' for i, (name, m, slot) in enumerate(parts))
    settings = "\n".join(f'    <metadata key="{k}" value="{v}"/>' for k, v in object_settings.items())
    ms = f'''<?xml version="1.0" encoding="UTF-8"?>
<config>
  <object id="{oid}">
    <metadata key="name" value="{object_name}"/>
    <metadata key="extruder" value="{parts[0][2]}"/>
{settings}
{part_xml}
  </object>
</config>
'''
    ct = ('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n'
          ' <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n'
          ' <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>\n'
          ' <Default Extension="png" ContentType="image/png"/>\n</Types>')
    rels = ('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n'
            ' <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n</Relationships>')
    mrels = ('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n'
             ' <Relationship Target="/3D/Objects/object_1.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n</Relationships>')
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", ct)
        z.writestr("_rels/.rels", rels)
        z.writestr("3D/3dmodel.model", top)
        z.writestr("3D/_rels/3dmodel.model.rels", mrels)
        z.writestr("3D/Objects/object_1.model", obj_model)
        z.writestr("Metadata/model_settings.config", ms)
        if project_settings:
            import json
            z.writestr("Metadata/project_settings.config", json.dumps(dict(project_settings, **{"from": "project"}), indent=4, ensure_ascii=False))


def read_gcode_config(gcode_path):
    """The slicer's full settings from a G-code file's CONFIG_BLOCK ('; key = value' lines), values as serialised."""
    cfg, inside = {}, False
    with open(gcode_path, encoding="utf-8", errors="replace") as f:
        for line in f:
            if line.startswith("; CONFIG_BLOCK_START"):
                inside = True
            elif line.startswith("; CONFIG_BLOCK_END"):
                break
            elif inside and line.startswith("; ") and " = " in line:
                k, v = line[2:].rstrip("\n").split(" = ", 1)
                cfg[k.strip()] = v
    return cfg


def write_objects_3mf(path, objects, project_settings=None):
    """Several separate objects on one plate, each with its own per-object settings.
    objects: list of (name, trimesh mesh, (x, y) plate position, settings dict, filament slot).
    project_settings: optional full slicer config (e.g. read_gcode_config()) stored as the project's settings,
    so the slicer opens the file with that printer / filament / process."""
    res, comps_xml, items, cfg = [], [], [], []
    nid = 1
    for k, (name, m, xy, settings, slot) in enumerate(objects):
        mid, oid = nid, nid + 1
        nid += 2
        res.append(f'  <object id="{mid}" p:UUID="{_u()}" type="model">\n{_mesh_xml(m)}\n  </object>')
        comps_xml.append(f'  <object id="{oid}" p:UUID="{_u()}" type="model">\n   <components>\n'
                         f'    <component p:path="/3D/Objects/object_1.model" objectid="{mid}" p:UUID="{_u()}" '
                         f'transform="1 0 0 0 1 0 0 0 1 0 0 0"/>\n   </components>\n  </object>')
        items.append(f'  <item objectid="{oid}" p:UUID="{_u()}" transform="1 0 0 0 1 0 0 0 1 {xy[0]} {xy[1]} 0" printable="1"/>')
        st = "\n".join(f'    <metadata key="{a}" value="{b}"/>' for a, b in settings.items())
        cfg.append(f'''  <object id="{oid}">
    <metadata key="name" value="{name}"/>
    <metadata key="extruder" value="{slot}"/>
{st}
    <part id="{mid}" subtype="normal_part">
      <metadata key="name" value="{name}"/>
      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>
      <metadata key="extruder" value="{slot}"/>
    </part>
  </object>''')
    obj_model = (f'<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" {_NS}>\n'
                 f' <metadata name="BambuStudio:3mfVersion">1</metadata>\n <resources>\n' + "\n".join(res) +
                 '\n </resources>\n <build/>\n</model>\n')
    top = (f'<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" {_NS}>\n'
           f' <metadata name="Application">BambuStudio-02.08.02.61</metadata>\n <metadata name="BambuStudio:3mfVersion">1</metadata>\n'
           f' <resources>\n' + "\n".join(comps_xml) + f'\n </resources>\n <build p:UUID="{_u()}">\n' + "\n".join(items) +
           '\n </build>\n</model>\n')
    ms = '<?xml version="1.0" encoding="UTF-8"?>\n<config>\n' + "\n".join(cfg) + '\n</config>\n'
    ct = ('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n'
          ' <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n'
          ' <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>\n'
          ' <Default Extension="png" ContentType="image/png"/>\n</Types>')
    rels = ('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n'
            ' <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n</Relationships>')
    mrels = ('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n'
             ' <Relationship Target="/3D/Objects/object_1.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n</Relationships>')
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", ct)
        z.writestr("_rels/.rels", rels)
        z.writestr("3D/3dmodel.model", top)
        z.writestr("3D/_rels/3dmodel.model.rels", mrels)
        z.writestr("3D/Objects/object_1.model", obj_model)
        z.writestr("Metadata/model_settings.config", ms)
        if project_settings:
            import json
            z.writestr("Metadata/project_settings.config", json.dumps(dict(project_settings, **{"from": "project"}), indent=4, ensure_ascii=False))
