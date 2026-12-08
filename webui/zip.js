/* Minimal STORE-only ZIP writer for the Lumina material export.
 * No external library: local headers + central directory + EOCD, CRC-32 per entry.
 * The builder parses its own output before returning, so a malformed archive is
 * reported instead of silently downloaded. */

export function crc32(bytes){
  let c=-1;
  for(const b of bytes){
    c^=b;
    for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xEDB88320:0);
  }
  return (c^-1)>>>0;
}

const u16=n=>[n&255,(n>>>8)&255];
const u32=n=>[n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255];

/* Layout references (APPNOTE 6.3):
 * local   header 30 fixed bytes + name
 * central header 46 fixed bytes + name (+ extra + comment, both empty here)
 * EOCD           22 bytes */
/* MS-DOS time/date of a JS Date (local time, 2 s resolution). */
export function dosDateTime(d=new Date()){
  const y=Math.max(1980,d.getFullYear());
  return {time:(d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1),date:((y-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate()};
}
/* Flag bit 11: names are UTF-8. Without it Python's zipfile (Lumina's importer)
 * decodes names as CP437 and a Chinese brand or material name is mangled. */
export const ZIP_FLAG_UTF8=0x0800;

export function storeZip(files,date=new Date()){
  const enc=new TextEncoder(),local=[],central=[],dt=dosDateTime(date);
  let off=0;
  for(const [name,text] of Object.entries(files)){
    const n=enc.encode(name),d=enc.encode(text),crc=crc32(d);
    const localHead=[0x50,0x4b,3,4,
      20,0,        // [4]  version needed to extract (2.0)
      ...u16(ZIP_FLAG_UTF8), // [6]  general purpose flags
      0,0,         // [8]  compression method: 0 = STORE
      ...u16(dt.time),       // [10] last mod time
      ...u16(dt.date),       // [12] last mod date
      ...u32(crc),           // [14] CRC-32
      ...u32(d.length),      // [18] compressed size
      ...u32(d.length),      // [22] uncompressed size
      ...u16(n.length),      // [26] file name length
      0,0,                   // [28] extra field length
      ...n];
    local.push(...localHead,...d);
    central.push(0x50,0x4b,1,2,
      20,0,        // [4]  version made by (2.0)
      20,0,        // [6]  version needed (2.0)
      ...u16(ZIP_FLAG_UTF8), // [8]  flags
      0,0,         // [10] method: STORE
      ...u16(dt.time),       // [12] last mod time
      ...u16(dt.date),       // [14] last mod date
      ...u32(crc),           // [16] CRC-32
      ...u32(d.length),      // [20] compressed size
      ...u32(d.length),      // [24] uncompressed size
      ...u16(n.length),      // [28] file name length
      0,0,                   // [30] extra field length
      0,0,                   // [32] file comment length
      0,0,                   // [34] disk number start
      0,0,                   // [36] internal file attributes
      ...u32(0),             // [38] external file attributes
      ...u32(off),           // [42] relative offset of the local header
      ...n);                 // [46] file name
    off+=localHead.length+d.length;
  }
  const count=Object.keys(files).length;
  const expected=count*46+Object.keys(files).reduce((a,k)=>a+enc.encode(k).length,0);
  if(central.length!==expected)throw new Error('central directory size mismatch: '+central.length+' vs '+expected);
  const eocd=[0x50,0x4b,5,6,
    0,0,                              // [4]  number of this disk
    0,0,                              // [6]  disk with central directory
    ...u16(count),...u16(count),      // [8]  entries on disk / total
    ...u32(central.length),           // [12] central directory size
    ...u32(local.length),             // [16] central directory offset
    0,0];                             // [20] comment length
  const bytes=new Uint8Array([...local,...central,...eocd]);
  verifyZip(bytes,files);
  return bytes;
}

/** Parse the archive we just produced and check offsets, sizes and CRCs. */
export function verifyZip(bytes,files){
  const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u16at=o=>dv.getUint16(o,true), u32at=o=>dv.getUint32(o,true);
  if(bytes.length<22)throw new Error('zip too short');
  const eocd=bytes.length-22;
  if(u32at(eocd)!==0x06054b50)throw new Error('EOCD signature missing');
  const count=u16at(eocd+8),cdSize=u32at(eocd+12),cdOff=u32at(eocd+16);
  if(count!==Object.keys(files).length)throw new Error('entry count mismatch');
  if(cdOff+cdSize!==eocd)throw new Error('central directory does not end at EOCD');
  let p=cdOff;
  for(const [name,text] of Object.entries(files)){
    if(u32at(p)!==0x02014b50)throw new Error('central header signature missing for '+name);
    const flags=u16at(p+8),method=u16at(p+10),crc=u32at(p+16),usize=u32at(p+24),
          nl=u16at(p+28),el=u16at(p+30),cl=u16at(p+32),off=u32at(p+42);
    const nameOut=new TextDecoder().decode(bytes.subarray(p+46,p+46+nl));
    if(flags!==ZIP_FLAG_UTF8)throw new Error('unexpected flags for '+name);
    if(method!==0)throw new Error('expected STORE for '+name);
    if(nameOut!==name)throw new Error('name mismatch: '+nameOut);
    if(usize!==new TextEncoder().encode(text).length)throw new Error('size mismatch for '+name);
    if(u32at(off)!==0x04034b50)throw new Error('local header signature missing for '+name);
    if(u32at(off+14)!==crc)throw new Error('crc mismatch between headers for '+name);
    if(u32at(off+18)!==usize)throw new Error('local compressed size mismatch for '+name);
    const dataOff=off+30+u16at(off+26)+u16at(off+28);
    if(crc32(bytes.subarray(dataOff,dataOff+usize))!==crc)throw new Error('CRC does not match payload for '+name);
    p+=46+nl+el+cl;
  }
  return true;
}
