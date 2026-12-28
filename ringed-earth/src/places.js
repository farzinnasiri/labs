import { clamp, mix, smooth } from './astronomy.js'

export const places = [
  { id:'venice', index:1, name:'Venice', country:'Italy', left:3850, lat:45.433, bearing:-13,
    pan:3, pitch:-1.6, zoom:1.22, phone:[-17,1,1.35], day:172, hour:21.1, cloud:.582, cirrus:.764 },
  { id:'cape', index:0, name:'Seal Point', country:'South Africa', left:2980, lat:-34.213, bearing:-35,
    pan:-16, pitch:17.2, zoom:1.38, phone:[-5.7,18,1.42], day:298, hour:22.36, cloud:.83 },
  { id:'harbour', index:2, name:'Sterkfontein', country:'South Africa', left:2500, lat:-28.492, bearing:-36,
    pan:-29, pitch:7, zoom:1.06, phone:[-11,13,1.03], day:320, hour:15.61, cloud:.90 },
  { id:'ocean', index:3, name:'Open ocean', country:'Pacific', left:0, lat:12, bearing:72,
    pan:14, pitch:10, zoom:1.18, phone:[11,11,1.02], day:172, hour:18.83, cloud:.94, cirrus:.154 },
  { id:'bridge', index:4, name:'Johannesburg', country:'South Africa', left:2230, lat:-26.048, bearing:-30,
    pan:-13, pitch:7.8, zoom:1.02, phone:[-22,10,.94], day:309, hour:19.15, cloud:.125 },
]

export function atPlace(site, aspect=1.6) {
  const u = clamp((1.24-aspect)*1.6)
  return {
    site, latitude:site.lat, day:site.day, hour:site.hour, ringAmount:1,
    pan:mix(site.pan,site.phone[0],u),
    pitch:mix(site.pitch,site.phone[1],u),
    zoom:mix(site.zoom,site.phone[2],u),
  }
}

// When travelling through the equator, keep the same end of the arc in
// view by turning from one hemisphere's equatorward view to the other's.
export function bearing(site, latitude) {
  const phi = latitude * Math.sign(site.lat)
  const turn = Math.abs(site.lat)
  const t = clamp(Math.abs(phi)/turn)
  // Looking due south while moving towards the equator would take the
  // arch up and out of frame. Ease west, letting it rise first, and
  // finish looking along the plane. The reverse trip is continuous.
  const west = Math.sign(site.lat)
  const arc = 90-west*site.bearing
  const linear = 1.16*turn*t
  const bend = mix(linear,arc,smooth(.49,1,t))
  return west*(90-Math.sign(phi)*bend)
}
