import assert from 'node:assert/strict'

// Rehearse the recording guide with real inputs at controlled simulation
// instants. Starting a new shot never resets the scene or the wave field.
export async function rehearse({ page, advance, snap, width, height }) {
  let frame = 0
  const sequence = []
  const move = (x, y) => page.mouse.move(x * width, y * height)
  const tap = (x, y) => page.mouse.click(x * width, y * height)
  const press = (key) => page.keyboard.press(key)
  async function until(f) {
    assert.ok(f >= frame)
    if (f > frame) await advance(f - frame)
    frame = f
  }
  async function shot(f) {
    await until(f)
    const result = await page.evaluate(() => {
      const { water: w, motion: m, engine: e, elapsed } = window.__pelagic
      return {
        elapsed,
        roll: m.roll,
        pitch: m.pitch,
        energy: w.energy,
        ice: w.ice.amount,
        hits: w.ice.hits,
        fragments: e.floes.visible,
        night: m.night,
        eye: e.whale.pos.toArray(),
        pulses: e.sediment.pulses.filter((s) => e.sediment.now - s.z < 8.5).length,
      }
    })
    await snap('take-' + String(f).padStart(4, '0'))
    sequence.push({ frame: f, ...result })
    return result
  }
  if (!(await page.evaluate(() => document.body.classList.contains('clean')))) await press('h')
  await page.waitForFunction(() => getComputedStyle(document.querySelector('nav')).visibility === 'hidden')
  await move(0.5, 0.52)
  await page.mouse.down()
  for (let f = 1; f <= 16; f += 1) {
    const t = Math.sin((Math.PI * f) / 32)
    await move(0.5 + 0.139 * t, 0.52 - 0.15 * t)
    await until(f)
  }
  const picked = await shot(24)
  assert.ok(Math.abs(picked.roll) > 0.1)
  await page.mouse.up()
  await shot(42)
  await shot(88)
  await until(134)
  await tap(0.456, 0.745)
  const sand = await shot(154)
  assert.ok(sand.pulses > 0)
  await shot(241)
  await until(300)
  await press('f')
  await shot(379)
  const cold = await shot(530)
  assert.equal(cold.ice, 1)
  await until(553)
  await tap(0.446, 0.338)
  await shot(575)
  await until(599)
  await tap(0.554, 0.267)
  const cracks = await shot(621)
  assert.equal(cracks.hits, 2)
  await press('n')
  await shot(701)
  await until(720)
  await press('Space')
  const broken = await shot(733)
  assert.ok(broken.fragments && broken.ice === 0 && broken.night > 0.95)
  await shot(769)
  await shot(794)
  await shot(868)
  await shot(962)
  const clear = await shot(1168)
  assert.equal(clear.fragments, false)
  await until(1200)
  await move(0.5, 0.52)
  await page.mouse.down()
  for (let f = 1204; f <= 1300; f += 4) {
    const t = (f - 1200) / 100
    await move(0.5 - 0.105 * t, 0.52 + 0.061 * t)
    await until(f)
  }
  await shot(1310)
  await page.mouse.up()
  await shot(1374)
  const settled = await shot(1440)
  assert.ok(Math.abs(settled.roll) < 0.01)
  return sequence
}
