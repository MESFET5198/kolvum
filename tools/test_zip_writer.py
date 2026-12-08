"""The browser ZIP writer must produce archives every unzip implementation accepts."""
import json, shutil, subprocess, zipfile
from pathlib import Path
import pytest

ROOT=Path(__file__).resolve().parents[1]
ZIP_JS=ROOT/'webui/zip.js'
NODE=shutil.which('node')

pytestmark=pytest.mark.skipif(not NODE,reason='node is not installed')

FILES={
 'material.json':'{"schema_version":"1.1","kind":"lumina_stage_a_material","material_name":"测试 \u6d4b\u8bd5"}',
 'stage_A_parameters.json':'{"param_type":"stage_A","parameters":{"channels":[]}}',
 'lumina_material_export.json':'{"schema_version":"1.0","kind":"lumina_material_export"}',
}

def build(tmp_path):
    runner=tmp_path/'run.mjs'
    script=(f"import {{storeZip}} from '{ZIP_JS.as_uri()}';\n"
            "import {writeFileSync} from 'node:fs';\n"
            f"const files={json.dumps(FILES)};\n"
            "const b=storeZip(files);\n"
            "writeFileSync(process.argv[2], b);\n"
            "console.log(b.length);\n")
    runner.write_text(script)
    out=tmp_path/'out.zip'
    subprocess.run([NODE,str(runner),str(out)],check=True,capture_output=True,text=True)
    return out

def test_archive_is_valid_zip(tmp_path):
    out=build(tmp_path)
    with zipfile.ZipFile(out) as z:
        assert z.testzip() is None
        assert sorted(z.namelist())==sorted(FILES)
        for name in FILES:
            assert z.read(name).decode()==FILES[name]

def test_unzip_binary_accepts_archive(tmp_path):
    unzip=shutil.which('unzip')
    if not unzip: pytest.skip('unzip not installed')
    out=build(tmp_path)
    r=subprocess.run([unzip,'-t',str(out)],capture_output=True,text=True)
    assert r.returncode==0, r.stdout+r.stderr
    assert 'No errors detected' in (r.stdout+r.stderr)

def test_entry_offsets_are_consistent(tmp_path):
    out=build(tmp_path)
    raw=out.read_bytes()
    with zipfile.ZipFile(out) as z:
        for info in z.infolist():
            assert info.compress_type==zipfile.ZIP_STORED
            assert info.header_offset>0 or info.filename=='material.json'
            # local header signature at the recorded offset
            assert raw[info.header_offset:info.header_offset+4]==b'PK\x03\x04'
            assert info.flag_bits==0x800, "names must be flagged UTF-8"

def test_empty_archive(tmp_path):
    runner=tmp_path/'empty.mjs'
    runner.write_text("import {storeZip} from '"+ZIP_JS.as_uri()+"';import {writeFileSync} from 'node:fs';writeFileSync(process.argv[2],storeZip({}));")
    out=tmp_path/'empty.zip'
    subprocess.run([NODE,str(runner),str(out)],check=True,capture_output=True)
    with zipfile.ZipFile(out) as z:
        assert z.namelist()==[]
