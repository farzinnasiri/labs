import assert from 'node:assert/strict'

// Fault injection stays in the test page. This route never opens a physical
// microphone and never writes to the operating system clipboard.
export async function resilience({page,wait,shot,report,click,url}) {
  await page.evaluate(()=>{
    window.requests=0
    navigator.mediaDevices.getUserMedia=async()=>{
      ++window.requests
      throw new DOMException('Denied in test','NotAllowedError')
    }
  })
  await click('record')
  await wait('idle')
  const refused=await report('Refused')
  assert.match(refused.status,/Microphone off/)
  assert.equal(await page.evaluate(()=>window.requests),1)
  await shot('denied')
  await click('play')
  await wait('playing')
  await page.waitForTimeout(500)
  await click('play')
  await wait('idle')
  assert.equal(await page.evaluate(()=>window.requests),1)
  const setFile=async(name,mimeType,buffer)=>{
    await page.locator('#file').setInputFiles({name,mimeType,buffer})
    await page.waitForFunction(()=>document.querySelector('#status').textContent!=='')
    await wait('idle')
  }
  await setFile('bad.mp3','audio/mpeg',Buffer.from('bad file'))
  assert.match((await report('Invalid')).status,/different audio/)
  const blank=Buffer.alloc(8044)
  blank.write('RIFF',0); blank.writeUInt32LE(8036,4)
  blank.write('WAVEfmt ',8); blank.writeUInt32LE(16,16); blank.writeUInt16LE(1,20)
  blank.writeUInt16LE(1,22); blank.writeUInt32LE(24000,24); blank.writeUInt32LE(48000,28)
  blank.writeUInt16LE(2,32); blank.writeUInt16LE(16,34); blank.write('data',36); blank.writeUInt32LE(8000,40)
  await setFile('silent.wav','audio/wav',blank)
  assert.match((await report('Silent file')).status,/couldn’t hear/)
  await page.evaluate(()=>{
    window.inputContext=new AudioContext()
    window.muteInput=()=>window.inputContext.createMediaStreamDestination().stream
    navigator.mediaDevices.getUserMedia=()=>new Promise(resolve=>{
      window.permitLater=()=>{
        window.lateStream=window.muteInput()
        resolve(window.lateStream)
      }
    })
  })
  await click('record')
  await wait('asking')
  // An active sound can still be draining when the UI enters 'asking'.
  // Cancel while permission is actually pending to exercise late delivery.
  await page.waitForFunction(()=>typeof window.permitLater==='function')
  await page.keyboard.press('Escape')
  await wait('idle')
  await page.evaluate(()=>window.permitLater())
  await page.waitForFunction(()=>!window.lateStream.active)
  await page.evaluate(()=>{
    navigator.mediaDevices.getUserMedia=async()=>{
      window.micStream=window.muteInput()
      return window.micStream
    }
  })
  await click('record')
  await wait('listening')
  await page.waitForTimeout(360)
  await click('record')
  await wait('idle')
  assert.match((await report('Silent mic')).status,/couldn’t hear/)
  assert.equal(await page.evaluate(()=>window.micStream.active),false)
  await click('record')
  await wait('listening')
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true})
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await wait('idle')
  assert.equal(await page.evaluate(()=>window.micStream.active),false)
  await page.evaluate(async()=>{
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
    await window.inputContext.close()
  })
  await page.evaluate(()=>{
    navigator.clipboard.writeText=async()=>{throw new DOMException('No clipboard','NotAllowedError')}
  })
  await click('share')
  assert.equal(await page.locator('#link').isVisible(),true)
  assert.ok((await page.locator('#address').inputValue()).startsWith(url+'#'))
  await page.keyboard.press('Escape')
  const supported=await page.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2')
    const loss=gl.getExtension('WEBGL_lose_context')
    if(!loss) return false
    window.restore=()=>loss.restoreContext()
    loss.loseContext()
    return true
  })
  if(supported){
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Restoring'))
    assert.equal(await page.locator('#record').isDisabled(),true)
    await page.waitForTimeout(120)
    await page.evaluate(()=>window.restore())
    await page.waitForFunction(()=>!document.querySelector('#status').textContent)
    await page.waitForTimeout(180)
    await report('Restored')
    assert.equal(await page.locator('#record').isEnabled(),true)
    await shot('restored')
  }
  await page.goto(url+'#incomplete')
  await page.reload()
  await wait('idle')
  assert.match((await report('Bad fragment')).status,/incomplete/)
  console.log('Resilience checks passed')
}

export async function responsive({page,shot,url}){
  await page.goto(url)
  await page.reload()
  await page.waitForFunction(()=>document.body.dataset.mode==='idle')
  const checks=[
    [320,568],[375,667],[390,844],[430,932],[640,560],[768,1024],[820,390],[1024,680],[1440,900],
  ]
  for(const [width,height] of checks){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(165)
    const issues=await page.evaluate(()=>{
      const buttons=[...document.querySelectorAll('header button,footer button')].map(btn=>[btn.id,btn.getBoundingClientRect()])
      const errors=[]
      const title=document.querySelector('.brand h1')
      const mark=title.getBoundingClientRect()
      if(mark.height>1.5*parseFloat(getComputedStyle(title).lineHeight)) errors.push('wrapped wordmark')
      if(mark.right+8>document.querySelector('#open').getBoundingClientRect().left) errors.push('crowded wordmark')
      for(let i=0;i<buttons.length;i++){
        const [id,r]=buttons[i]
        if(r.left<0 || r.right>innerWidth || r.top<0 || r.bottom>innerHeight) errors.push('clipped '+id)
        for(const [n,b] of buttons.slice(i+1)){
          if(r.left<b.right-1 && r.right>b.left+1 && r.top<b.bottom-1 && r.bottom>b.top+1) errors.push(id+' overlaps '+n)
        }
      }
      return errors
    })
    console.log(width,height,issues)
    if([320,390,640,768].includes(width)) await shot('layout-'+width)
    assert.deepEqual(issues,[])
  }
  // Pinch through Chrome's input pipeline on the actual canvas.
  const cdp=await page.context().newCDPSession(page)
  const pair=(gap,dx=0)=>[{x:720+dx-gap,y:440,id:0},{x:720+dx+gap,y:440,id:1}]
  const touch=async(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  await touch('touchStart',pair(50))
  await touch('touchMove',pair(92))
  for(let n=1;n<4;n++){
    await touch('touchMove',pair(92,n*24))
    await page.waitForTimeout(25)
  }
  await touch('touchEnd',[])
  await page.waitForTimeout(470)
  await shot('pinch')
  const midpoint=await page.evaluate(()=>window.lab?.state?.centerX)
  if(midpoint!==undefined) assert.ok(Math.abs(midpoint-.1)<.015,'Pinch followed the midpoint '+midpoint)
  assert.equal(await page.locator('#leave').isVisible(),true)
  await touch('touchStart',[{x:720,y:460,id:2}])
  await touch('touchMove',[{x:963,y:392,id:2}])
  await touch('touchEnd',[])
  await page.waitForTimeout(380)
  await shot('panned')
  const anchor=await page.evaluate(()=>window.lab?.state?.centerX)
  if(anchor!==undefined) assert.ok(anchor>.25)
  const zoom=await page.evaluate(()=>window.lab?.state?.zoom)
  if(zoom!==undefined) assert.ok(zoom>1.45)
  const offset=()=>page.evaluate(()=>{
    const state=window.lab?.state
    if(state) return state.centerX*innerWidth/(2*state.radius*Math.min(innerWidth,innerHeight))
  })
  const before=await offset()
  await page.setViewportSize({width:390,height:844})
  await page.waitForTimeout(260)
  const after=await offset()
  if(before!==undefined) assert.ok(Math.abs(before-after)<.03,'Pan changed on resize')
  await page.setViewportSize({width:1440,height:900})
  await page.waitForTimeout(200)
  await cdp.detach()
  await page.locator('#leave').click()
  assert.equal(await page.locator('#leave').isVisible(),false)
  await page.waitForTimeout(400)
  await page.mouse.dblclick(840,340)
  await page.locator('#leave').waitFor({state:'visible'})
  await page.keyboard.press('Escape')
  await page.locator('#leave').waitFor({state:'hidden'})
  await page.locator('canvas').focus()
  await page.keyboard.press('0')
  await page.waitForTimeout(410)
  await page.mouse.move(688,304)
  await page.mouse.down()
  for(let i=0;i<8;i++){
    await page.mouse.move(704+i*22,305+i*9)
    await page.waitForTimeout(13)
  }
  await page.mouse.up()
  await shot('drag')
  console.log('Viewport bounds, multi-touch and drag passed')
}
