import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'

// A cold location change can cost more than steady animation. Time the
// input-to-first-draw interval and the longest rAF gap during each dissolve.
export async function travel(page,folder) {
  const results=[]
  for(const [key,id] of [[5,'bridge'],[2,'cape'],[3,'harbour'],[4,'ocean'],[1,'venice'],[5,'bridge'],[1,'venice']]) {
    await page.evaluate(id=>{
      window.trip = new Promise((resolve,reject)=>{
        window.addEventListener('keydown',()=>{
          const start = performance.now()
          const api = window.rings
          api.reset()
          let got = 0
          function step() {
            const now = performance.now()
            if (!got && api.state.site.id===id && document.getElementById('city').textContent===api.state.site.name) got=now
            if (got && now-got>710) {
              const {frameTimes,glError} = api.stats()
              const intervals = frameTimes.slice().sort((a,b)=>a-b)
              const max = intervals.at(-1), n = intervals.length
              resolve({id,msToFirstFrame:Math.round(got-start),intervals:n,
                median:+intervals[Math.floor(n*.5)].toFixed(2),worst:+max.toFixed(2),
                over25ms:intervals.filter(x=>x>25).length,glError})
            } else if (now-start>5500) reject(Error('Slow or failed trip to '+id))
            else requestAnimationFrame(step)
          }
          requestAnimationFrame(step)
        },{once:true,capture:true})
      })
    },id)
    await page.keyboard.press(String(key))
    const result = await page.evaluate(()=>window.trip)
    assert.equal(result.glError,0)
    console.log('Travel',JSON.stringify(result))
    results.push(result)
  }
  // An older request finishing later may never replace the user's final choice.
  for(const key of ['2','5','3','2','1']) await page.keyboard.press(key)
  await page.waitForTimeout(760)
  const status=await page.evaluate(()=>{
    const api=window.rings
    const gl=document.querySelector('#sky').getContext('webgl2')
    const resources = performance.getEntriesByType('resource').filter(r=>r.name.includes('/land/'))
    return {selected:api.state.site.id,glError:api.stats().glError,
      parallelShaderCompile:!!gl.getExtension('KHR_parallel_shader_compile'),
      resources:resources.map(r=>[r.name.split('/').at(-1),r.encodedBodySize,+r.duration.toFixed(2)])}
  })
  assert.equal(status.selected,'venice')
  assert.equal(status.glError,0)
  console.log('Interrupted travel',status)
  await writeFile(path.join(folder,'travel.json'),JSON.stringify({results,...status},null,2)+'\n')
}
