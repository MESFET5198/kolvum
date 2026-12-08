"""Import a Kolvum ZIP with Lumina's own importer (no app, no GUI).
Usage: python tools/lumina_import_check.py <Lumina-Layers checkout> <zip>
Stubs only the native 3MF/metadata modules that material import never calls."""
import sys, types, tempfile, json
from unittest import mock
root, zp = sys.argv[1], sys.argv[2]
sys.path.insert(0, root)
class _Stub(types.ModuleType):
    def __getattr__(self, name): return mock.MagicMock(name=name)
class _FatCat(types.ModuleType):
    def __getattr__(self, name): return lambda *a, **k: '[]'
sys.modules['fatcat_metadata'] = _FatCat('fatcat_metadata')
for m in ('fatcat_metadata_neroued','utils.bambu_3mf_writer','utils.bambu_3mf_cover'):
    sys.modules[m] = _Stub(m)
from core.single_stage import material_package, material_library
from core.material_lut_synthesis import load_material_params
man = material_package.validate_material_bundle_archive(archive_path=zp)
print('bundle ok:', man['packages'][0]['local_directory'], man['packages'][0]['revision_id'])
d = tempfile.mkdtemp()
r = material_library.import_saved_stage_a_material_archives(archive_path=zp, materials_dir=d)
print('imported:', r)
