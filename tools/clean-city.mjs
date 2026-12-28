// Run on a fresh AGPC export before shipping. Keep image slot numbers
// stable, since model.js also uses them to identify bridge decks.
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import assert from "node:assert/strict";
const file=process.argv[2] || "public/geo/city.bin";
const data=gunzipSync(readFileSync(file));
assert.equal(data.toString("ascii",0,4),"AGPC");
let offset=12+data.readUInt32LE(8);
const c=JSON.parse(data.toString("utf8",12,offset));
assert(c.images[8] && c.images[14],"Expected a fresh survey with the Baptistery");
const columns=(n,size)=>Array.from({length:size},()=>{
  const col=new Int16Array(data.buffer,data.byteOffset+offset,n);
  offset+=2*n;
  return col;
});
const faces=columns(c.faces,9), uv=columns(c.mapped,6);
const images=c.images.map((length,i)=>{
  const raw=data.subarray(offset,offset+=length);
  return i>=8 && i<=14 ? Buffer.alloc(0) : raw;
});
assert.equal(offset,data.length);
const groups=[], output=faces.map(()=>[]), mapping=uv.map(()=>[]);
const marble=c.materials.push(["travertine","#fffaf0"])-1;
const stone=c.materials.push(["stone","#fff4e7"])-1;
let row=0, mapped=0, removed=0, flat=0, dressed=0;
for(const [material,i,j,nq,nt] of c.groups) {
  const name=c.materials[material][0], buckets=new Map();
  const origin=[(i+0.5)*c.cell,c.height,(j+0.5)*c.cell];
  const anchor=[0,0,0];
  for(let f=0;f<nq+nt;f++,row++) {
    const v=faces.map(col=>col[row]);
    const photo=name.startsWith("@") ? mapped++ : -1;
    const quad=f<nq;
    const [x,y,z]=anchor.map((value,k)=>{
      v[k]=anchor[k]=(value+v[k])<<16>>16;
      return origin[k]+(v[k]+(v[k+3]+v[k+6])/(quad?2:3))*c.step;
    });
    // The closed shell in arringo.js replaces the entire furnished
    // building, including the floor, interior columns and old open doors.
    if (/^@([89]|1[0-4])$/.test(name) ||
        (name==="plain" && x>-241.8 && x< -228.5 && z>2.2 && z<15.4 && y>157)) {
      removed++;
      continue;
    }
    const [a,b,d,e,g,h]=v.slice(3);
    if (b*h===d*g && d*e===a*h && a*g===b*e) {
      flat++;
      continue;
    }
    let id=material;
    if (name==="plain") {
      // Preserve the bronze cross, roof and door fittings.
      if (x> -256 && x< -240 && z>22 && z<55 && y>155 && y<191.2 &&
          x< -249+0.095*(z-22)) id=marble;
      if (x> -600.2 && x< -594 && z> -420 && z< -401 && y<160) id=stone;
    }
    if (id!==material) dressed++;
    if (!buckets.has(id)) buckets.set(id,{rows:[],quads:0});
    const bucket=buckets.get(id);
    bucket.rows.push(v);
    if(quad) bucket.quads++;
    if(photo>=0) mapping.forEach((col,k)=>col.push(uv[k][photo]));
  }
  for(const [id,{rows,quads}] of buckets) {
    groups.push([id,i,j,quads,rows.length-quads]);
    const previous=[0,0,0];
    for(const v of rows) output.forEach((col,k)=>{
      col.push(k<3 ? v[k]-previous[k] : v[k]);
      if(k<3) previous[k]=v[k];
    });
  }
}
assert(row===c.faces && mapped===c.mapped && removed>5000);
Object.assign(c,{groups,faces:output[0].length,mapped:mapping[0].length,images:images.map(b=>b.length)});
let header=Buffer.from(JSON.stringify(c));
if(header.length%2) header=Buffer.concat([header,Buffer.from(" ")]);
const prefix=data.subarray(0,12);
prefix.writeUInt32LE(header.length,8);
const blocks=[...output,...mapping].map(col=>Buffer.from(Int16Array.from(col).buffer));
writeFileSync(file,gzipSync(Buffer.concat([prefix,header,...blocks,...images]),{level:9}));
console.log({removed,flat,dressed,faces:c.faces});
