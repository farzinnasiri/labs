// Exercise a real static subdirectory with no Vite fallback or URL rewrites.
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, relative, sep } from 'node:path'
import { chromium } from 'playwright-core'

const prefix = '/ringed-earth/'
const url = 'http://127.0.0.1:5201' + prefix
const mime = {
  '.html':'text/html; charset=UTF-8', '.webp':'image/webp', '.js':'text/javascript',
  '.css':'text/css', '.svg':'image/svg+xml', '.woff2':'font/woff2', '.txt':'text/plain',
}

async function files(dir) {
  const entries = await readdir(dir,{recursive:true,withFileTypes:true})
  const result = new Map()
  for (const entry of entries) {
    if (!entry.isFile()) continue
    const name = join(entry.parentPath,entry.name)
    result.set(relative(dir,name).split(sep).join('/'),await readFile(name))
  }
  return result
}
const dist = await files('dist')
for (const [file,source] of await files('public')) assert.ok(source.equals(dist.get(file)),file)
const server = createServer((req,res)=>{
  const path = new URL(req.url,url).pathname
  const file = path.slice(prefix.length) || 'index.html'
  if (!path.startsWith(prefix) || !dist.has(file)) return res.writeHead(404).end()
  res.writeHead(200,{'content-type':mime[extname(file)],'x-content-type-options':'nosniff'})
  res.end(dist.get(file))
})
await new Promise(resolve=>server.listen(5201,'127.0.0.1',resolve))
let browser
try {
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=metal']})
  const page = await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,reducedMotion:'no-preference'})
  const errors = []
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',message=>{
    if (message.type()==='error' && !message.text().includes('This sky needs WebGL 2')) errors.push(message.text())
  })
  page.on('request',req=>{
    if (/^https?:/.test(req.url()) && !req.url().startsWith(url)) errors.push(req.url())
  })
  page.on('response',resp=>{if(resp.status()>=400) errors.push(resp.url())})
  const sites = [
    ['', 'Venice'], ['venice','Venice'], ['cape','Seal Point'],
    ['harbour','Sterkfontein'], ['ocean','Open ocean'], ['bridge','Johannesburg'],
  ]
  for (const [id,title] of sites) {
    await page.goto(url+(id?'?site='+id:''),{waitUntil:'domcontentloaded'})
    await page.waitForFunction(t=>document.querySelector('#city')?.textContent===t,title,{timeout:8000})
    await page.evaluate(()=>document.fonts.ready)
    const details = await page.evaluate(()=>{
      const canvas = document.querySelector('#sky')
      return {
        ready:document.querySelector('#status').hidden, api:typeof window.rings,
        width:canvas.width, height:canvas.height, gl:canvas.getContext('webgl2').getError(),
        fonts:[...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family),
      }
    })
    assert.ok(details.ready && details.width>200 && details.height>200)
    assert.equal(details.gl,0)
    assert.equal(details.api,'undefined')
    assert.deepEqual(details.fonts.sort(),['Inter','Newsreader'])
    if (!id) {
      const quiet = ()=>page.locator('#interface').evaluate(el=>+getComputedStyle(el).opacity===0)
      assert.ok(await quiet())
      await page.waitForFunction(()=>+getComputedStyle(document.querySelector('#interface')).opacity===1,null,{timeout:5500})
      assert.match(await page.locator('#guide').textContent(),/latitude/)
      await page.waitForFunction(()=>+getComputedStyle(document.querySelector('#interface')).opacity===0,null,{timeout:5600})
      await page.touchscreen.tap(188,312)
      await page.waitForFunction(()=>+getComputedStyle(document.querySelector('#interface')).opacity===1)
      await page.setViewportSize({width:844,height:390})
    }
    if (id==='harbour') await page.setViewportSize({width:390,height:844})
    console.log('ok',id||'root',title,details.width,details.height)
  }
  await page.addInitScript(()=>{
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function(context,...args){
      return context==='webgl2' ? null : get.call(this,context,...args)
    }
  })
  await page.goto(url,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>{
    const status = document.querySelector('#status')
    return !status.hidden && status.textContent.includes('WebGL 2')
  },null,{timeout:5000})
  assert.deepEqual(errors,[])
  console.log('ok Nested URLs, local requests, fonts, touch reveal and WebGL-unavailable guidance')
} finally {
  await browser?.close()
  await new Promise(resolve=>server.close(resolve))
}
