import { DataUtils, HalfFloatType } from 'three'

// WebGL 2 can interpolate half floats natively. Some devices can't do
// that with 32-bit floats. Keep the CPU simulation at full precision,
// packing only the changed fields and only just before a rendered frame.
export function halfFieldUploads(textures) {
  const transfers = textures.map((texture) => {
    const source = texture.image.data
    const bits = new Uint16Array(source.length)
    const native = typeof Float16Array === 'function' ? new Float16Array(bits.buffer) : null
    texture.image.data = bits
    texture.type = HalfFloatType
    texture.needsUpdate = true
    let seen = -1
    return () => {
      if (seen === texture.version) return
      if (native) native.set(source)
      else for (let j = 0; j < source.length; j++) bits[j] = DataUtils.toHalfFloat(source[j])
      seen = texture.version
    }
  })
  return () => {
    for (const upload of transfers) upload()
  }
}
