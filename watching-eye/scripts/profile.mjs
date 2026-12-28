// Test-page only. Ask ANGLE for elapsed GPU time around a full scene.
// Poll on subsequent frames, never force a synchronous readback.
export function beginProfile() {
  const gl = document.querySelector('canvas').getContext('webgl2')
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  if (!timer) return false
  const clear = gl.clear.bind(gl)
  const draw = gl.drawElements.bind(gl)
  const bind = gl.bindVertexArray.bind(gl)
  const image = gl.texImage2D.bind(gl)
  const pending = [], measurements = [], allocations = []
  gl.texImage2D = (...args) => {
    if (args.length===9 && args[8]===null) allocations.push([args[3],args[4]])
    image(...args)
  }
  let draws = 0, discarded = 0, q
  gl.clear = (...args) => {
    const bad = gl.getParameter(timer.GPU_DISJOINT_EXT)
    while (pending.length && (bad || gl.getQueryParameter(pending[0].q, gl.QUERY_RESULT_AVAILABLE))) {
      const completed = pending.shift()
      if (!bad) {
        const ns = gl.getQueryParameter(completed.q, gl.QUERY_RESULT)
        measurements.push([completed.draws,ns/1e6])
      } else discarded++
      gl.deleteQuery(completed.q)
    }
    draws = 0
    if (pending.length<10) {
      q = gl.createQuery()
      gl.beginQuery(timer.TIME_ELAPSED_EXT,q)
    }
    clear(...args)
  }
  gl.drawElements = (...args) => { draws++; draw(...args) }
  gl.bindVertexArray = vao => {
    bind(vao)
    if (!vao && q) {
      gl.endQuery(timer.TIME_ELAPSED_EXT)
      pending.push({q,draws})
      q = null
    }
  }
  window.endProfile = () => {
    gl.drawElements = draw
    gl.clear = clear
    gl.bindVertexArray = bind
    gl.texImage2D = image
    for (const {q} of pending) gl.deleteQuery(q)
    const data = {}
    for (const [mode,name] of [[4,'direct'],[5,'shutter'],[0,'all']]) {
      const values = measurements.slice(12).filter(x=>!mode || x[0]===mode).map(x=>x[1]).sort((a,b)=>a-b)
      data[name] = { n:values.length,median:values[Math.floor(values.length*.5)],p95:values[Math.floor(values.length*.95)] }
    }
    return { data, discarded, allocations }
  }
  return true
}
