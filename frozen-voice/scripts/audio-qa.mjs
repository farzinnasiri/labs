import assert from 'node:assert/strict'

// All audio and clipboard probes run in the test page. The Chrome launch
// must use its file-backed fake device whenever the actual mic path is called.
export async function voiceQA({page,wait,click,share,report,frames,shot}) {
  await page.evaluate(()=>{
    const request=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    window.microphoneRequests=0
    navigator.mediaDevices.getUserMedia=async (...args)=>{
      window.microphoneRequests++
      const result=await request(...args)
      window.captureStream=result
      return result
    }
  })
  const starting=await share()
  await click('record')
  await wait('listening')
  const live=await frames(144)
  console.log('Live mic, no screenshots',live)
  await wait('idle')
  assert.equal((await report('Mic result')).title,'Your voice')
  assert.equal(await page.evaluate(()=>window.captureStream.active),false)
  const personal=await share()
  assert.notEqual(personal,starting)
  const samples=[]
  for(const name of ['“I love you”','“Hello”','Laughter','Your voice']) {
    await click('next')
    await wait('idle')
    assert.equal(await page.locator('#title').textContent(),name)
    samples.push(await share())
  }
  assert.equal(samples[0],starting)
  assert.equal(samples[3],personal)
  assert.equal(new Set(samples).size,4)
  for(const [index,file] of ['love','hello','laugh','love'].entries()){
    await page.locator('#file').setInputFiles('public/voices/'+file+'.mp3')
    await wait('playing')
    await wait('idle')
    const result=await share()
    assert.equal(result,samples[index%3])
  }
  assert.equal(await page.evaluate(()=>window.microphoneRequests),1)
  await click('play')
  await wait('playing')
  await page.waitForTimeout(1450)
  await shot('replay-file')
  await wait('idle')
  assert.equal(await share(),starting)
  console.log('Each human sample matched the same audio imported from disk. Saved personal shape survived sample cycling.')
}

export async function grainQA(page){
  const sizes=await page.evaluate(async()=>{
    const {state,scene,stage}=window.lab
    stage.pause()
    const canvas=scene.gl.canvas
    const width=canvas.width,height=canvas.height
    const sizes=[]
    canvas.width=canvas.height=2400
    try {
      for(const grainAmount of [1,0]){
        scene.draw({...state,zoom:1,centerX:0,centerY:0,radius:.432,progress:1.32,
          pulse:0,voice:0,grainAmount})
        const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
        sizes.push(png.size)
      }
    } finally {
      canvas.width=width
      canvas.height=height
      stage.resume()
    }
    return sizes
  })
  assert.ok(sizes[1]<sizes[0])
  console.log('Same portrait in bytes, grain on / off',sizes)
}
