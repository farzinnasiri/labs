// One output for the scene and the three examples. Microphone samples have
// their own silent capture context and never enter this graph.
export function createFrost(button, canvas) {
  const key='frozen-voice.muted'
  let muted=false
  try { muted=localStorage.getItem(key)==='1' } catch {}
  // Loud enough to hear on laptop speakers after a voice at full level.
  const presence=2
  let context, output, effects, ice, loading, blocked=false, hidden=document.hidden
  let last, nextGrain=0, nextRing=0, travel=0, lastSound=-10
  const voices=new Set()
  const random=(a,b)=>a+Math.random()*(b-a)
  const clamp=x=>Math.min(1,Math.max(0,x))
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
      travel=0
    }
  }
  function wake(force=false) {
    if(!window.AudioContext || hidden || blocked || (muted && !force)) return
    if(!context){
      try { context=new AudioContext() } catch { return }
      output=context.createGain()
      effects=context.createGain()
      output.gain.value=0
      effects.gain.value=presence
      effects.connect(output).connect(context.destination)
      update()
    }
    if(context.state!=='running') context.resume().catch(()=>{})
    if(!muted && !ice && !loading){
      loading=fetch(import.meta.env.BASE_URL+'frost.mp3')
        .then(response=>response.arrayBuffer())
        .then(bytes=>context.decodeAudioData(bytes))
        .then(buffer=>{ice=buffer})
        .catch(()=>{}) // The resonances work independently of the texture.
    }
  }

  // A small group of damped, inharmonic modes. Thick plates sound lower
  // and ring longer than the fine branches of a breathy crystal.
  function ring(pitch,level,pan,life) {
    const t=context.currentTime
    const point=context.createStereoPanner()
    point.pan.value=pan
    point.connect(effects)
    for(const [ratio,amp,decay] of [[1,1,1],[1.008,.38,.84],[2.67,.53,.55],[4.13,.27,.25],[5.49,.12,.17]]){
      const osc=context.createOscillator(), envelope=context.createGain()
      osc.frequency.value=pitch*ratio
      envelope.gain.setValueAtTime(0,t)
      envelope.gain.linearRampToValueAtTime(level*amp,t+.004)
      envelope.gain.exponentialRampToValueAtTime(.00001,t+life*decay)
      osc.connect(envelope).connect(point)
      track(osc,t,life*decay)
    }
  }
  function track(source,t,duration,offset=0) {
    lastSound=Math.max(lastSound,t+duration)
    voices.add(source)
    source.onended=()=>voices.delete(source)
    source.start(t,offset)
    source.stop(t+duration)
  }
  function grain(level,pan,rate,duration,offset) {
    if(!ice) return
    const t=context.currentTime
    const source=context.createBufferSource(), envelope=context.createGain()
    const point=context.createStereoPanner()
    point.pan.value=pan
    source.buffer=ice
    source.playbackRate.value=rate
    envelope.gain.setValueAtTime(0,t)
    envelope.gain.linearRampToValueAtTime(level,t+.012)
    envelope.gain.setValueAtTime(level*.81,t+duration*.52)
    envelope.gain.linearRampToValueAtTime(0,t+duration)
    source.connect(envelope).connect(point).connect(effects)
    track(source,t,duration,offset??random(0,ice.duration-duration*rate))
  }
  function toggle(){
    muted=!muted
    try { localStorage.setItem(key,muted?'1':'0') } catch {}
    if(!muted) wake()
    update()
    if(allowed() && context) ring(random(640,690),.022,0,.92)
  }
  button.onclick=toggle
  function gesture(e){
    if(e.target.closest?.('#speaker,#record')) return
    wake()
    if(e.type==='pointerdown' && e.target===canvas && allowed() && context &&
        document.body.dataset.mode==='idle' && context.currentTime>=nextRing){
      ring(random(730,815),.016,e.clientX/innerWidth*1.4-.7,.76)
      nextRing=context.currentTime+.14
    }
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
    if(context) fade(effects,audible?.16:presence,audible?.04:.12)
  }
  function frame(s,recipe,dt,phase){
    const before=last
    last={x:s.x,y:s.y,z:s.z,zoom:s.zoom,progress:s.progress,seal:s.seal}
    if(!before || !context || !allowed() || !recipe || context.state!=='running') return
    const t=context.currentTime
    const pitch=(472+205*recipe.feather+90*recipe.heart-108*recipe.width)
    const pan=Math.max(-.85,Math.min(.85,s.centerX+.55*s.panX+.32*Math.sin(3*s.z)))
    const advance=s.progress-before.progress
    const speed=Math.hypot(s.x-before.x,s.y-before.y,s.z-before.z,.47*(s.zoom-before.zoom))/dt
    if((phase==='play'||phase==='settle'||!phase) && advance>.0008 && s.progress<1.09){
      if(t>=nextGrain) {
        const force=clamp(advance/dt*.8+s.accent*.65)
        grain(.13+.21*force,.66*Math.sin(s.progress*15+s.z),random(.7,1.05)+.26*s.progress,random(.14,.28))
        nextGrain=t+random(.064,.126)*(1.3-.45*force)
      }
    }
    if(s.seal>.05 && before.seal<=.05){
      grain(.39,pan,random(.74,.92),.54,random(2.81,2.91))
      ring(pitch*random(.976,1.024),.049,pan,3.4)
    }
    if(s.seal>.68 && before.seal<=.68) ring(pitch*random(1.86,2.04),.014,-pan,1.66)
    if(phase || s.progress<1.1 || s.seal>0 || speed<.089) return
    const force=clamp(speed*.56)
    travel+=Math.min(.17,speed*dt)
    if(t>=nextGrain){
      grain(.079+.164*force,pan,.49+force*.38,.29,random(.77,2.64))
      nextGrain=t+random(.09,.17)
    }
    // A rotating edge catches the light at six angles per revolution.
    const facet=p=>Math.floor((p.z+.64*p.x-.43*p.y)*3/Math.PI)
    if(t>=nextRing && (facet(s)!==facet(before) || travel>.78)){
      ring(pitch*random(1.54,2.12),.005+.009*force,pan,random(1.5,2.34))
      travel=0
      nextRing=t+random(.235,.34)
    }
  }
  return {mode,frame,
    prepare(){wake()},
    get drainMs(){
      if(!context) return 0
      const drain=.04+(context.baseLatency||0)+(context.outputLatency||0)
      return lastSound>context.currentTime-drain ? Math.max(80,drain*1000) : 0
    },
    player(){
      wake(true)
      return {context,output,onStop:()=>{
        lastSound=Math.max(lastSound,context.currentTime+.01)
      }}
    },
  }
}
