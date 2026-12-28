import uri from './touch.mulaw?url&inline'

// A 296 ms excerpt each of the fan and the water. A few KB of 12 kHz µ-law
// in the app let the first contact play synchronously, even while offline.
export function firstTouch(context) {
  const bytes = atob(uri.slice(uri.indexOf(',') + 1))
  const buffer = context.createBuffer(1, bytes.length, 12000)
  const pcm = buffer.getChannelData(0)
  for (let i = 0; i < bytes.length; i++) {
    const code = bytes.charCodeAt(i) ^ 255
    const magnitude = ((132 + (code & 15) * 8) << ((code >> 4) & 7)) - 132
    pcm[i] = magnitude * (code & 128 ? -1 : 1) / 32768
  }
  return buffer
}
