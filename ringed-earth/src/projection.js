import { DEG, clamp, mix } from './astronomy.js'

// The shifted Panini lens in view.glsl covers half an azimuth of
// 2 atan(fx/4) on the equator. Tilting it leaves the east component
// unchanged, so sin(azimuth) = east / cos(elevation). The highest detail
// seen along either cut edge of the plates is a 12.2° tree. Reserve 14°
// for it and leave a margin at the panorama seam for texture filtering.
export function framing(width,height,zoom) {
  const aspect = width/height
  const portrait = clamp((1.35-aspect)*1.6)
  const fy = Math.min(1.38,2.31/aspect)*mix(.91,1.08,portrait)/zoom
  const fx = fy*aspect
  const widest = Math.asin(Math.sin(2*Math.atan(fx/4))/Math.cos(14*DEG))
  const maxPan = Math.max(0,89.8-widest/DEG)
  const minPitch = Math.max(-8,Math.atan(fy*.5-.84)/DEG)
  return {fx,fy,maxPan,minPitch,maxPitch:76}
}

// Unproject a tap onto the horizontal water plane, in eye heights.
// Use the landscape frame so ripples stay put as the viewer turns.
export function waterPoint(state,width,height,x,y) {
  const {fx,fy,minPitch,maxPitch,maxPan} = framing(width,height,state.zoom)
  const elevation = clamp(state.pitch,minPitch,maxPitch)
  const shift = clamp(elevation,-7,15), tilt = (elevation-shift)*DEG
  const pan = (state.site.left ? clamp(state.pan,-maxPan,maxPan) : state.pan)*DEG
  const dx = (x/width-.5)*fx
  const dy = (.5-y/height)*fy+Math.tan(shift*DEG)
  const dz = 1-dx*dx*.25
  const down = -dy*Math.cos(tilt)-dz*Math.sin(tilt)
  if (down<.055) return null
  const forward = dy*Math.sin(tilt)+dz*Math.cos(tilt)
  return [(dx*Math.cos(pan)+forward*Math.sin(pan))/down,
          (forward*Math.cos(pan)-dx*Math.sin(pan))/down]
}
