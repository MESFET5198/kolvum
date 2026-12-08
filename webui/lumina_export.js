/* Lumina material bundle (schema 2.0), byte-for-byte the layout Lumina's own
 * "export material" produces (core/single_stage/material_library.py):
 *   lumina_material_export.json             {kind:"lumina_material_export", directory_names:[...]}
 *   materials/<brand>/<name>/material.json
 *   materials/<brand>/<name>/stage_A_parameters.json
 *   lumina_material_bundle.json             per-file sha256, content_hash, material_id, revision_id
 * The importer verifies every sha256 and the content hash, so they are computed
 * here over the exact UTF-8 bytes that go into the ZIP. crypto.subtle is not
 * available on plain http (the device AP), hence the small SHA-256 below. */
import {storeZip} from './zip.js';

const K=new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
/** SHA-256 of a Uint8Array or string (UTF-8), as lowercase hex. */
export function sha256hex(input){
  const data=typeof input==='string'?new TextEncoder().encode(input):input;
  const bitLen=data.length*8, padded=new Uint8Array(((data.length+9+63)>>6)<<6);
  padded.set(data);padded[data.length]=0x80;
  const dv=new DataView(padded.buffer);
  dv.setUint32(padded.length-8,Math.floor(bitLen/2**32));dv.setUint32(padded.length-4,bitLen>>>0);
  const H=new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
  const W=new Uint32Array(64), r=(x,n)=>(x>>>n)|(x<<(32-n));
  for(let o=0;o<padded.length;o+=64){
    for(let i=0;i<16;i++)W[i]=dv.getUint32(o+i*4);
    for(let i=16;i<64;i++){const a=W[i-15],b=W[i-2];W[i]=(W[i-16]+(r(a,7)^r(a,18)^(a>>>3))+W[i-7]+(r(b,17)^r(b,19)^(b>>>10)))>>>0;}
    let [a,b,c,d,e,f,g,h]=H;
    for(let i=0;i<64;i++){
      const t1=(h+(r(e,6)^r(e,11)^r(e,25))+((e&f)^(~e&g))+K[i]+W[i])>>>0;
      const t2=((r(a,2)^r(a,13)^r(a,22))+((a&b)^(a&c)^(b&c)))>>>0;
      h=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;
    }
    H[0]+=a;H[1]+=b;H[2]+=c;H[3]+=d;H[4]+=e;H[5]+=f;H[6]+=g;H[7]+=h;
  }
  return [...H].map(x=>x.toString(16).padStart(8,'0')).join('');
}

/** One path segment: no separators, no control characters, not "." / "..". */
export function safeSegment(s,fallback){
  const v=String(s??'').replace(/[\\/\u0000-\u001f:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim();
  return !v||v==='.'||v==='..'?fallback:v;
}

function packageFor({brand,name,material,stage},taken){
  let seg=safeSegment(name,'material'),dir=safeSegment(brand,'Kolvum')+'/'+seg;
  /* two materials with the same brand/name in one bundle: Lumina needs distinct directories */
  for(let n=2;taken.has(dir);n++)dir=safeSegment(brand,'Kolvum')+'/'+seg+' ('+n+')';
  taken.add(dir);
  const base='materials/'+dir+'/';
  const stageFile=material.stage_a_params_file||'stage_A_parameters.json';
  const enc=new TextEncoder();
  const materialText=JSON.stringify(material,null,2), stageText=JSON.stringify(stage,null,2);
  const rec=(path,role,text)=>({path,role,sha256:sha256hex(text),bytes:enc.encode(text).length,required:true});
  const files=[rec(base+'material.json','material_archive',materialText),rec(base+stageFile,'stage_a_parameters',stageText)];
  /* content hash: "material.json:<sha>\n<stage file name>:<sha>", roles sorted by name */
  const lines=[...files].sort((a,b)=>a.role<b.role?-1:a.role>b.role?1:0)
    .map(f=>(f.role==='material_archive'?'material.json':f.path.split('/').pop())+':'+f.sha256);
  const contentHash='sha256:'+sha256hex(lines.join('\n'));
  const display={brand:material.brand||'',material_name:material.material_name||name};
  const est=material.material_summary&&material.material_summary.estimated_rgb;
  if(Array.isArray(est)&&est.length===3&&est.every(v=>Number.isInteger(v)&&v>=0&&v<=255))display.estimated_rgb=est;
  const pkg={
    material_id:'mat_'+sha256hex(dir+'\n'+display.material_name).slice(0,26),
    revision_id:'rev_'+contentHash.slice(7,33),
    content_hash:contentHash,channel:'manual',visibility:'private',local_directory:dir,display,files,
    compatibility:{min_app_version:'0.0.0',material_schema_version:String(material.schema_version||'1')},
  };
  return {dir,pkg,entries:[[base+'material.json',materialText],[base+stageFile,stageText]]};
}

/** Bundle with one or more materials (Lumina imports every package of a bundle). items: [{brand,name,material,stage}]. */
export function luminaBundleFilesMulti(items,exportedAt=new Date().toISOString()){
  const taken=new Set(),ps=items.map(it=>packageFor(it,taken)),dirs=ps.map(p=>p.dir);
  const exportManifest={schema_version:'1.0',kind:'lumina_material_export',exported_at:exportedAt,directory_names:dirs,material_count:ps.length};
  const bundle={schema_version:'2.0',kind:'lumina_material_bundle',exported_at:exportedAt,material_count:ps.length,packages:ps.map(p=>p.pkg)};
  const files={'lumina_material_export.json':JSON.stringify(exportManifest,null,2)};
  for(const p of ps)for(const [k,v] of p.entries)files[k]=v;
  files['lumina_material_bundle.json']=JSON.stringify(bundle,null,2);
  return {dirs,files};
}

/** Build the bundle file map for one material. material and stage are plain objects. */
export function luminaBundleFiles({brand,name,material,stage,exportedAt=new Date().toISOString()}){
  const b=luminaBundleFilesMulti([{brand,name,material,stage}],exportedAt);
  return {dir:b.dirs[0],files:b.files};
}

export function luminaBundleZip(args){const b=luminaBundleFiles(args);return {dir:b.dir,bytes:storeZip(b.files,args.date)};}
export function luminaBundleZipMulti(items,date){const b=luminaBundleFilesMulti(items);return {dirs:b.dirs,bytes:storeZip(b.files,date)};}

/** Minimal Bambu Studio 3MF for the 3 mm solid swatch (76 x 30 x 3.0 mm, nose + P1/P2 notches, 1 object, 1 material). */
export function swatch3mfBytes(date){
  const xs=[0,5,26,27,28,48,49,50,76], hy=[10,15,15,14,15,15,14,15,15];
  const n=xs.length, verts=[], tris=[];
  const perim=[...xs.map((x,i)=>[x-38,-hy[i]]),...xs.map((x,i)=>[x-38,hy[i]]).reverse()];
  const m=perim.length;
  for(const z of [0,3])for(const [x,y] of perim)verts.push(`     <vertex x="${x.toFixed(4)}" y="${y.toFixed(4)}" z="${z.toFixed(4)}"/>`);
  for(let i=0;i<n-1;i++){
    const bl=i, br=i+1, tr=m-1-(i+1), tl=m-1-i;
    tris.push(`     <triangle v1="${bl}" v2="${tr}" v3="${br}"/>`,`     <triangle v1="${bl}" v2="${tl}" v3="${tr}"/>`);
    tris.push(`     <triangle v1="${m+bl}" v2="${m+br}" v3="${m+tr}"/>`,`     <triangle v1="${m+bl}" v2="${m+tr}" v3="${m+tl}"/>`);
  }
  for(let i=0;i<m;i++){const j=(i+1)%m;tris.push(`     <triangle v1="${i}" v2="${j}" v3="${m+j}"/>`,`     <triangle v1="${i}" v2="${m+j}" v3="${m+i}"/>`);}
  const NS='xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p"';
  const U=i=>`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`, title='Kolvum solid swatch 3.0';
  return storeZip({
    '[Content_Types].xml':'<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>\n <Default Extension="png" ContentType="image/png"/>\n</Types>',
    '_rels/.rels':'<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n</Relationships>',
    '3D/_rels/3dmodel.model.rels':'<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n <Relationship Target="/3D/Objects/object_1.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n</Relationships>',
    '3D/Objects/object_1.model':`<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" ${NS}>\n <metadata name="BambuStudio:3mfVersion">1</metadata>\n <resources>\n  <object id="1" p:UUID="${U(1)}" type="model">\n   <mesh>\n    <vertices>\n${verts.join('\n')}\n    </vertices>\n    <triangles>\n${tris.join('\n')}\n    </triangles>\n   </mesh>\n  </object>\n </resources>\n <build/>\n</model>\n`,
    '3D/3dmodel.model':`<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" ${NS}>\n <metadata name="Application">BambuStudio-02.08.02.61</metadata>\n <metadata name="BambuStudio:3mfVersion">1</metadata>\n <metadata name="Title">${title}</metadata>\n <resources>\n  <object id="2" p:UUID="${U(2)}" type="model">\n   <components>\n    <component p:path="/3D/Objects/object_1.model" objectid="1" p:UUID="${U(3)}" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>\n   </components>\n  </object>\n </resources>\n <build p:UUID="${U(4)}">\n  <item objectid="2" p:UUID="${U(5)}" transform="1 0 0 0 1 0 0 0 1 128 128 0" printable="1"/>\n </build>\n</model>\n`,
    'Metadata/model_settings.config':`<?xml version="1.0" encoding="UTF-8"?>\n<config>\n  <object id="2">\n    <metadata key="name" value="${title}"/>\n    <metadata key="extruder" value="1"/>\n    <metadata key="layer_height" value="0.08"/>\n    <metadata key="initial_layer_print_height" value="0.08"/>\n    <part id="1" subtype="normal_part">\n      <metadata key="name" value="Solid swatch (3.0 mm)"/>\n      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>\n      <metadata key="extruder" value="1"/>\n      <mesh_stat face_count="${tris.length}" edges_fixed="0" degenerate_facets="0" facets_removed="0" facets_reversed="0" backwards_edges="0"/>\n    </part>\n  </object>\n</config>\n`
  },date);
}
