import {NodeIO} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';import {dedup,prune,quantize,weld,textureCompress,meshopt,join,flatten,simplify} from '@gltf-transform/functions';
import {MeshoptEncoder,MeshoptDecoder,MeshoptSimplifier} from 'meshoptimizer';import sharp from 'sharp';import fs from 'fs';
await MeshoptEncoder.ready;await MeshoptSimplifier.ready;const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder});

const HAIR=/afro|bob|braid|long|ponytail|short0/;
const run=async(i,o,sz,q,person,face)=>{const d=await io.read(i);
 for(const m of d.getRoot().listMaterials()){if(person||!/Cabinet|statue|Chair/i.test(m.getName()))m.setNormalTexture(null);m.setOcclusionTexture(null);m.setMetallicRoughnessTexture(null);m.setEmissiveTexture(null);
  // People are only ever seen as dark shapes: keep hair cut-outs, replace every other texture by its mean colour.
  const t=m.getBaseColorTexture();if(person&&t&&!HAIR.test(m.getName())&&!(face&&m.getName().startsWith('skin'))&&!m.getName().startsWith('eyes')){const s=await sharp(t.getImage()).flatten({background:'#444'}).stats();const c=s.channels.slice(0,3).map(c=>Math.pow(c.mean/255,2.2));m.setBaseColorTexture(null);m.setBaseColorFactor([...c,1])}}
 for(const m of d.getRoot().listMeshes())for(const p of m.listPrimitives()){const mt=p.getMaterial();for(const s of ['TANGENT','COLOR_1','TEXCOORD_2','TEXCOORD_3',...((person&&!mt.getBaseColorTexture())||mt.getName()==='gilt'?['TEXCOORD_0','TEXCOORD_1']:[])])if(p.getAttribute(s))p.setAttribute(s,null)}
 const T=[prune({keepAttributes:true}),dedup({propertyTypes:['Accessor','Mesh','Texture']}),weld()];if(person)T.push(simplify({simplifier:MeshoptSimplifier,ratio:.45,error:.0012}));
 await d.transform(...T,textureCompress({encoder:sharp,targetFormat:'webp',resize:[sz,sz],quality:q}),meshopt({encoder:MeshoptEncoder,level:'high',quantizeColor:8,quantizeTexcoord:12,quantizePosition:14,quantizeNormal:8}));await io.write(o,d);console.log(o,(fs.statSync(o).size/1e6).toFixed(2)+'MB')};
const w=process.argv[2]||'all';
if(w!='hall')for(const f of fs.readdirSync('raw/people'))await run('raw/people/'+f,'public/a/'+f,f[0]=='s'?512:256,72,true,f[0]=='s');
if(w!='people'){await run('tmp/hall.glb','public/a/hall.glb',512,74);await run('tmp/lantern.glb','public/a/lantern.glb',512,74);await run('tmp/things.glb','public/a/things.glb',512,74);await sharp('tmp/lm.png').webp({quality:82,smartSubsample:true}).toFile('public/a/lm.webp');
for(const [s,o,z]of [['monastery_stone_floor_Diffuse','floor',1024],['monastery_stone_floor_nor_gl','floor_n',1024],['medieval_blocks_03_Diffuse','wall',1024],['medieval_blocks_03_nor_gl','wall_n',1024],['large_sandstone_blocks_Diffuse','trim',512],['large_sandstone_blocks_nor_gl','trim_n',512]])await sharp(`raw/tex/${s}.jpg`).resize(z,z).webp({quality:72}).toFile(`public/a/${o}.webp`)}
