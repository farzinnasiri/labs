import assert from 'node:assert/strict'

// Emulate a constrained CPU and deliver every other real display callback.
// This exercises the application's resize and recovery path with real frame
// timestamps. It does not emulate a different GPU or add load to the machine.
export async function constrainDevice(page) {
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:4})
    Object.defineProperty(navigator,'deviceMemory',{value:4})
    const request=window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame=callback=>window.halfPace
      ? request(()=>request(callback))
      : request(callback)
  })
}

export async function budget(page) {
  const size=()=>page.evaluate(()=>{
    const canvas=document.querySelector('canvas'), gl=canvas.getContext('webgl2')
    const program=gl.getParameter(gl.CURRENT_PROGRAM)
    const value=name=>gl.getUniform(program,gl.getUniformLocation(program,name))
    return {width:canvas.width,height:canvas.height,time:Math.round(performance.now()),
      sun:Array.from(value('sun')),held:value('held'),error:gl.getError()}
  })
  const {width,height}=page.viewportSize()
  await page.mouse.move(.565*width,.417*height)
  await page.mouse.down()
  await page.mouse.move(.441*width,.344*height,{steps:10})
  await page.waitForTimeout(277)
  const start=await size()
  assert.equal(start.width,Math.round(2880*.84))
  await page.evaluate(()=>window.halfPace=true)
  await page.waitForFunction(w=>document.querySelector('canvas').width<w,start.width,{timeout:8500})
  const slow=await size()
  assert.equal(slow.width,Math.round(2880*.70))
  await page.evaluate(()=>window.halfPace=false)
  await page.mouse.move(.527*width,.491*height,{steps:14})
  await page.waitForFunction(w=>document.querySelector('canvas').width===w,start.width,{timeout:13500})
  const recovered=await size()
  await page.mouse.up()
  assert.ok(Math.abs(start.sun[0]-slow.sun[0])<.001)
  assert.ok(Math.abs(recovered.sun[0]-.527)<.001)
  assert.ok([start,slow,recovered].every(row=>row.error===0 && row.held>.95))
  console.log('Adaptive budget',start.width,slow.width,recovered.width)
  return {method:'4 CPU cores and 4 GB reported. Every second rAF forwarded during the slow window, normal pacing resumed after resolution dropped. Real M4 GPU.',start,slow,recovered}
}
