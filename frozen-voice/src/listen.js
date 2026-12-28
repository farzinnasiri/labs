import captureURL from './capture-worklet.js?url&no-inline'
import { VoiceAnalysis, analysePCM, STEP } from './sound.js'
import { phrase, sampleGain, inputLevel } from './playback.js'
import { Growth, MAX_SECONDS, MIN_FRAMES, toRecipe } from './recipe.js'

export const samples=[
  {id:'love',label:'“I love you”'},
  {id:'hello',label:'“Hello”'},
  {id:'laugh',label:'Laughter'},
]
const cache=new Map()
const silent='I couldn’t hear a voice. Try speaking a little closer.'

// Decode samples and imports in the same fixed-rate offline context, so
// hardware playback rates do not change the derived geometry.
async function decode(bytes,keepAudio) {
  const offline=new OfflineAudioContext(1,1,24000)
  const buffer=await offline.decodeAudioData(bytes)
  const size=Math.min(buffer.length,MAX_SECONDS*buffer.sampleRate)
  const pcm=new Float32Array(size)
  for(let n=0;n<buffer.numberOfChannels;n++) {
    const channel=buffer.getChannelData(n)
    for(let i=0;i<size;i++) pcm[i]+=channel[i]/buffer.numberOfChannels
  }
  const frames=analysePCM(pcm,buffer.sampleRate)
  const recipe=toRecipe(frames)
  if(!recipe) throw Error(silent)
  const motion=phrase(frames)
  if(keepAudio) motion.gain=sampleGain(buffer,motion)
  return {recipe,...motion,audio:keepAudio?buffer:null}
}

export async function example(index) {
  const sample=samples[index]
  if(!cache.has(index)){
    const request=fetch(import.meta.env.BASE_URL+'voices/'+sample.id+'.mp3')
      .then(response=>{
        if(!response.ok) throw Error('This example couldn’t load.')
        return response.arrayBuffer()
      }).then(bytes=>decode(bytes,true))
    cache.set(index,request)
    request.catch(()=>cache.delete(index))
  }
  return cache.get(index)
}

export async function openClip(file) {
  if(file.size>8*1024*1024) throw Error('Choose a shorter clip, up to 8 MB.')
  try{
    return await decode(await file.arrayBuffer(),false)
  } catch(e) {
    if(e.message===silent) throw e
    throw Error('Try a different audio file, like an MP3 or a WAV.')
  }
}

export function previewPlayer({context,output,onStop,lead}) {
  const ready=context.resume()
  let source,gain,start,closed=false
  return {
    get elapsed(){return start===undefined?null:Math.max(0,context.currentTime-start-lead())},
    async play(clip) {
      await ready
      if(closed || context.state==='closed') return
      source=context.createBufferSource()
      gain=context.createGain()
      start=context.currentTime
      gain.gain.setValueAtTime(0,start)
      gain.gain.linearRampToValueAtTime(clip.gain,start+.008)
      gain.gain.setValueAtTime(clip.gain,start+clip.seconds-.016)
      gain.gain.linearRampToValueAtTime(0,start+clip.seconds)
      source.buffer=clip.audio
      source.connect(gain).connect(output)
      source.start(start,clip.offset,clip.seconds)
    },
    close(){
      closed=true
      if(!source) return
      const t=context.currentTime
      gain.gain.cancelScheduledValues(t)
      gain.gain.setValueAtTime(gain.gain.value,t)
      gain.gain.linearRampToValueAtTime(0,t+.009)
      source.stop(t+.01)
      onStop()
    },
  }
}

export function microphone({drainMs=0,onOpen,onSound,onFinish,onError}) {
  let stream,context,source,worklet,analysis,finishing=false,closed=false,timeout,watchdog
  const growth=new Growth()
  function release(){
    closed=true
    clearTimeout(timeout)
    clearTimeout(watchdog)
    source?.disconnect()
    worklet?.disconnect()
    worklet?.port.close()
    stream?.getTracks().forEach(track=>track.stop())
    if(context && context.state!=='closed') context.close()
  }
  function finish(){
    if(closed) return
    const recipe=growth.finish()
    release()
    if(recipe) onFinish(recipe,phrase(analysis.frames))
    else onError(silent)
  }
  function stop(){
    if(closed || finishing) return
    finishing=true
    if(!worklet) return finish()
    worklet.port.postMessage('finish')
    timeout=setTimeout(finish,140)
  }
  async function start(){
    if(!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) {
      throw Error('The microphone needs a secure browser. Try a sample or open audio.')
    }
    // Where supported, run the analysis graph against a silent sink. It
    // stays separate from the effects and example playback graph.
    try {context=new AudioContext({sinkId:{type:'none'}})}
    catch {context=new AudioContext()}
    const resumed=context.resume()
    // Let the output envelope and device buffer empty before capture.
    if(drainMs) await new Promise(resolve=>setTimeout(resolve,drainMs))
    if(closed) return
    stream=await navigator.mediaDevices.getUserMedia({video:false,audio:{
      channelCount:1,noiseSuppression:true,echoCancellation:true,autoGainControl:false,
    }})
    if(closed) return release()
    await resumed
    await context.audioWorklet.addModule(captureURL)
    if(closed) return release()
    analysis=new VoiceAnalysis(context.sampleRate)
    source=context.createMediaStreamSource(stream)
    worklet=new AudioWorkletNode(context,'voice-capture',{processorOptions:{seconds:MAX_SECONDS}})
    worklet.port.onmessage=({data})=>{
      if(closed) return
      if(data==='end') return finish()
      const previous=analysis.frames.length
      const frames=analysis.push(data)
      if(!frames.length || frames.length===previous) return
      growth.update(frames)
      const elapsed=frames.length*STEP
      onSound(growth,inputLevel(frames.at(-1),growth.floor),elapsed,frames)
      if(growth.active.length>=MIN_FRAMES && (growth.seen-growth.lastSound)*STEP>1.08) stop()
    }
    worklet.onprocessorerror=stop
    stream.getAudioTracks()[0].addEventListener('ended',stop,{once:true})
    // The processor writes no output. Connecting the silent output keeps the
    // audio graph active without routing the microphone back to the speakers.
    source.connect(worklet).connect(context.destination)
    watchdog=setTimeout(stop,1000*(MAX_SECONDS+1))
    onOpen()
  }
  start().catch(error=>{
    if(closed) return
    release()
    if(error.name==='NotAllowedError') onError('Microphone off. Play a sample or open an audio file.')
    else if(error.name==='NotFoundError') onError('No microphone found. Try a sample or open audio.')
    else onError(error.name==='Error'?error.message:'Couldn’t open the microphone. Try a sample or open audio.')
  })
  return {stop,cancel:release}
}
