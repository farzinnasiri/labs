import test from 'node:test'
import assert from 'node:assert/strict'
import { MotionField, cameraWidth, cameraHeight } from '../src/presence.js'

function scene(background, patch) {
  const values = new Uint8ClampedArray(cameraWidth*cameraHeight*4)
  for (let y=0;y<cameraHeight;y++) {
    for (let x=0;x<cameraWidth;x++) {
      const i = 4*(y*cameraWidth+x)
      const value = patch?.(x,y) ?? background
      values[i] = values[i+1] = values[i+2] = value
      values[i+3] = 255
    }
  }
  return values
}

test('motion estimation rejects a global change in exposure and small pixel noise', () => {
  const field = new MotionField()
  assert.equal(field.measure(scene(31)).movement,0)
  assert.equal(field.measure(scene(190)).movement,0)
  assert.equal(field.measure(scene(190,(x,y)=>190 + ((x*y)%5))).movement,0)
})

test('localized changes report the mirrored position and settle to zero', () => {
  const field = new MotionField()
  field.measure(scene(38))
  const frame = scene(38,(x,y)=>x>=100 && x<133 && y>=70 && y<94 ? 158 : 38)
  const {movement,x,y,brightness} = field.measure(frame)
  assert.ok(movement>.02 && movement<.08)
  assert.ok(x<.24 && x>.1)
  assert.ok(y>.67 && y<.8)
  assert.ok(brightness>.14 && brightness<.28)
  assert.equal(field.measure(frame).movement,0)
})

test('a large bright gesture does not drag the measurement to the frame centre', () => {
  const field = new MotionField()
  field.measure(scene(28))
  const frame = scene(28,(x,y)=>x<58 && y>36 ? 240 : 28)
  const {movement,x} = field.measure(frame)
  assert.ok(movement>.22 && movement<.27)
  assert.ok(x>.87)
})
