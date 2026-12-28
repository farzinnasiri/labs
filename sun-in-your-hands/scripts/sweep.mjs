import path from 'node:path'
import { trackLight, reportLight } from './shadow-study.mjs'

// Uninterrupted primary-pointer sweep with real page captures at occlusions.
// A contact sheet is generated in the same headless browser for inspection.
export async function sweep(page,width,height,folder,mode='travel') {
  const transit=[
    [.158,.094],[.196,.094],[.234,.094],[.275,.094],
    [.315,.094],[.353,.094],[.407,.094],[.464,.094],
    [.499,.138],[.533,.205],[.557,.280],[.562,.342],
    [.565,.383],[.565,.417],[.565,.439],[.565,.451],
    [.559,.463],[.557,.473],[.556,.481],[.553,.489],
    [.551,.498],[.548,.508],[.547,.52],[.54,.545]
  ]
  const shadow=Array.from({length:24},(_,i)=>[.12+i*.033,.371+.044*Math.cos((i-12)*.172)])
  const water=[
    [.553,.496],[.532,.571],[.515,.646],[.505,.721],
    [.469,.781],[.411,.823],[.356,.851],[.301,.859],
    [.305,.866],[.338,.882],[.385,.869],[.432,.846],
    [.484,.831],[.54,.829],[.596,.84],[.664,.87],
    [.669,.87],[.669,.87],[.669,.87],[.669,.87],
    [.669,.87],[.669,.87],[.669,.87],[.669,.87]
  ]
  const waypoints=mode==='water'?water:mode==='limb'?transit:mode==='shadow'?shadow:[
    [.565,.417],[.414,.31],[.244,.18],[.218,.072],
    [.42,.21],[.707,.228],[.819,.31],[.726,.413],
    [.569,.464],[.553,.51],[.535,.589],[.483,.645],
    [.453,.708],[.429,.772],[.468,.828],[.541,.881],
    [.693,.89],[.639,.765],[.55,.698],[.43,.625],
    [.335,.548],[.293,.41],[.438,.325],[.565,.417]
  ]
  const study=mode==='shadow' && width===1440 && height===900
  const frames=[]
  if(study)await trackLight(page)
  await page.mouse.move(width*.565,height*.417)
  await page.mouse.down()
  const shots=[]
  for(const [x,y] of waypoints){
    if(mode==='water' && shots.length===20)await page.mouse.up()
    await page.mouse.move(width*x,height*y,{steps:mode==='shadow'?12:4})
    await page.waitForTimeout(22)
    const file=path.join(folder,'step-'+String(shots.length+1).padStart(2,'0')+'.png')
    if(study){
      const visibility=await page.evaluate(()=>window.captureLight())
      frames.push({image:path.basename(file),pointer:[+x.toFixed(5),+y.toFixed(5)],visibility})
    }
    const buffer=await page.screenshot({path:file,scale:'css'})
    shots.push(buffer.toString('base64'))
  }
  if(mode!=='water')await page.mouse.up()
  await page.goto('about:blank')
  const h=Math.round(352*height/width)
  await page.setViewportSize({width:352*4,height:h*6})
  await page.setContent('<style>body{display:grid;grid-template-columns:repeat(4,1fr);margin:0}img{width:352px;height:'+h+'px}</style>'+shots.map(s=>'<img src="data:image/png;base64,'+s+'">').join(''))
  await page.evaluate(()=>Promise.all(Array.from(document.images,image=>image.decode())))
  await page.screenshot({path:path.join(folder,'sheet.png'),scale:'css'})
  if(study)await reportLight(page,folder,frames)
  console.log('Captured',shots.length,'frames during one drag')
}
