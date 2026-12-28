import {NodeIO} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';import {dedup,prune,quantize,weld,textureCompress,meshopt,join,flatten,simplify} from '@gltf-transform/functions';
import {MeshoptEncoder,MeshoptDecoder,MeshoptSimplifier} from 'meshoptimizer';import sharp from 'sharp';import fs from 'fs';
await MeshoptEncoder.ready;await MeshoptSimplifier.ready;const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder});

const HAIR=/afro|bob|braid|long|ponytail|short0/;
const run=async(i,o,sz,q,person)=>{const d=await io.read(i);
 for(const m of d.getRoot().listMaterials()){if(person||!/clock|suitcase|crate|chest/i.test(m.getName()))m.setNormalTexture(null);m.setOcclusionTexture(null);m.setMetallicRoughnessTexture(null);m.setEmissiveTexture(null);
  // People are only ever seen as dark shapes: keep hair cut-outs, replace every other texture by its mean colour.
  const t=m.getBaseColorTexture();if(person&&t&&!HAIR.test(m.getName())){const s=await sharp(t.getImage()).flatten({background:'#444'}).stats();const c=s.channels.slice(0,3).map(c=>Math.pow(c.mean/255,2.2));m.setBaseColorTexture(null);m.setBaseColorFactor([...c,1])}}
 for(const m of d.getRoot().listMeshes())for(const p of m.listPrimitives()){const mt=p.getMaterial();for(const s of ['TANGENT','COLOR_1','TEXCOORD_2','TEXCOORD_3',...((person&&!mt.getBaseColorTexture())||mt.getName()==='gilt'?['TEXCOORD_0','TEXCOORD_1']:[])])if(p.getAttribute(s))p.setAttribute(s,null)}
 const T=[prune({keepAttributes:true}),dedup(),weld()];if(person)T.push(simplify({simplifier:MeshoptSimplifier,ratio:.45,error:.0012}));
 await d.transform(...T,textureCompress({encoder:sharp,targetFormat:'webp',resize:[sz,sz],quality:q}),meshopt({encoder:MeshoptEncoder,level:'high',quantizeColor:8,quantizeTexcoord:12,quantizePosition:14,quantizeNormal:8}));await io.write(o,d);console.log(o,(fs.statSync(o).size/1e6).toFixed(2)+'MB')};
const w=process.argv[2]||'all';
if(w!='attic')for(const f of fs.readdirSync('raw/people'))await run('raw/people/'+f,'public/a/'+f,256,70,true);
if(w!='attic')await run('raw/wolf2.glb','public/a/dog.glb',256,80);
if(w!='people'){await run('tmp/attic.glb','public/a/attic.glb',512,72);await run('tmp/attic2.glb','public/a/attic2.glb',256,72);await sharp('tmp/lm.png').webp({quality:80,smartSubsample:true}).toFile('public/a/lm.webp')}
if(w!='people')for(const [s,o,z]of [['old_wood_floor_Diffuse','floor',1024],['old_wood_floor_nor_gl','floor_n',512],['worn_plaster_wall_Diffuse','plaster',1024],['worn_plaster_wall_nor_gl','plaster_n',512],['weathered_brown_planks_Diffuse','roof',1024],['weathered_brown_planks_nor_gl','roof_n',512],['medieval_wood_Diffuse','beam',512]])await sharp(`raw/tex/${s}.jpg`).resize(z,z).webp({quality:74}).toFile(`public/a/${o}.webp`);
if(w=='all')for(const n of fs.readdirSync('tmp/w'))await sharp('tmp/w/'+n).webp({quality:88,smartSubsample:true}).toFile('public/a/'+n.replace(/_.*|\.png/,'')+'.webp');
