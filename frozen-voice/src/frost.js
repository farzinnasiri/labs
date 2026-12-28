// One output for the scene and the three examples. Microphone samples have
// their own silent capture context and never enter this graph.
export function createFrost(button, canvas) {
  const key='frozen-voice.muted'
  let muted=false
  try { muted=localStorage.getItem(key)==='1' } catch {}
  let context, output, effects, ice, loading, blocked=false, hidden=document.hidden
  let front=0, seal=0, lastSound=-10, lastRow=-1
  const voices=new Set()
  const clamp=x=>Math.min(1,Math.max(0,x))
  // Allow a display frame plus half a frame for input sampling. The voice clock
  // follows audible time and the geometry gives us the next crossing.
  const lead=()=>Math.max(0,(context.baseLatency||0)+(context.outputLatency||0)-1.5/60)
  const allowed=()=>!hidden && !blocked && !muted

  function fade(node,value,duration) {
    const t=context.currentTime
    const gain=node.gain
    gain.cancelScheduledValues(t)
    gain.setValueAtTime(gain.value,t)
    gain.linearRampToValueAtTime(value,t+duration)
  }
  function update() {
    button.title=muted?'Unmute sound (M)':'Mute sound (M)'
    button.setAttribute('aria-label',button.title)
    button.dataset.muted=String(muted)
    if(!context) return
    fade(output,allowed()?1:0,allowed()?.065:.012)
    if(!allowed()){
      for(const source of voices) source.stop(context.currentTime+.014)
      voices.clear()
    }
  }
  function wake(force=false) {
    if(!window.AudioContext || hidden || blocked || (muted && !force)) return
    if(!context){
      try { context=new AudioContext() } catch { return }
      output=context.createGain()
      effects=context.createGain()
      output.gain.value=0
      effects.connect(output).connect(context.destination)
      update()
    }
    if(context.state!=='running') context.resume().catch(()=>{})
    if(!muted && !ice && !loading){
      loading=fetch(import.meta.env.BASE_URL+'frost.wav')
        .then(response=>response.arrayBuffer())
        .then(bytes=>context.decodeAudioData(bytes))
        .then(buffer=>{ice=buffer})
        .catch(()=>{loading=null}) // Keep the visual experience available offline.
    }
  }

  // Four isolated cracks at 120 ms boundaries, then one continuous
  // 460 ms fracture. PCM keeps every attack free of codec priming.
  function play(offset,duration,level,pan,rate=1,sweep=false) {
    const t=context.currentTime
    const source=context.createBufferSource(), gain=context.createGain()
    const position=context.createStereoPanner()
    source.buffer=ice
    source.playbackRate.value=rate
    gain.gain.value=level
    position.pan.value=pan
    if(sweep){
      position.pan.setValueAtTime(pan,t)
      position.pan.linearRampToValueAtTime(-pan,t+duration)
      gain.gain.setValueAtTime(level,t)
      gain.gain.linearRampToValueAtTime(level*1.35,t+duration*.55)
      gain.gain.linearRampToValueAtTime(0,t+duration)
    }
    source.connect(gain).connect(position).connect(effects)
    lastSound=Math.max(lastSound,t+duration)
    voices.add(source)
    source.onended=()=>voices.delete(source)
    source.start(t,offset)
    source.stop(t+duration)
  }
  function toggle(){
    muted=!muted
    try { localStorage.setItem(key,muted?'1':'0') } catch {}
    if(!muted) wake()
    update()
  }
  button.onclick=toggle
  function gesture(e){
    if(e.target.closest?.('#speaker,#record')) return
    wake()
  }
  window.addEventListener('pointerdown',gesture)
  window.addEventListener('pointerup',gesture)
  window.addEventListener('keydown',e=>{
    if(e.altKey || e.ctrlKey || e.metaKey || e.target.matches?.('input,textarea,[contenteditable]')) return
    if(e.key.toLowerCase()==='m'){
      if(!e.repeat) toggle()
    } else gesture(e)
  })
  canvas.addEventListener('wheel',gesture,{passive:true})
  function visibility(hide){
    hidden=hide
    update()
    if(!context) return
    if(hide) {
      output.gain.cancelScheduledValues(context.currentTime)
      output.gain.value=0
      context.suspend().catch(()=>{})
    }
    else if(allowed()) wake()
  }
  document.addEventListener('visibilitychange',()=>visibility(document.hidden))
  window.addEventListener('pagehide',()=>visibility(true))
  window.addEventListener('pageshow',()=>visibility(document.hidden))
  update()

  function mode(next,audible){
    const wasBlocked=blocked
    blocked=['asking','listening','recovering'].includes(next)
    if(blocked!==wasBlocked) update()
    if(wasBlocked && !blocked) wake()
    if(context) fade(effects,audible?.64:1,.03)
    if(next==='playing') lastRow=-1
  }
  function frame(s,branches,dt,phase){
    const previous=front, oldSeal=seal
    front=s.progress
    seal=s.seal
    if(!ice || !allowed() || context.state!=='running') return
    const ahead=lead()
    if(phase==='play' && front>previous){
      // During a syllable the smoothed leading edge can cross multiple
      // rows in one frame. Sound only the strongest new whorl.
      const reach=front+(front-previous)*Math.min(3,ahead/dt)
      let bud
      for(const b of branches){
        if(b.row<=lastRow || b.at>reach) continue
        lastRow=b.row
        if(b.at>=previous && (!bud || b.len*b.w>bud.len*bud.w)) bud=b
      }
      const force=clamp(s.pulse*.83+s.accent*.85)
      if(!bud || force<.15) return
      const size=1-Math.exp(-16*Math.sqrt(bud.w*bud.len))
      const rate=1.22-.39*size
      const pan=Math.sin(bud.row*Math.PI/3-s.z)*bud.y
      const level=(.24+.32*size)*(.5+.5*bud.speech)*(.58+.42*force)
      play((bud.row%4)*.12,.096/rate,level,pan,rate)
    }
    // ice.frag places the crest at seal * 1.49 - .22. Follow it from
    // the nucleus to radius 1, ending before the final still hold.
    const arrival=.22/1.49-ahead/.62
    if(phase==='settle' && seal>0 && oldSeal<=Math.max(0,arrival) && seal>arrival){
      const duration=.62/1.49
      play(.48,duration,.56,.26*Math.cos(s.z),.46/duration,true)
    }
  }
  return {mode,frame,
    ready(){
      wake()
      if(!muted && loading && !ice) return Promise.race([loading,new Promise(resolve=>setTimeout(resolve,900))])
    },
    prepare(){wake()},
    get drainMs(){
      if(!context) return 0
      const drain=.04+(context.baseLatency||0)+(context.outputLatency||0)
      return lastSound>context.currentTime-drain ? Math.max(80,drain*1000) : 0
    },
    player(){
      wake(true)
      return {context,output,lead,onStop:()=>{
        lastSound=Math.max(lastSound,context.currentTime+.01)
      }}
    },
  }
}
