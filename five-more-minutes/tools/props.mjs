// Downloads the CC0 props and surfaces used in the bedroom. node tools/props.mjs <props dir>
import fs from 'fs'; const P = process.argv[2];
const get = async (u, p) => { fs.mkdirSync(p.replace(/\/[^/]*$/, ''), { recursive: true }); fs.writeFileSync(p, Buffer.from(await (await fetch(u)).arrayBuffer())); };
const files = async id => (await fetch('https://api.polyhaven.com/files/' + id)).json();
for (const id of ['television_02', 'rubber_duck_toy', 'portable_cassette_player', 'stationery_supplies', 'gamepad', 'desk_lamp_arm_01']) { const g = (await files(id)).gltf['1k'].gltf; await get(g.url, `${P}/m/${id}/${id}.gltf`); for (const [k, v] of Object.entries(g.include)) await get(v.url, `${P}/m/${id}/${k}`); }
for (const id of ['oak_veneer_01', 'wood_table_001', 'white_plaster_02', 'rough_linen']) { const f = await files(id); for (const m of ['Diffuse', 'nor_gl', 'Rough']) if (f[m]?.['2k']?.jpg) await get(f[m]['2k'].jpg.url, `${P}/t/${id}_${m}.jpg`); }
