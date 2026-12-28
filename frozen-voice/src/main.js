import './style.css'
import {createFrost} from './frost.js'
import {createStage} from './stage.js'
import {study} from './crystal.js'
import {decodeRecipe,encodeRecipe} from './recipe.js'
import {example, samples, microphone, openClip, previewPlayer} from './listen.js'

const $=id=>document.getElementById(id)
const record=$('record'), play=$('play'),info=$('info')
const frost=createFrost($('speaker'),$('world'))
const meter=$('levels')
const levels=new Float32Array(31)
let meterTime=0
function drawMeter(amplitude) {
  levels.copyWithin(0,1)
  levels[levels.length-1]=amplitude
  // Use one stroke for the entire history to avoid compositing 31 transforms.
  let path=''
  for(let i=0;i<levels.length;i++){
    const h=Math.round(1+11*levels[i])
    path+='M'+(2+i*5)+' '+(13-h)+'v'+(h*2)
  }
  meter.setAttribute('d',path)
}

let stage,current,session,recorder,toastTimer,mode='boot',saving=false
let selected=0,personal=null
const clamp=x=>Math.max(0,Math.min(1,x))
const cubic=t=>1-(1-t)**3

function notify(text,ms=3800){
  clearTimeout(toastTimer)
  $('status').textContent=text
  if(ms) toastTimer=setTimeout(()=>$('status').textContent='',ms)
}

function enter(next){
  mode=next
  frost.mode(next,next==='playing' && session?.audible)
  document.body.dataset.mode=mode
  stage?.wake()
  const idle=mode==='idle'
  const live=mode==='listening', asking=mode==='asking'
  $('listening').hidden=!live
  $('action').textContent=live?'Finish':asking?'Cancel':'Freeze my voice'
  $('seal').hidden=!live
  $('mic').toggleAttribute('hidden',live)
  record.disabled=!idle&&!live&&!asking
  play.disabled=!idle&&mode!=='playing'
  play.setAttribute('aria-label',mode==='playing'?'Stop playback':current?.sample!==undefined?'Play voice sample':'Replay crystal growth')
  $('next').disabled=!idle
  $('about').disabled=!idle
  $('open').disabled=!idle
  $('save').disabled=!idle||saving
  $('share').disabled=!idle
}

function show(item) {
  stage.trace(null)
  current=item
  if(item.sample!==undefined) selected=item.sample
  else personal=item
  $('next').title=personal && item.sample===samples.length-1?'Return to your crystal':'Next voice sample'
  $('next').setAttribute('aria-label',$('next').title)
  stage.setRecipe(item.recipe)
  stage.grow(1.25,0,true)
  document.body.dataset.private=String(item.sample===undefined)
  $('kind').textContent=item.sample===undefined?'Crystal':'Sample voice'
  $('title').textContent=item.label
  enter('idle')
}

function fromSample(index,clip){
  return {...clip,sample:index,label:samples[index].label}
}

function cancel(){
  recorder?.cancel()
  recorder=null
  session?.player?.close()
  session=null
  if(current) show(current)
}

function problem(message){
  cancel()
  notify(message,5600)
}

function form(item,from){
  stage.trace(null)
  session={phase:'settle',elapsed:0,item,from}
  stage.setRecipe(item.recipe)
  enter('forming')
}

function onFrame(dt){
  const job=session
  if(!job || job.phase==='load') return
  const time=job.elapsed+=dt
  if(job.phase==='shrink'){
    const t=clamp(time/.34)
    stage.grow(.035+(job.from-.035)*(1-cubic(t)),0,true)
    if(t<1) return
    stage.setRecipe(job.item.recipe)
    job.phase='play'
    job.elapsed=0
    job.player?.play(job.item).catch(()=>{
      if(job===session) notify('Audio playback is off. You can still watch the crystal grow.')
    })
  } else if(job.phase==='play') {
    const {seconds,path}=job.item
    // For samples, follow the hardware audio clock even if the display
    // skips a frame. Silent personal replays use their original rhythm.
    const clock=job.player?.elapsed
    const synced=clock!=null && time-clock<.35
    const elapsed=synced ? clock : time
    const f=clamp(elapsed/Math.max(synced ? .35 : .9,seconds??2.65))
    const at=path?Math.min(path.length-1,Math.floor(f*path.length)):0
    if(path) stage.trace(path,at+1)
    const entry=path?.[at]
    const progress=.035+.86*(entry?.progress??f)
    stage.grow(progress,entry?.level??0)
    if(f>=1) {
      job.player?.close()
      form(job.item,stage.state.progress)
    }
  } else if(job.phase==='settle') {
    // The last branches finish first. A reflection then crosses the frozen
    // surface from nucleus to tips and holds before the controls return.
    const duration=.29+.58*(1-job.from)
    const t=clamp(time/duration)
    const sweep=clamp((time-duration*.45)/.62)
    const growth=job.from+(1.24-job.from)*(1-(1-t)**1.84)
    stage.grow(growth,0,true,sweep)
    if(time>=duration*.45+.89){
      session=null
      show(job.item)
    }
  } else if(job.phase==='live') {
    if(time<.29) {
      stage.grow(.053+(job.from-.053)*(1-cubic(time/.29)),job.amplitude,true)
    } else {
      if(job.growth?.recipe) stage.setRecipe(job.growth.recipe)
      const seed=.055+.013*Math.sin(time*4)
      const g=job.growth
      if(g?.recipe){
        // A syllable can lead the next tier by a fraction of a branch. The
        // live front never retreats, even if the speaker takes a breath.
        const tail=clamp((g.seen-g.lastSound-5)/48)
        const lead=.042*stage.state.accent+.014*job.amplitude+.068*tail
        job.head=Math.max(job.head??0,Math.min(.986,g.progress+lead))
      }
      stage.grow(job.head??seed,job.amplitude)
    }
    meterTime+=dt
    if(meterTime>.036) {
      meterTime=0
      drawMeter(job.amplitude)
    }
  }
}

async function startClip(getItem,sound=false) {
  if(mode!=='idle') return
  notify('')
  const job=session={phase:'load',elapsed:0,audible:sound}
  enter('playing')
  try {
    if(sound) job.player=previewPlayer(frost.player())
    const [item]=await Promise.all([getItem(),frost.ready()])
    if(job!==session) return
    stage.reset()
    job.from=stage.state.progress
    job.item=item
    job.phase='shrink'
    $('title').textContent=item.label
    $('kind').textContent=item.sample!==undefined?'Playing':'Growing'
  } catch(e) {
    if(job===session) problem(e.name==='Error'?e.message:'Couldn’t open this clip. Try another one.')
  }
}

function playSample(index){
  return startClip(async()=>fromSample(index,await example(index)),true)
}

function startRecording() {
  notify('')
  frost.prepare()
  enter('asking')
  recorder=microphone({
    drainMs:frost.drainMs,
    onOpen(){
      levels.fill(0)
      drawMeter(0)
      $('prompt').textContent=''
      stage.reset()
      session={phase:'live',elapsed:0,amplitude:0,from:stage.state.progress}
      enter('listening')
    },
    onSound(growth,amplitude,elapsed,frames){
      if(session?.phase!=='live') return
      stage.trace(frames,frames.length,growth.floor)
      session.amplitude=amplitude
      session.growth=growth
      // Leave space for the sound itself. Only prompt if we hear silence.
      const prompt=growth.active.length>4 || elapsed<.7 ? ''
        : elapsed>3.5?'Try a little closer':'Say a name'
      if($('prompt').textContent!==prompt) $('prompt').textContent=prompt
    },
    onFinish(recipe,motion){
      recorder=null
      const from=Math.min(1,stage.state.progress)
      form({label:'Your voice',recipe,...motion},from)
    },
    onError(message){ recorder=null;problem(message) },
  })
}

function inspect(close){
  document.body.dataset.inspect=String(close)
  if(!close && document.activeElement===$('leave')) $('world').focus({preventScroll:true})
  $('leave').hidden=!close
  for(const node of document.querySelectorAll('header,footer')) node.inert=close
}
$('leave').onclick=()=>stage.reset()
play.onclick=()=>{
  if(mode==='playing') return cancel()
  if(current.sample!==undefined) playSample(current.sample)
  else startClip(()=>current)
}
$('next').onclick=()=>{
  if(personal && current.sample===samples.length-1) startClip(()=>personal)
  else playSample(current.sample===undefined?0:(selected+1)%samples.length)
}
$('try').onclick=()=>{info.close();playSample(current.sample??0)}
record.onclick=()=>{
  if(mode==='asking') return cancel()
  if(mode==='listening') return recorder?.stop()
  if(mode==='idle') startRecording()
}
$('about').onclick=()=>info.showModal()
for(const dialog of document.querySelectorAll('dialog')){
  dialog.addEventListener('click',e=>{
    if(e.target!==dialog) return
    const r=dialog.getBoundingClientRect()
    if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) dialog.close()
  })
}
window.addEventListener('keydown',e=>{
  if(e.key==='Escape' && !document.querySelector('dialog[open]') && session?.phase!=='settle'){
    if(!$('leave').hidden) return stage.reset()
    if(session || recorder) cancel()
    notify('')
  }
})
function openFile(file) {
  if(!file || mode!=='idle') return
  startClip(async()=>{
    const clip=await openClip(file)
    return {...clip,label:'Voice note'}
  })
}
$('open').onclick=()=>$('file').click()
$('file').onchange=e=>{openFile(e.target.files[0]);e.target.value=''}
window.addEventListener('dragover',e=>{
  if(!e.dataTransfer.types.includes('Files')) return
  e.preventDefault()
  if(mode==='idle') $('drop').hidden=false
})
window.addEventListener('dragleave',e=>{if(!e.relatedTarget) $('drop').hidden=true})
window.addEventListener('drop',e=>{
  e.preventDefault()
  $('drop').hidden=true
  openFile(e.dataTransfer.files[0])
})

$('save').onclick=async()=>{
  if(!current || saving) return
  saving=true
  $('save').disabled=true
  const filename='Frozen Voice '+current.recipe.seed.toString(16).padStart(8,'0')+'.png'
  try {
    const png=await stage.exportPNG()
    const url=URL.createObjectURL(png)
    const a=document.createElement('a')
    a.href=url
    a.download=filename
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(()=>URL.revokeObjectURL(url),30000)
  } catch {
    notify('Couldn’t make the image. Try sharing a link instead.')
  } finally {
    saving=false
    $('save').disabled=mode!=='idle'
  }
}

$('share').onclick=async()=>{
  const url=new URL(location.href)
  url.search=''
  url.hash=encodeRecipe(current.recipe)
  if(navigator.share && matchMedia('(pointer:coarse)').matches) {
    try {await navigator.share({title:'Frozen Voice',text:'A voice, frozen.',url:url.href});return}
    catch(e){if(e.name==='AbortError') return}
  }
  try {
    await navigator.clipboard.writeText(url.href)
    notify('Crystal link copied. Only the shape is shared.')
  } catch {
    $('address').value=url.href
    $('link').showModal()
    $('address').select()
  }
}

function hidden() {
  if(mode==='asking' || mode==='listening' || mode==='playing') cancel()
}
function hashChanged(){
  const recipe=decodeRecipe(location.hash.slice(1))
  if(recipe) {
    cancel()
    notify('')
    stage.reset()
    show({label:'Shared with you',recipe})
    stage.reveal(true)
  }
}

async function start() {
  enter('boot')
  // Load local sound while the driver compiles the shaders.
  const sample=location.hash?null:example(0).catch(()=>null)
  try {
    stage=await createStage($('world'),{
      onFrame,onMotion:(state,branches,dt)=>frost.frame(state,branches,dt,session?.phase),onHidden:hidden,canInspect:()=>mode==='idle',onInspect:inspect,
      onGift:visible=>document.body.toggleAttribute('data-gift',visible),
      onLost(){
        hidden()
        enter('recovering')
        notify('Restoring the ice…',0)
      },
      onRestore(error){
        if(error) {
          $('share').disabled=!current
          notify('Couldn’t restore the ice. Keep a link, then reload.',0)
          return
        }
        enter(session?.phase==='settle'?'forming':'idle')
        notify('')
      },
    })
  } catch(e) {
    console.error(e)
    notify('Frozen Voice needs WebGL 2. Try a browser with hardware acceleration.',0)
    return
  }
  window.addEventListener('hashchange',hashChanged)
  const shared=decodeRecipe(location.hash.slice(1))
  if(shared) show({label:'Shared with you',recipe:shared})
  else {
    try {
      const first=await (sample??example(0))
      if(!first) throw Error('Missing opening sample')
      if(!current) show(fromSample(0,first))
    } catch {
      const backup={...study,notes:study.notes.map(x=>Math.round(x*255)/255),
        tone:study.notes.map(()=>.4),air:study.notes.map(()=>.6)}
      show({label:'Frost',recipe:decodeRecipe(encodeRecipe(backup))})
      notify('Samples couldn’t load. Try your microphone or a voice note.')
    }
    if(location.hash) notify('That crystal link is incomplete. Here’s a sample.')
  }
  if(mode==='idle') stage.reveal(Boolean(shared))
  if(import.meta.env.DEV) window.lab={
    get scene(){return stage.scene},get state(){return stage.state},get current(){return current},
    get mode(){return mode},study,stage,example,freeze(){stage.pause()},
  }
}
start()
