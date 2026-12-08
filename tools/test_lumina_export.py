"""The browser export must be a Lumina material bundle that Lumina itself accepts."""
import hashlib, io, json, os, shutil, subprocess, zipfile
from pathlib import Path
import pytest

ROOT=Path(__file__).resolve().parents[1]
JS=ROOT/'webui/lumina_export.js'
NODE=shutil.which('node')
needs_node=pytest.mark.skipif(not NODE,reason='node is not installed')
LUMINA=os.environ.get('LUMINA_LAYERS_DIR')   # optional checkout of Lumina-Layers-30L

def build(brand,name):
    src=("import {luminaBundleZip} from '"+JS.as_uri()+"';"
         "const material={schema_version:'1.1',kind:'lumina_stage_a_material',material_name:"+json.dumps(name)+",brand:"+json.dumps(brand)+","
         "stage_a_params_file:'stage_A_parameters.json',material_summary:{estimated_rgb:[230,80,120]}};"
         "const stage={param_type:'stage_A',parameters:{channels:[{channel_index:0,color_name:'x',E:[1,0.13,0.2],k:[1.8,19.7,13.3]}],"
         "substrates:[{substrate_idx:0,substrate_id:'white',display_name:'White',C0:[0.98,0.98,0.98]}]}};"
         "const r=luminaBundleZip({brand:"+json.dumps(brand)+",name:"+json.dumps(name)+",material,stage});"
         "process.stdout.write(Buffer.from(r.bytes).toString('base64'));")
    import base64
    return base64.b64decode(subprocess.check_output([NODE,'--input-type=module','-e',src]))

@needs_node
def test_bundle_layout_and_hashes_follow_lumina():
    data=build('三绿','PLA 品红')
    z=zipfile.ZipFile(io.BytesIO(data))
    names=z.namelist()
    assert names==['lumina_material_export.json','materials/三绿/PLA 品红/material.json',
                   'materials/三绿/PLA 品红/stage_A_parameters.json','lumina_material_bundle.json']
    export=json.loads(z.read('lumina_material_export.json'))
    assert export['kind']=='lumina_material_export' and export['directory_names']==['三绿/PLA 品红']
    bundle=json.loads(z.read('lumina_material_bundle.json'))
    assert bundle['schema_version']=='2.0' and bundle['kind']=='lumina_material_bundle'
    pkg=bundle['packages'][0]
    for f in pkg['files']:
        body=z.read(f['path'])
        assert f['sha256']==hashlib.sha256(body).hexdigest() and f['bytes']==len(body)
    # same content-hash and id rules as core/single_stage/material_package.py
    by_role={f['role']:f for f in pkg['files']}
    lines=[f"material.json:{by_role['material_archive']['sha256']}",f"stage_A_parameters.json:{by_role['stage_a_parameters']['sha256']}"]
    assert pkg['content_hash']=='sha256:'+hashlib.sha256('\n'.join(lines).encode()).hexdigest()
    assert pkg['revision_id']=='rev_'+pkg['content_hash'][7:33]
    assert pkg['material_id']=='mat_'+hashlib.sha256('三绿/PLA 品红\nPLA 品红'.encode()).hexdigest()[:26]

@needs_node
def test_unsafe_names_are_sanitised():
    z=zipfile.ZipFile(io.BytesIO(build('../a/b','..')))
    assert json.loads(z.read('lumina_material_export.json'))['directory_names']==['.. a b/material']

@needs_node
@pytest.mark.skipif(not LUMINA,reason='set LUMINA_LAYERS_DIR to a Lumina-Layers checkout')
def test_lumina_imports_the_bundle(tmp_path):
    zp=tmp_path/'box.zip'; zp.write_bytes(build('三绿','PLA 品红'))
    out=subprocess.run(['python3',str(ROOT/'tools/lumina_import_check.py'),LUMINA,str(zp)],capture_output=True,text=True)
    assert out.returncode==0, out.stderr[-2000:]
    assert "'directory_name': '三绿/PLA 品红'" in out.stdout

def build_multi(items):
    """items: [(brand, name)] -> one bundle with every material."""
    src=("import {luminaBundleZipMulti} from '"+JS.as_uri()+"';"
         "const mk=(b,n)=>({brand:b,name:n,material:{schema_version:'1.1',kind:'lumina_stage_a_material',material_name:n,brand:b,"
         "stage_a_params_file:'stage_A_parameters.json',material_summary:{estimated_rgb:[230,80,120]}},"
         "stage:{param_type:'stage_A',parameters:{channels:[{channel_index:0,color_name:n,E:[1,0.13,0.2],k:[1.8,19.7,13.3]}],"
         "substrates:[{substrate_idx:0,substrate_id:'white',display_name:'White',C0:[0.98,0.98,0.98]}]}}});"
         "const r=luminaBundleZipMulti("+json.dumps(items)+".map(([b,n])=>mk(b,n)));"
         "process.stdout.write(Buffer.from(r.bytes).toString('base64'));")
    import base64
    return base64.b64decode(subprocess.check_output([NODE,'--input-type=module','-e',src]))

@needs_node
def test_multi_bundle_lists_every_material_and_keeps_names_apart():
    z=zipfile.ZipFile(io.BytesIO(build_multi([['魔创','PETG 黄色'],['三绿','PLA 品红'],['魔创','PETG 黄色']])))
    dirs=['魔创/PETG 黄色','三绿/PLA 品红','魔创/PETG 黄色 (2)']
    export=json.loads(z.read('lumina_material_export.json'))
    assert export['directory_names']==dirs and export['material_count']==3
    bundle=json.loads(z.read('lumina_material_bundle.json'))
    assert [p['local_directory'] for p in bundle['packages']]==dirs and bundle['material_count']==3
    assert len({p['material_id'] for p in bundle['packages']})==3
    for pkg in bundle['packages']:
        for f in pkg['files']:
            assert f['sha256']==hashlib.sha256(z.read(f['path'])).hexdigest()

@needs_node
def test_single_bundle_equals_multi_of_one():
    a=zipfile.ZipFile(io.BytesIO(build('三绿','PLA 品红'))); b=zipfile.ZipFile(io.BytesIO(build_multi([['三绿','PLA 品红']])))
    assert a.namelist()==b.namelist()
    ea,eb=(json.loads(z.read('lumina_material_export.json')) for z in (a,b))
    assert ea|{'exported_at':0}==eb|{'exported_at':0}

@needs_node
@pytest.mark.skipif(not LUMINA,reason='set LUMINA_LAYERS_DIR to a Lumina-Layers checkout')
def test_lumina_imports_a_multi_bundle(tmp_path):
    zp=tmp_path/'box.zip'; zp.write_bytes(build_multi([['魔创','PETG 黄色'],['三绿','PLA 品红']]))
    out=subprocess.run(['python3',str(ROOT/'tools/lumina_import_check.py'),LUMINA,str(zp)],capture_output=True,text=True)
    assert out.returncode==0, out.stderr[-2000:]
    assert "'directory_name': '魔创/PETG 黄色'" in out.stdout and "'directory_name': '三绿/PLA 品红'" in out.stdout
