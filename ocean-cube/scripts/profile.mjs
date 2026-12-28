// Isolated development probe. Each blocking pixel read forces all preceding
// commands to finish. Useful for comparing passes, not as the display rate.
export async function profile() {
  const { engine: e, advance } = window.__pelagic
  const r = e.renderer
  const gl = r.getContext()
  const original = r.render.bind(r)
  const list = {},
    total = []
  const pixel = new Uint8Array(4)
  const barrier = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
  function summary(values) {
    const s = [...values].sort((a, b) => a - b)
    return {
      median: +s[Math.floor(0.5 * s.length)].toFixed(2),
      p90: +s[Math.floor(0.9 * s.length)].toFixed(2),
    }
  }
  for (let i = 0; i < 5; i++) advance(1)
  barrier()
  for (let i = 0; i < 14; i++) {
    const t = performance.now()
    advance(1)
    barrier()
    total.push(performance.now() - t)
  }
  const pixelFloat = new Float32Array(4)
  let previous
  r.render = (obj, cam) => {
    const rt = r.getRenderTarget()
    const label = Object.keys(e).find((key) => e[key] === rt) || (rt ? 'bloom' : 'screen')
    const start = performance.now()
    if (previous && label === 'shadow') (list.simulation ??= []).push(start - previous)
    original(obj, cam)
    if (rt?.texture.type === 1016) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, pixelFloat)
    else barrier()
    ;(list[label] ??= []).push(performance.now() - start)
    previous = performance.now()
  }
  for (let i = 0; i < 9; i++) advance(1)
  r.render = original
  return {
    isolated_total: summary(total),
    ...Object.fromEntries(Object.entries(list).map(([k, v]) => [k, summary(v)])),
  }
}
