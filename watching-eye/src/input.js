// Keep touch tracking, a held penlight and a two-finger approach exclusive.
// Moving a finger before the long press lets it guide the gaze in the dark.
export function connectInput(canvas, eye, stopDevices, lightChanged) {
  const pointers = new Map()
  let pinch, hold, keyDown = false, pointerLamp = false
  let usedLight = false, approached = false, cueAt = Infinity
  let touch = false
  const hint = document.querySelector('#hint')
  const near = document.querySelector('#near')
  const caption = near.querySelector('span')
  function lamp() {
    const on = keyDown || pointerLamp
    if (eye.held === on) return
    if (on) usedLight = true
    if (!on && !approached && cueAt === Infinity) {
      cueAt = eye.time + .93
      caption.textContent = touch ? 'Pinch closer' : 'Scroll closer'
    }
    eye.light(on)
    lightChanged(on)
  }
  function point(e) {
    eye.point(e.clientX/canvas.clientWidth,e.clientY/canvas.clientHeight)
  }
  function separation() {
    const [a,b] = pointers.values()
    return Math.max(2,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY))
  }
  function cancelHold() {
    if (hold) clearTimeout(hold.timer)
    hold = null
  }
  function release() {
    cancelHold()
    pointers.clear()
    pinch = null
    keyDown = pointerLamp = false
    lamp()
  }
  function approach(z) {
    if (z>1.035) approached = true
    eye.approach(z)
  }

  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0) return
    e.preventDefault()
    canvas.focus({preventScroll:true})
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId,e)
    cancelHold()
    if (pointers.size === 1) {
      point(e)
      touch = e.pointerType === 'touch'
      if (touch) {
        hold = { x:e.clientX, y:e.clientY, timer:setTimeout(()=>{
          hold = null
          pointerLamp = true
          lamp()
        },212) }
      } else {
        pointerLamp = true
        lamp()
      }
    } else if (pointers.size === 2) {
      pinch = { distance:separation(), zoom:eye.zoomTo }
      pointerLamp = false
      lamp()
    }
  })
  canvas.addEventListener('pointermove', e => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId,e)
    else if (pointers.size) return
    if (pinch) {
      if (pointers.size>=2) approach(pinch.zoom*separation()/pinch.distance)
      return
    }
    if (hold && Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>11) cancelHold()
    point(e)
  })
  for (const name of ['pointerup','pointercancel','lostpointercapture']) {
    canvas.addEventListener(name,e=>{
      if (!pointers.delete(e.pointerId)) return
      cancelHold()
      if (!pointers.size) {
        pinch = null
        pointerLamp = false
        lamp()
      }
    })
  }
  canvas.addEventListener('contextmenu', e=>e.preventDefault())
  canvas.addEventListener('wheel', e=>{
    e.preventDefault()
    const pixels=e.deltaY * (e.deltaMode===1 ? 14 : e.deltaMode===2 ? innerHeight : 1)
    approach(eye.zoomTo*Math.exp(-pixels*(e.ctrlKey ? .009 : .00165)))
  },{ passive:false })

  window.addEventListener('keydown', e=>{
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.target instanceof HTMLButtonElement && e.code==='Space') return
    if (e.code==='Space') {
      e.preventDefault()
      keyDown = true
      lamp()
    }
    if (e.key==='Escape') {
      stopDevices()
      release()
      eye.point(.5,.5)
      eye.approach(1)
    }
    if (e.key==='+' || e.key==='=') approach(eye.zoomTo+.23)
    if (e.key==='-' || e.key==='_') approach(eye.zoomTo-.23)
    if (e.key.startsWith('Arrow')) {
      e.preventDefault()
      const [x,y] = eye.pointer
      eye.point(x + (e.key==='ArrowRight' ? .087 : e.key==='ArrowLeft' ? -.087 : 0),
        y + (e.key==='ArrowDown' ? .087 : e.key==='ArrowUp' ? -.087 : 0))
    }
  })
  window.addEventListener('keyup', e=>{
    if (e.code==='Space') {
      keyDown = false
      lamp()
    }
  })
  window.addEventListener('blur',release)

  function cues(root) {
    const invite = !usedLight && eye.time>2.2 && eye.time<7.6
    const zoom = !approached && !eye.held && eye.time>cueAt && eye.time<cueAt+3.75
    hint.classList.toggle('show',invite)
    near.classList.toggle('show',zoom)
    root.classList.toggle('invite',invite || zoom)
    root.classList.toggle('still', eye.time-eye.lastInput>.86)
    root.classList.toggle('dormant', eye.time-eye.lastInput>2.8)
    root.classList.toggle('lit',eye.held)
  }
  return { release, cues }
}
