// Dev-only light study. Reuse the same GL canvas; no modification to
// production shots. The grid helps catch orientations which go white.
export async function lightingSweep({page,shot},cycle=false){
  const data=await page.evaluate(cycle=>{
    const {state,scene,stage,current}=window.lab
    stage.pause()
    const canvas=document.createElement('canvas')
    canvas.id='sweep'
    canvas.style='position:fixed;inset:0;width:100%;height:100%;z-index:5'
    canvas.width=1440
    canvas.height=900
    document.body.append(canvas)
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    const poses=cycle ? Array.from({length:15},(_,i)=>{
      const time=2+i*1.35
      return [-.194+.057*Math.sin(time*.38),-.218+.074*Math.sin(time*.48),-.18+Math.PI*2*i/15]
    }) : [
      [-.14,-.16,-.15],[-.25,-.2,.03],[-.21,-.27,.13],
      [-.4,-.14,.28],[-.36,.3,.19],[.32,.11,.73],
      [.56,-.44,-.14],[-.62,.45,-.03],[.04,.01,-.05],
    ]
    const cols=cycle?5:3
    if(cycle){
      canvas.width=cols*480
      canvas.style.cssText+=';height:auto;top:50%;transform:translateY(-50%);box-shadow:0 0 0 100vmax #000'
    }
    const rows=[]
    for(const [index,[x,y,z]] of poses.entries()){
      scene.draw({...state,x,y,z,time:(cycle?2:2.6)+index*1.35,zoom:1,centerX:0,centerY:0,radius:.46})
      const ox=index%cols*480,oy=Math.floor(index/cols)*300
      ctx.drawImage(scene.gl.canvas,ox,oy,480,300)
      const plane=ctx.getImageData(ox+100,oy+10,280,280).data
      const samples=[]
      let blown=0
      for(let i=0;i<plane.length;i+=4){
        const luminance=plane[i]*.21+plane[i+1]*.72+plane[i+2]*.07
        if(luminance<50) continue
        if(luminance>240) blown++
        samples.push(luminance)
      }
      samples.sort((a,b)=>a-b)
      rows.push({x:+x.toFixed(2),y:+y.toFixed(2),z:+z.toFixed(2),brightPixels:samples.length,median:Math.round(samples[samples.length>>1]),high:Math.round(samples[Math.floor(samples.length*.95)]),over240:+(100*blown/samples.length).toFixed(1)})
    }
    return rows
  },cycle)
  console.table(data)
  await shot(cycle?'cycle':'sweep')
  await page.evaluate(()=>{
    document.querySelector('#sweep').remove()
    window.lab.stage.resume()
  })
}
