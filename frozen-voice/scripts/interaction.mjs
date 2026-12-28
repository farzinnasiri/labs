import assert from 'node:assert/strict'

// A web-audio sine source goes to a private MediaStream destination. This
// checks long and manually finished takes without microphone hardware.
export async function sustained({page,wait,shot,click,frames,report}) {
  await page.evaluate(()=>{
    const input=window.signalSource=new AudioContext({sinkId:{type:'none'}})
    navigator.mediaDevices.getUserMedia=async()=>{
      await input.resume()
      const stream=input.createMediaStreamDestination()
      const note=input.createOscillator()
      const volume=input.createGain()
      volume.gain.value=.18
      note.frequency.setValueAtTime(116,input.currentTime)
      note.frequency.linearRampToValueAtTime(258,input.currentTime+3)
      note.frequency.linearRampToValueAtTime(169,input.currentTime+5)
      note.connect(volume).connect(stream)
      note.start()
      note.stop(input.currentTime+9)
      window.toneStream=stream.stream
      return window.toneStream
    }
    const marks=window.marks=[]
    new MutationObserver(()=>{
      marks.push({mode:document.body.dataset.mode,at:performance.now()})
    }).observe(document.body,{attributes:true,attributeFilter:['data-mode']})
  })
  await click('record')
  await wait('listening')
  const timing=await frames(360)
  await shot('sustained')
  await wait('forming')
  const times=await page.evaluate(()=>{
    const open=window.marks.find(m=>m.mode==='listening')
    const stop=window.marks.find(m=>m.mode==='forming')
    return {duration:Math.round(stop.at-open.at),active:window.toneStream.active}
  })
  console.log('Sustained tone, UI listening time in ms and rAF intervals',times,timing)
  assert.ok(times.duration>7640 && times.duration<8910)
  assert.equal(times.active,false)
  await wait('idle')
  assert.equal((await report('Automatic finish')).title,'Your voice')
  await page.waitForTimeout(420)
  await shot('tone')
  await click('record')
  await wait('listening')
  await page.waitForTimeout(370)
  await click('record')
  await wait('idle')
  assert.equal((await report('Manual finish')).title,'Your voice')
  assert.equal(await page.evaluate(()=>window.toneStream.active),false)
  await page.evaluate(()=>window.signalSource.close())
  console.log('Long and manually finished inputs stopped and released')
}

// Use Chrome input emulation and a stub share sheet on the real mobile UI.
// No platform messages, clipboard changes or share targets are invoked.
export async function mobile({page,wait,shot,url,click}){
  await page.setViewportSize({width:390,height:844})
  await page.emulateMedia({reducedMotion:'reduce'})
  const cdp=await page.context().newCDPSession(page)
  await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5})
  await page.goto(url)
  await page.reload()
  await wait('idle')
  await page.evaluate(()=>document.fonts.ready)
  await page.waitForTimeout(430)
  await page.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2')
    const draw=gl.drawArrays
    window.paints=0
    gl.drawArrays=function(...args){
      window.paints++
      return draw.apply(this,args)
    }
  })
  const still=await page.screenshot({scale:'css'})
  await page.waitForTimeout(380)
  assert.ok(still.equals(await page.screenshot({scale:'css'})),'Motion remains at rest in reduced mode')
  assert.equal(await page.evaluate(()=>window.paints),0,'Stationary view issued no draw calls')
  await shot('reduced')
  await page.locator('canvas').focus()
  await page.keyboard.press('ArrowRight')
  await page.waitForFunction(()=>window.paints>0)
  await click('title')
  await wait('playing')
  await wait('idle')
  await page.waitForTimeout(300)
  const settled=await page.evaluate(()=>window.paints)
  await page.waitForTimeout(160)
  assert.equal(await page.evaluate(()=>window.paints),settled)
  assert.ok(settled>20)
  console.log('Reduced-motion idle draws 0, after input and playback',settled)
  const mobile=await page.evaluate(()=>{
    let attempt=0
    window.copied=null
    navigator.share=async data=>{
      if(++attempt===1){window.sent=data;return}
      if(attempt===2) throw new DOMException('Cancelled','AbortError')
      throw new DOMException('No suitable target','NotAllowedError')
    }
    return matchMedia('(pointer:coarse)').matches
  })
  assert.equal(mobile,true)
  await click('share')
  const sent=await page.evaluate(()=>window.sent)
  assert.deepEqual(Object.keys(sent).sort(),['text','title','url'])
  assert.ok(sent.url.startsWith(url+'#') && sent.url.split('#')[1].length===63)
  await click('share')
  assert.equal(await page.evaluate(()=>window.copied),null)
  await click('share')
  assert.equal(await page.evaluate(()=>window.copied),sent.url)
  await page.goto(sent.url)
  await page.reload()
  await wait('idle')
  assert.equal(await page.locator('#title').textContent(),'Shared with you')
  await page.waitForTimeout(400)
  await shot('shared-phone')
  await page.setViewportSize({width:320,height:568})
  await page.waitForTimeout(150)
  await shot('shared-small')
  const bounds=await page.evaluate(()=>{
    const ids=['#play .round','#next','#save','#share']
    return ids.map(id=>document.querySelector(id).getBoundingClientRect().width)
  })
  assert.ok(bounds.every(width=>width>=43),'Small touch targets '+bounds.join(', '))
  const width=await page.locator('#title').evaluate(el=>el.getBoundingClientRect().right)
  assert.ok(width<(await page.locator('#next').boundingBox()).x)
  await page.setViewportSize({width:390,height:844})
  await page.waitForTimeout(150)
  const tap=async()=>{
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:208,y:355,id:0}]})
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  }
  await tap()
  await page.waitForTimeout(55)
  await tap()
  await page.locator('#leave').waitFor({state:'visible'})
  await shot('detail-phone')
  await click('leave')
  await page.locator('#leave').waitFor({state:'hidden'})
  await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:false})
  await cdp.detach()
  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.setViewportSize({width:1440,height:900})
  console.log('Reduced-motion original held steady. Coarse-pointer sharing, cancellation, fallback, recipient and double tap passed.')
}

// Both a new navigation and a different fragment in an existing tab open
// the recipient view. The shape alone should be enough to render it.
export async function gift({page,wait,shot,share,report,url}){
  const link=await share()
  const requested=[]
  const track=req=>requested.push(req.url())
  page.on('request',track)
  await page.goto(link)
  await page.reload()
  await wait('idle')
  assert.equal((await report('Received')).title,'Shared with you')
  const greeting=page.locator('#dedication')
  await greeting.waitFor({state:'visible'})
  const start=Date.now()
  for(const ms of [620,1230,1640,2180]){
    await page.waitForTimeout(Math.max(0,start+ms-Date.now()))
    await shot('gift-'+ms)
  }
  await greeting.waitFor({state:'hidden'})
  await page.waitForTimeout(430)
  await shot('gift')
  assert.equal(await share(),link)
  assert.ok(requested.every(x=>!x.includes('/voices/')),'Recipient fetched a recording')
  page.off('request',track)
  await page.setViewportSize({width:390,height:844})
  await page.reload()
  await wait('idle')
  await greeting.waitFor({state:'visible'})
  await page.waitForTimeout(1310)
  await shot('gift-phone')
  await page.mouse.click(180,340)
  await greeting.waitFor({state:'hidden',timeout:740})
  await page.waitForTimeout(470)
  await shot('gift-opened')
  await page.setViewportSize({width:1440,height:900})
  await page.goto(url)
  await page.reload()
  await wait('idle')
  await page.goto(link)
  await greeting.waitFor({state:'visible'})
  await page.keyboard.press('Escape')
  await greeting.waitFor({state:'hidden',timeout:740})
  assert.equal(await share(),link)
  console.log('Recipient shape round-tripped without audio fetch. Both skip paths passed.')
}
