import { framing } from './projection.js'
import quay from './shaders/quay.glsl?raw'
import traffic from './shaders/traffic.glsl?raw'
import { beacon } from './beacon.js'
import { createRingshine, ringSun } from './ringshine.js'
import shineShader from './shaders/ringshine.glsl?raw'
import { gulls } from './gulls.js'
import birdVertex from './shaders/bird-vertex.glsl?raw'
import birdFragment from './shaders/bird-fragment.glsl?raw'
import { bearing } from './places.js'
import vertex from './shaders/fullscreen.glsl?raw'
import reflection from './shaders/reflection.glsl?raw'
import atmosphere from './shaders/atmosphere.glsl?raw'
import view from './shaders/view.glsl?raw'
import sky from './shaders/sky.glsl?raw'
import sailboat from './shaders/sailboat.glsl?raw'
import landscape from './shaders/landscape.glsl?raw'
import { DEG, ephemeris, sunlight, solarProfile, ringRadius, ringProfile, ringSize, opticalDepth, clamp, mix, smooth } from './astronomy.js'

// Shader compilation can overlap image decoding. Querying the status of
// each shader right after compilation would force the browser to wait.
async function program(gl, fragment, vert = vertex) {
  const parallel = gl.getExtension('KHR_parallel_shader_compile')
  const prog = gl.createProgram()
  const shaders = []
  for (const [type, source] of [[gl.VERTEX_SHADER,vert],[gl.FRAGMENT_SHADER,fragment]]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader,source)
    gl.compileShader(shader)
    gl.attachShader(prog,shader)
    shaders.push(shader)
  }
  gl.linkProgram(prog)
  try {
    while (parallel && !gl.isContextLost() && !gl.getProgramParameter(prog,parallel.COMPLETION_STATUS_KHR)) {
      await new Promise(requestAnimationFrame)
    }
    if (!gl.getProgramParameter(prog,gl.LINK_STATUS)) {
      const details = shaders.map(s=>gl.getShaderInfoLog(s)).filter(Boolean)
      throw Error(details.join('\n') || gl.getProgramInfoLog(prog) || 'Graphics context lost')
    }
    const u = {}
    const count = gl.getProgramParameter(prog,gl.ACTIVE_UNIFORMS)
    for (let i=0;i<count;i++) {
      const {name} = gl.getActiveUniform(prog,i)
      u[name] = gl.getUniformLocation(prog,name)
    }
    return {prog,u}
  } catch (error) {
    gl.deleteProgram(prog)
    throw error
  } finally {
    shaders.forEach(s=>gl.deleteShader(s))
  }
}

function noisePixels() {
  const data = new Uint8Array(256 * 256 * 4)
  let seed = 193641
  for (let i=0; i<data.length; ++i) {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0
    data[i] = seed >>> 24
  }
  return data
}

const SKY_W = 256, SKY_H = 104
const ENV_W = 768, ENV_H = 192

export function createRenderer(canvas, measure = false) {
  const gl = canvas.getContext('webgl2', {
    antialias:false, alpha:false, depth:false, stencil:false, preserveDrawingBuffer:false,
    powerPreference:'high-performance',
  })
  if (!gl) throw Error('This sky needs WebGL 2. Enable hardware acceleration or try a newer browser.')
  const sceneShader = view.replace('#include sky',sky).replace('#include quay',quay).replace('#include ringshine',shineShader).replace('#include landscape',landscape).replace('#include sailboat',sailboat).replace('#include traffic',traffic)
  let standard, air, environment, drawGulls, overpass, overpassJob
  const half = gl.getExtension('EXT_color_buffer_float') != null
  const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE)
  const profile = ringProfile(Math.min(maxTextureSize,ringSize))
  const sunMap = new Uint8Array(profile.length/4)
  const irradiance = createRingshine(profile)
  const tex = new Map()
  function texture(unit, options = {}) {
    const {width=1,height=1,data=null,image,repeatX=false,repeatY=false,mips=false,float=false,mono=false} = options
    gl.activeTexture(gl.TEXTURE0+unit)
    if (!tex.has(unit)) tex.set(unit,gl.createTexture())
    gl.bindTexture(gl.TEXTURE_2D,tex.get(unit))
    const set = (p,v)=>gl.texParameteri(gl.TEXTURE_2D,p,v)
    set(gl.TEXTURE_MIN_FILTER,mips?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR)
    set(gl.TEXTURE_MAG_FILTER,gl.LINEAR)
    set(gl.TEXTURE_WRAP_S,repeatX?gl.REPEAT:gl.CLAMP_TO_EDGE)
    set(gl.TEXTURE_WRAP_T,repeatY?gl.REPEAT:gl.CLAMP_TO_EDGE)
    if (image) gl.texImage2D(gl.TEXTURE_2D,0,mono?gl.R8:gl.RGBA,mono?gl.RED:gl.RGBA,gl.UNSIGNED_BYTE,image)
    else if (mono) gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,width,height,0,gl.RED,gl.UNSIGNED_BYTE,data)
    else gl.texImage2D(gl.TEXTURE_2D,0,float?gl.RGBA16F:gl.RGBA,width,height,0,gl.RGBA,float?gl.HALF_FLOAT:gl.UNSIGNED_BYTE,data)
    if (mips) gl.generateMipmap(gl.TEXTURE_2D)
    return tex.get(unit)
  }

  texture(0,{width:256,height:80,data:opticalDepth()})
  texture(1,{width:profile.length/4,height:1,data:profile,mips:true})
  texture(2,{width:256,height:256,data:noisePixels(),repeatX:true,repeatY:true,mips:true})
  texture(3)
  texture(4)
  texture(6)
  texture(7)
  texture(8)
  texture(9)
  texture(10)
  function target(texture) {
    const fbo = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER,fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0)
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error('Sky framebuffer unavailable')
    gl.bindFramebuffer(gl.FRAMEBUFFER,null)
    return fbo
  }
  const skyFbo = target(texture(5,{width:SKY_W,height:SKY_H,float:half}))
  const reflectionFbo = target(texture(11,{width:ENV_W,height:ENV_H,repeatX:true,mips:true}))
  function bindScene(pass) {
    gl.useProgram(pass.prog)
    const samplers = {bands:1,grain:2,clouds:3,land:4,skyView:5,lightMap:6,lastScene:7,starlight:8,relief:10,reflectedSky:11}
    for(const [name,n] of Object.entries(samplers)) {
      if(pass.u[name]) gl.uniform1i(pass.u[name],n)
    }
  }
  async function preparePrograms() {
    const passes = await Promise.all([
      program(gl,sceneShader), program(gl,atmosphere),
      program(gl,reflection.replace('#include sky',sky)), program(gl,birdFragment,birdVertex),
      // Link alongside image decoding. A cold compile during the first
      // switch to Johannesburg can drop several frames on Metal. Keep
      // the other scenes available if this optional program fails.
      prepareBridge().catch(()=>null),
    ])
    standard = passes[0]
    air = passes[1]
    environment = passes[2]
    drawGulls = gulls(gl,passes[3])
    gl.useProgram(air.prog)
    gl.uniform1i(air.u.transmittance,0)
    gl.uniform1i(air.u.solarTransmission,9)
    bindScene(standard)
    bindScene(environment)
  }
  // Share the program between startup, direct links and later visits.
  // Separating it keeps traffic out of the water shader's register budget.
  function prepareBridge() {
    if (!overpassJob) {
      const source = sceneShader.replace('#version 300 es','#version 300 es\n#define BRIDGE')
      overpassJob = program(gl,source).then(pass=>{
        overpass = pass
        bindScene(overpass)
      }).catch(error=>{
        overpassJob = null
        throw error
      })
    }
    return overpassJob
  }
  let reflected = {}
  let currentHeight = Infinity, request = 0, dissolveStart = null
  let profileDeclination = Infinity, previousCast = 0, lastX = Infinity, lastPole = Infinity

  async function photo(path) {
    const response = await fetch(import.meta.env.BASE_URL+path)
    if (!response.ok) throw Error('Could not load '+path)
    const blob = await response.blob()
    return createImageBitmap(blob,{premultiplyAlpha:'none',colorSpaceConversion:'none',
      ...(maxTextureSize<4096?{resizeWidth:maxTextureSize}:{})})
  }
  async function loadSky() {
    const [image,stars] = await Promise.all([photo('clouds.webp'),photo('starlight.webp')])
    texture(3,{image,mips:true,repeatX:true})
    image.close()
    texture(8,{image:stars,mips:true,mono:true,repeatX:true})
    stars.close()
  }
  async function loadSite(site,remember,valid = ()=>true) {
    const id = ++request
    const results = await Promise.allSettled([
      site.left ? photo('land/'+site.id+'.webp') : null,
      site.id==='venice' || site.id==='bridge' ? photo('land/'+site.id+'-light.webp') : null,
      site.left ? photo('land/'+site.id+'-surface.webp') : null,
      site.id==='bridge' ? prepareBridge() : null,
    ])
    const [image,lights,relief] = results.map(r=>r.value)
    try {
      if (request!==id || gl.isContextLost() || !valid()) return false
      const failed = results.find(r=>r.status==='rejected')
      if (failed) throw failed.reason
      if (remember) {
        // A single GPU-side snapshot is cheaper than keeping two landscapes
        // live. Only allocate the full-size texture during the dissolve.
        remember()
        gl.activeTexture(gl.TEXTURE7)
        gl.copyTexImage2D(gl.TEXTURE_2D,0,gl.RGB,0,0,canvas.width,canvas.height,0)
        dissolveStart = performance.now()
      } else if (dissolveStart!==null) {
        texture(7)
        dissolveStart = null
      }
      count = 0
      texture(4,image?{image,mips:true}:undefined)
      texture(6,lights?{image:lights,mips:true}:undefined)
      texture(10,relief?{image:relief}:undefined)
      return true
    } finally {
      image?.close()
      lights?.close()
      relief?.close()
    }
  }

  // Most recent drops first. A held drag leaves a short wake instead of
  // submitting a new wave on every coalesced pointer event.
  const drops = new Float32Array(5*3)
  let count = 0
  function splash([x,z],seconds) {
    if (count && seconds-drops[2]<.085) return
    drops.copyWithin(3,0,12)
    drops.set([x,z,seconds])
    count = Math.min(count+1,5)
  }

  const timer = measure && gl.getExtension('EXT_disjoint_timer_query_webgl2')
  const pending = [], gpuTimes = []
  function startSample() {
    if (!timer) return null
    while (pending.length && gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)) {
      const q = pending.shift()
      if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) gpuTimes.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6)
      gl.deleteQuery(q)
    }
    if (pending.length > 6) return null
    const query = gl.createQuery()
    gl.beginQuery(timer.TIME_ELAPSED_EXT,query)
    return query
  }
  function draw(state,seconds) {
    const {latitude,hour,day,site,ringAmount,pan,pitch,zoom} = state
    const ephem = ephemeris(latitude,hour,day,Math.sign(site.lat) || 1)
    const {sun,pole,rotation} = ephem
    const source = ringSun(ephem)
    const arcGain = site.left ? (1-smooth(-.162,-.008,sun[1]))*ringAmount : 0
    const light = arcGain>0 ? irradiance(ephem,source) : null
    const cast = ephem.declination*pole[1] < 0 && sun[1]>-.18 ? ringAmount : 0
    if (cast && profileDeclination!==ephem.declination) {
      solarProfile(ephem.declination,profile,sunMap)
      texture(9,{width:sunMap.length,data:sunMap,mono:true,mips:true})
      profileDeclination = ephem.declination
    }
    const transmission = cast ? mix(1,sunlight(ephem,sunMap),ringAmount) : 1
    const query = startSample()
    if (Math.abs(currentHeight-sun[1]) > .00001 || previousCast!==cast ||
        (cast>0 && (sun[0]!==lastX || lastPole!==pole[1]))) {
      gl.useProgram(air.prog)
      gl.uniform3fv(air.u.sun,sun)
      gl.uniform3fv(air.u.pole,pole)
      gl.uniform1f(air.u.castShadow,cast)
      previousCast = cast
      lastX = sun[0]
      lastPole = pole[1]
      gl.bindFramebuffer(gl.FRAMEBUFFER,skyFbo)
      gl.viewport(0,0,SKY_W,SKY_H)
      gl.drawArrays(gl.TRIANGLES,0,3)
      gl.bindFramebuffer(gl.FRAMEBUFFER,null)
      currentHeight = sun[1]
    }
    function useSky(pass) {
      const {u,prog} = pass
      gl.useProgram(prog)
      gl.uniform3fv(u.sun,sun)
      gl.uniform3fv(u.pole,pole)
      gl.uniform3f(u.starRot,Math.cos(rotation),Math.sin(rotation),Math.sign(site.lat))
      gl.uniform2f(u.ringSun,source.front,source.strength)
      gl.uniform1f(u.illumination,transmission)
      gl.uniform1f(u.castShadow,cast)
      gl.uniform1f(u.ringAmount,ringAmount)
      gl.uniform1f(u.seconds,seconds)
      gl.uniform1i(u.site,site.index)
      gl.uniform2f(u.cloudOffset,site.cirrus??site.cloud,site.cloud)
    }

    // The blurred environment doesn't depend on camera pose. Only update it
    // for a changed sky or when the slow cloud motion becomes perceptible.
    if (site.id!=='cape' && (reflected.hour!==hour || reflected.day!==day ||
        reflected.site!==site || reflected.latitude!==latitude ||
        reflected.ringAmount!==ringAmount || Math.abs(seconds-reflected.seconds)>.135)) {
      useSky(environment)
      gl.bindFramebuffer(gl.FRAMEBUFFER,reflectionFbo)
      gl.viewport(0,0,ENV_W,ENV_H)
      gl.drawArrays(gl.TRIANGLES,0,3)
      gl.bindFramebuffer(gl.FRAMEBUFFER,null)
      gl.activeTexture(gl.TEXTURE11)
      gl.generateMipmap(gl.TEXTURE_2D)
      reflected = {site,hour,day,latitude,seconds,ringAmount}
    }
    const main = site.id==='bridge' ? overpass : standard
    useSky(main)
    const {width,height} = canvas
    gl.viewport(0,0,width,height)
    const {fx,fy,maxPan,minPitch,maxPitch} = framing(width,height,zoom)
    const elevation = clamp(pitch,minPitch,maxPitch)
    const photoYaw = bearing(site,latitude) * DEG
    const yaw = photoYaw + (site.left ? clamp(pan,-maxPan,maxPan) : pan) * DEG
    const shift = clamp(elevation,-7,15)
    const tilt = (elevation-shift)*DEG
    const u = main.u
    let dissolve = 0
    if (dissolveStart!==null) {
      dissolve = 1-smooth(0,490,performance.now()-dissolveStart)
      if (!dissolve) {
        texture(7)
        dissolveStart = null
      }
    }
    if (main===standard) {
      while (count && seconds-drops[count*3-1]>1.9) count--
      gl.uniform1i(u.dropCount,count)
      if (count) gl.uniform3fv(u['drops[0]'],drops)
    }
    gl.uniform1f(u.dissolve,dissolve)
    gl.uniform2f(u.viewport,fx,fy)
    gl.uniform4f(u.aim,Math.cos(yaw),Math.sin(yaw),Math.cos(photoYaw),Math.sin(photoYaw))
    gl.uniform2f(u.tilt,Math.cos(tilt),Math.sin(tilt))
    gl.uniform1f(u.lens,Math.tan(shift*DEG))
    gl.uniform1f(u.arcGain,arcGain)
    if (light) {
      gl.uniform3fv(u['arcEnergy[0]'],light.energy)
      gl.uniform3fv(u['arcDirection[0]'],light.direction)
    }
    gl.uniform1f(u.left,site.left)
    if (site.id==='bridge') gl.uniform1f(u.nightHour,hour<12?hour+24:hour)
    if (site.id==='cape' && sun[1]<.076) {
      const beam = beacon(seconds,yaw-photoYaw,elevation)
      gl.uniform4fv(u.beaconAxis,beam.projection)
      gl.uniform4fv(u.beaconOptics,beam.optics)
    }
    if (site.id==='ocean') {
      const vessel = photoYaw+.038+.053*Math.sin(seconds*.038)
      const heave = .12*Math.sin(1.47*seconds)+.046*Math.cos(2.26*seconds)
      const heel = .054*Math.cos(1.09*seconds)+.022*Math.sin(1.53*seconds)
      gl.uniform4f(u.vessel,Math.sin(vessel),Math.cos(vessel),heave,heel)
      gl.uniform1f(u.pixelMetres,143*.72*fy/height)
    }
    gl.drawArrays(gl.TRIANGLES,0,3)
    if (site.id==='venice') drawGulls(seconds,{
      sunHeight:sun[1], opacity:1-dissolve, yaw:yaw-photoYaw, tilt,
      lens:Math.tan(shift*DEG), fx, fy, width, height,
    })
    if (query) {
      gl.endQuery(timer.TIME_ELAPSED_EXT)
      pending.push(query)
    }
    return {
      transmission, altitude:Math.asin(sun[1])/DEG,
      ringFront:source.front,
      ringshine:light ? arcGain*(light.energy[1]+light.energy[4]+light.energy[7]) : 0,
      solarRadius:cast ? ringRadius(sun,pole) : Infinity,
    }
  }

  return {draw,splash,preparePrograms,loadSky,loadSite,gpuTimes,gl,half}
}
