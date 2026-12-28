import test from 'node:test'
import assert from 'node:assert/strict'
import { DataTexture, RedFormat, FloatType, HalfFloatType, DataUtils } from 'three'
import { halfFieldUploads } from '../src/fields.js'

test('half fields preserve signed heights, only packing dirty samples before display', () => {
  const values = Float32Array.of(0, -0.96, 0.417, 2.1)
  const tex = new DataTexture(values, 2, 2, RedFormat, FloatType)
  const upload = halfFieldUploads([tex])
  upload()
  assert.equal(tex.type, HalfFloatType)
  const sample = (i) => DataUtils.fromHalfFloat(tex.image.data[i])
  for (let i = 0; i < values.length; i++) assert.ok(Math.abs(sample(i) - values[i]) < 0.002)
  const buffers = tex.image.data
  values[0] = 0.5
  upload()
  assert.equal(sample(0), 0)
  tex.needsUpdate = true
  upload()
  assert.equal(sample(0), 0.5)
  assert.equal(tex.image.data, buffers)
  assert.deepEqual(values, Float32Array.of(0.5, -0.96, 0.417, 2.1))
})
