import { clamp, smooth, wrap, horizonLatitude } from './astronomy.js'
import { places } from './places.js'

const $ = id => document.getElementById(id)
const pad = n => String(n).padStart(2,'0')
const timeLabel = minute => pad(Math.floor(minute/60)) + ':' + pad(Math.floor(minute%60))
const formatAngle = n => Math.abs(n).toFixed(1) + '°' + (Math.abs(n)<.05?'':n<0?' S':' N')
const dateLabel = day => new Date(Date.UTC(2025,0,Math.round(day))).toLocaleDateString('en-GB',{
  day:'numeric', month:'long', timeZone:'UTC',
})
const quarterDays = [80,172,266,355]
function season(day,lat) {
  const phase = quarterDays.filter(d=>d<=day).length
  return ['Winter','Spring','Summer','Autumn'][(phase+(lat<0?2:0))%4]
}

// The clock is an accessible range input. Its markings are painted at
// device resolution, independent of the 3D viewport's dynamic render scale.
function makeDial() {
  const canvas = $('dial'), ctx = canvas.getContext('2d')
  const hours = $('hours'), output = $('time'), guide = $('guide')
  let width, height, dpr, guideEnd, last = ''
  let oldMinute = -1
  function resize() {
    dpr = Math.min(3,devicePixelRatio)
    width = canvas.clientWidth
    height = canvas.clientHeight
    // Measure the optional hint only on resize or after the fonts load.
    // The moving time label always takes priority on a short dial.
    guideEnd = guide.offsetLeft + guide.offsetWidth + 12
    canvas.width = width*dpr
    canvas.height = height*dpr
    ctx.setTransform(dpr,0,0,dpr,0,0)
    last = ''
  }
  new ResizeObserver(resize).observe(canvas)
  document.fonts.ready.then(resize)
  window.addEventListener('resize',resize)
  function draw(hour,visible) {
    if (!width || !height) return
    const minute = Math.floor(wrap(hour*60+1e-8,1440))
    if (oldMinute !== minute) {
      const label = timeLabel(minute)
      output.textContent = label
      hours.value = minute
      hours.setAttribute('aria-valuetext',label)
      oldMinute = minute
    }
    // Keep the accessible value and gesture readout current, but stop
    // drawing the ruler once the controls have faded completely.
    if (!visible) return
    const offset = (width-18)*hour/24+9
    const key = minute + '/' + Math.round(offset*dpr*2)
    if (key === last) return
    last = key
    const labelX = clamp(offset-24,0,width-49)
    output.style.transform = 'translateX('+labelX+'px)'
    if (!guide.hidden) guide.style.visibility = labelX<guideEnd?'hidden':''
    ctx.clearRect(0,0,width,height)
    const y = height-22
    ctx.textAlign = 'center'
    ctx.font = '480 10px Inter, sans-serif'
    const steps = width < 360 ? 48 : 96
    const inc = steps/24
    for (let i=0; i<=steps; i++) {
      const x = 9+(width-18)*i/steps
      const major = i%(inc*3)===0
      const label = i%(width<415?inc*6:inc*3)===0
      const h = major?15:i%inc===0?10:5
      const distance = Math.abs(x-offset)
      if (distance > 3) {
        ctx.fillStyle = major?'#fff9eede':h===10?'#fff9ee99':'#fff9ee73'
        ctx.fillRect(Math.round(x*dpr)/dpr,y-h,1,h)
      }
      if (label) {
        ctx.fillStyle = '#fff9eeb8'
        ctx.fillText(pad(i/inc),x,height-4)
      }
    }
    ctx.fillStyle = '#ffd89a'
    ctx.fillRect(offset-1,24,2,y-22)
    ctx.beginPath()
    ctx.arc(offset,26,2.7,0,2*Math.PI)
    ctx.fill()
  }
  return {draw,resize}
}

function bindClock(onTime) {
  const input = $('hours')
  let held = null
  const seek = () => onTime(24*held.fraction)
  input.addEventListener('pointerdown',e=>{
    if (!e.isPrimary || e.button !== 0) return
    e.preventDefault()
    input.setPointerCapture(e.pointerId)
    const rect = input.getBoundingClientRect()
    const width = rect.width-18
    const fraction = clamp((e.clientX-rect.left-9)/width,0,1439/1440)
    held = {id:e.pointerId,x:e.clientX,y:e.clientY,width,fraction}
    seek()
  })
  input.addEventListener('pointermove',e=>{
    if (held?.id!==e.pointerId) return
    // Move above the dial for finer control. Integrating horizontal travel
    // keeps the time fixed as the finger moves between sensitivities.
    const gain = 1-.875*smooth(23,105,held.y-e.clientY)
    held.fraction = clamp(held.fraction + gain*(e.clientX-held.x)/held.width,0,1439/1440)
    held.x = e.clientX
    seek()
  })
  input.addEventListener('lostpointercapture',()=>{held=null})
  input.addEventListener('input',()=>{if(!held) onTime(+input.value/60)})
  input.addEventListener('wheel',e=>{
    e.preventDefault()
    onTime(wrap(+input.value/60 + e.deltaY/720,24))
  },{passive:false})
}

export function controls(state,actions,quiet=false) {
  const ui = $('interface')
  const play = $('play')
  const panels = ['place','date','about']
  const locationButtons = []
  const seasonButtons = []
  let panel, hidden = false, previous = {}
  let playing = false
  ui.hidden = false
  const dial = makeDial()
  const guide = $('guide'), glimpse = $('glimpse')
  let idleTimer, held = false, dragging = null
  let keyboard = false, wokeAt = -Infinity
  let dialVisible = !quiet
  ui.classList.toggle('idle',quiet)
  ui.addEventListener('transitionend',event=>{
    if (event.target===ui && event.propertyName==='opacity') {
      dialVisible = +getComputedStyle(ui).opacity!==0
    }
  })
  function wake() {
    clearTimeout(idleTimer)
    if (hidden || dragging) return
    dialVisible = true
    if (ui.classList.contains('idle')) wokeAt = performance.now()
    ui.classList.remove('idle')
    if (held || panel || (keyboard && ui.contains(document.activeElement))) return
    idleTimer = setTimeout(()=>{
      ui.classList.add('idle')
      guide.hidden = true
    }, playing ? 1700 : 4200)
  }
  function gesture(kind) {
    dragging = kind
    clearTimeout(idleTimer)
    guide.hidden = true
    ui.classList.toggle('exploring', !!kind)
    glimpse.classList.toggle('visible',(kind==='time' || kind==='latitude') && !hidden)
    if (!kind && !hidden) ui.classList.add('idle')
  }
  // An idle interface remains keyboard reachable. Explicitly hiding the
  // interface for a recording also hides the time readout during a drag.
  window.addEventListener('pointermove',e=>{
    if (e.pointerType==='mouse' && !e.buttons) wake()
  })
  window.addEventListener('pointerdown',e=>{
    keyboard = false
    if (!ui.classList.contains('idle')) guide.hidden = true
    if (ui.contains(e.target)) {
      held = true
      clearTimeout(idleTimer)
    }
  })
  for (const type of ['pointerup','pointercancel']) window.addEventListener(type,()=>{
    if (held) { held=false;wake() }
  })
  ui.addEventListener('focusin',wake)
  ui.addEventListener('focusout',()=>queueMicrotask(wake))
  window.addEventListener('keydown',()=>{
    keyboard = true
    guide.hidden = true
    wake()
  })
  window.addEventListener('blur',()=>{held=false;wake()})
  function open(id, returnFocus = false) {
    if (returnFocus && panel) $(panel+'-button').focus()
    panel = id
    wake()
    if(panel) $(panel).classList.remove('scrubbing')
    for (const name of panels) {
      $(name).hidden = name !== panel
      $(name+'-button').setAttribute('aria-expanded',String(name===panel))
    }
  }
  function clean(value=!hidden) {
    open(null)
    hidden = value
    ui.inert = value
    ui.classList.toggle('hidden',value)
    glimpse.classList.toggle('visible',(dragging==='time' || dragging==='latitude') && !hidden)
    wake()
  }
  function togglePlay(value=!playing) {
    playing = value
    play.classList.toggle('playing',playing)
    play.setAttribute('aria-label',playing?'Pause time-lapse':'Play time-lapse')
    actions.play(value)
    wake()
  }
  function changeHour(value) {
    if (playing) togglePlay(false)
    actions.time(value)
  }
  function toggleRing() {
    const enable = $('compare').getAttribute('aria-pressed') !== 'true'
    $('compare').setAttribute('aria-pressed',String(enable))
    actions.rings(enable)
  }
  function toggleScreen() {
    if (document.fullscreenElement) document.exitFullscreen().catch(()=>{})
    else if (document.fullscreenEnabled) document.documentElement.requestFullscreen().catch(()=>{})
  }
  $('fullscreen').hidden = !document.fullscreenEnabled
  document.addEventListener('fullscreenchange',()=>{
    $('fullscreen').setAttribute('aria-label',document.fullscreenElement?'Exit fullscreen':'Enter fullscreen')
  })
  function goTo(place) {
    open(null)
    togglePlay(false)
    actions.place(place)
  }
  function option(item,caption,click) {
    const button = document.createElement('button')
    const title = document.createElement('span')
    const note = document.createElement('small')
    title.textContent = item
    note.textContent = caption
    button.append(title,note)
    button.addEventListener('click',click)
    return button
  }
  for (const place of places) {
    const el = option(place.name,formatAngle(place.lat),()=>goTo(place))
    $('locations').append(el)
    locationButtons.push(el)
  }
  for (const day of quarterDays) {
    const el = option(dateLabel(day),'',()=>actions.date(day,true))
    $('seasons').append(el)
    seasonButtons.push(el)
  }
  for (const id of panels) $(id+'-button').addEventListener('click',()=>open(panel===id?null:id))
  $('lat').addEventListener('input',e=>{
    const phi = +e.target.value
    // A broad target helps a finger find the exact equator. Keyboard
    // and assistive input must still reach each 0.1° step around zero.
    const dragging = $('place').classList.contains('scrubbing')
    actions.latitude(dragging && Math.abs(phi) < .57 ? 0 : phi)
  })
  for (const slider of [$('lat'),$('year')]) {
    const pop = slider.closest('.popover')
    slider.addEventListener('pointerdown',()=>pop.classList.add('scrubbing'))
    for (const type of ['pointerup','pointercancel','lostpointercapture','blur']) {
      slider.addEventListener(type,()=>pop.classList.remove('scrubbing'))
    }
    window.addEventListener('pointerup',()=>pop.classList.remove('scrubbing'))
  }
  document.querySelectorAll('[data-lat]').forEach(button=>{
    button.addEventListener('click',()=>actions.latitude(+button.dataset.lat,true))
  })
  $('year').addEventListener('input',e=>actions.date(+e.target.value))
  $('play').addEventListener('click',()=>{open(null);togglePlay()})
  $('clean').addEventListener('click',()=>clean())
  $('compare').addEventListener('click',toggleRing)
  $('fullscreen').addEventListener('click',toggleScreen)
  for (const id of ['shadow','gap']) $(id).addEventListener('click',()=>{
    open(null)
    if ($('compare').getAttribute('aria-pressed')!=='true') toggleRing()
    actions[id]()
    togglePlay(true)
  })
  bindClock(changeHour)
  window.addEventListener('keydown',e=>{
    if (e.metaKey || e.ctrlKey || e.altKey || !e.key || ui.classList.contains('loading')) return
    if (e.key==='Escape') {
      if (panel) open(null,true)
      else if (hidden) clean(false)
      return
    }
    if (e.target.tagName==='INPUT' && ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key)) return
    if (e.target.tagName==='BUTTON' && e.code==='Space' && e.target.matches(':focus-visible')) return
    switch (e.key.toLowerCase()) {
      case ' ': togglePlay(); break
      case 'arrowright': changeHour(wrap(state.hour+(e.shiftKey?1:.25),24));break
      case 'arrowleft': changeHour(wrap(state.hour-(e.shiftKey?1:.25),24));break
      case 'h': clean();break
      case 'f': toggleScreen();break
      case 'r': toggleRing();break
      case '1': case '2': case '3': case '4': case '5': goTo(places[+e.key-1]);break
      default: return
    }
    e.preventDefault()
  })

  function sync(info) {
    const {hour,latitude,site} = state
    const day = Math.round(state.day)
    dial.draw(hour,dialVisible)
    if (dragging==='time') glimpse.textContent = $('time').textContent
    if (dragging==='latitude') glimpse.textContent = 'Latitude  ·  '+formatAngle(latitude)
    if (previous.site !== site || previous.latitude !== latitude) {
      $('city').textContent = site.name
      const moved = Math.abs(latitude - site.lat) > .05
      $('coordinates').textContent = (moved ? 'As if at ' : site.country+'  ·  ') + formatAngle(latitude)
      $('lat').value = latitude
      const view = Math.abs(latitude)>=horizonLatitude?'Below horizon · ':Math.abs(latitude)<.05?'Edge-on · ':''
      $('latitude').textContent = view + formatAngle(latitude)
      $('lat').setAttribute('aria-valuetext',view + formatAngle(latitude))
      locationButtons.forEach((b,i)=>b.setAttribute('aria-pressed',String(places[i]===site && !moved)))
    }
    if (previous.day !== day || previous.latitude !== latitude) {
      const label = dateLabel(day)
      $('calendar').textContent = label
      $('year').value = day
      $('year').setAttribute('aria-valuetext',label)
      $('day').textContent = label
      $('earth-orbit').setAttribute('transform','rotate('+(day-1)/365*360+' 21 21)')
      seasonButtons.forEach((button,i)=>{
        const value = quarterDays[i]
        button.lastChild.textContent = season(value,latitude)+(i%2===0?' equinox':' solstice')
        button.setAttribute('aria-pressed',String(day===value))
      })
    }
    const shaded = info.altitude>0 && info.transmission<(previous.shaded ? .48 : .35)
    if (previous.day!==day || previous.latitude!==latitude || previous.shaded!==shaded) {
      $('season').textContent = shaded?'Ring shadow':season(day,latitude)
      $('season').classList.toggle('shaded',shaded)
    }
    previous={site,day,latitude,shaded}
  }
  return {
    sync,clean,togglePlay,open,wake,gesture,
    lift(value) {
      if (playing) togglePlay(false)
      actions.latitude(value,false)
    },
    seek(value,first) {
      if (playing) togglePlay(false)
      actions.sky(value,first)
    },
    tap() {
      // A click can deliver a hover just before pointerdown. Don't let
      // the same click both wake the controls and hide them again.
      if ((ui.classList.contains('idle') || performance.now()-wokeAt<430) && !hidden) wake()
      else clean()
    },
    dismiss() { if (panel) {open(null);return true} return false },
  }
}
