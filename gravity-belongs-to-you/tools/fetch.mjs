// Downloads the CC0 source models and textures from Poly Haven into raw/.
import fs from 'node:fs'; import path from 'node:path';
export const MODELS = `Sofa_01 ArmChair_01 GreenChair_01 Ottoman_01 gothic_coffee_table chinese_tea_table side_table_tall_01 ClassicConsole_01 vintage_grandfather_clock_01 Chandelier_01 Chandelier_03 mantel_clock_01 alarm_clock_01 Television_01 boombox Ukulele_01 Camera_01 marble_bust_01 horse_statue_01 concrete_cat_statue carved_wooden_elephant antique_ceramic_vase_01 ceramic_vase_01 ceramic_vase_02 ceramic_vase_03 ceramic_vase_04 brass_vase_01 brass_vase_02 brass_vase_03 brass_vase_04 brass_goblets brass_candleholders tea_set_01 jug_01 wine_bottles_01 chess_set fancy_picture_frame_01 fancy_picture_frame_02 hanging_picture_frame_02 hanging_picture_frame_03 ornate_mirror_01 standing_picture_frame_01 standing_picture_frame_02 throw_pillows_01 book_encyclopedia_set_01 decorative_book_set_01 potted_plant_01 potted_plant_02 potted_plant_04 rubber_duck_toy carrot_cake strawberry_chocolate_cake croissant food_apple_01 food_pears_asian_01 lemon food_pomegranate_01 wooden_bowl_01 dutch_ship_medium vintage_suitcase vintage_oil_lamp football lambis_shell carved_wooden_plate lion_head bull_head vintage_telephone_wall_clock ClassicNightstand_01 wooden_candlestick`.split(/\s+/);
const TEX = { herringbone_parquet: '2k', marble_01: '1k', dark_wood: '1k', velour_velvet: '1k', plastered_wall: '1k' };
const H = { headers: { 'user-agent': 'gravity-belongs-to-you/1.0' } };
const save = async (url, f) => { if (fs.existsSync(f)) return; fs.mkdirSync(path.dirname(f), { recursive: true }); const r = await fetch(url, H); if (!r.ok) throw new Error(url + r.status); fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); };
const q = MODELS.slice();
await Promise.all(Array.from({ length: 8 }, async () => { let id; while ((id = q.pop())) try {
  const j = await (await fetch('https://api.polyhaven.com/files/' + id, H)).json(); const g = j.gltf['1k'].gltf;
  await save(g.url, `raw/${id}/model.gltf`); for (const [p, v] of Object.entries(g.include)) await save(v.url, `raw/${id}/${p}`);
} catch (e) { console.log('FAIL', id, e.message); } }));
for (const [id, res] of Object.entries(TEX)) try { const j = await (await fetch('https://api.polyhaven.com/files/' + id, H)).json();
  for (const [k, n] of [['Diffuse', 'diff'], ['nor_gl', 'nor'], ['Rough', 'rough']]) await save(j[k][res].jpg.url, `raw/tex/${id}_${n}.jpg`);
} catch (e) { console.log('FAIL', id, e.message); }
