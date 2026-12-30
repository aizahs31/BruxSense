import {chromium,webkit} from 'playwright-core'
import {preview} from 'vite'
import assert from 'node:assert/strict'

const server=await preview({preview:{host:'127.0.0.1',port:4180,strictPort:true}})
const browser=process.env.ENGINE==='webkit'?await webkit.launch({executablePath:process.env.WEBKIT_BIN}):await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium'})
try{
  const page=await browser.newPage({reducedMotion:'reduce'})
  page.setDefaultTimeout(8000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>{
    localStorage.setItem('studio-setup','1')
    window.WebSocket=class {close(){}}
  })
  await page.goto('http://127.0.0.1:4180/')
  const check=async()=>{
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
    const report=await page.evaluate(()=>{
      const rect=id=>document.getElementById(id).getBoundingClientRect()
      const id=document.getElementById('monitorTour').dataset.target
      const ring=rect('spotlight'),target=rect(id),tip=rect('tourTip')
      const visible=b=>b.x>=-1 && b.y>=-1 && b.right<=innerWidth+1 && b.bottom<=innerHeight+1
      const separate=tip.top>=ring.bottom || tip.bottom<=ring.top || tip.left>=ring.right || tip.right<=ring.left
      const slider=document.getElementById('threshold')
      const dx=id==='threshold'?target.width*(slider.valueAsNumber-Number(slider.min))/(Number(slider.max)-Number(slider.min)):target.width/2
      const centered=Math.abs(ring.x+ring.width/2-target.x-dx)<(id==='threshold'?10:2) && Math.abs(ring.y+ring.height/2-target.y-target.height/2)<2
      if(!visible(tip)||!visible(target)||!separate||!centered)return {id,tip,ring,target,width:innerWidth,height:innerHeight}
    })
    assert.equal(report,undefined,JSON.stringify(report))
  }
  const settings=page.locator('summary').filter({hasText:'Signal settings'}).first()
  await settings.click()
  await page.click('#replayTour')
  await page.click('#tourNext')
  await page.reload()
  await page.waitForSelector('#monitorTour[data-target=plus]')
  await page.click('#tourBack')
  await page.waitForSelector('#monitorTour[data-target=view]')
  await page.keyboard.press('Escape')
  await page.waitForSelector('#monitorTour',{state:'hidden'})
  for(const [width,height] of [[320,568],[390,844],[844,390],[1280,800]]){
    await page.setViewportSize({width,height})
    if(!await page.isVisible('#replayTour'))await settings.click()
    await page.click('#replayTour')
    for(let i=0;i<8;i++){
      await check()
      await page.click('#tourNext')
    }
    assert.equal(await page.isVisible('#monitorTour'),false)
    assert.equal(await page.isVisible('#replayTour'),true)
    assert.equal(await page.isChecked('#arm'),false)
  }
  await page.click('#replayTour')
  await page.click('#tourSkip')
  assert.equal(await page.evaluate(()=>localStorage.getItem('studio-monitor-tour')),null)
  assert.deepEqual(errors,[])
  console.log('Monitor tour positioning, resume, Back, Escape, completion, replay and skip passed')
}finally{await browser.close();server.httpServer.close()}
