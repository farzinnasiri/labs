// From the project root, run ../heavy node scripts/sound-demo.mjs
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

const folder = 'progress/sound'
const base = '/sun-in-your-hands/'
const root = 'http://127.0.0.1:5202' + base
const server = await createServer({ server: { host: '127.0.0.1', port: 5202, strictPort: true }, base })
let browser
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'chrome', headless: true,
    args: ['--use-angle=metal', '--no-first-run', '--disable-background-networking'] })
  const page = await browser.newPage()
  // No landscape, screenshot or animation loop needed for an offline render.
  await page.route(root, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
  await page.goto(root)
  const chunks = []
  await page.exposeFunction('appendAudio', data => chunks.push(Buffer.from(data, 'base64')))
  const report = await page.evaluate(async () => (await import('./scripts/day.mjs')).renderDay())
  console.log(report)
  const sampleRate = report.rate, bytes = report.seconds * sampleRate * 4
  assert.ok(report.peakDb < -.5, 'Clipped output')
  assert.equal(chunks.reduce((sum, chunk) => sum + chunk.length, 0), bytes)
  assert.ok(Math.max(...Object.values(report.attacks)) <= 25, 'Excess silence at start of a cue')
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(bytes + 36, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(2, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * 4, 28)
  header.writeUInt16LE(4, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(bytes, 40)
  await mkdir(folder, { recursive: true })
  await writeFile(folder + '/demo.wav', Buffer.concat([header, ...chunks]))
} finally {
  await browser?.close()
  await server.close()
}
