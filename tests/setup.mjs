import { chromium,webkit } from 'playwright-core'
import { preview } from 'vite'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'

const server=await preview({preview:{host:'127.0.0.1',port:4176,strictPort:true}})
const browser=process.env.ENGINE==='webkit'?await webkit.launch({executablePath:process.env.WEBKIT_BIN}):await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium'})
const errors=[]
try{
 for(const platform of ['android','ios']){
  const page=await browser.newPage({viewport:{width:390,height:844}})
  page.setDefaultTimeout(12000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(platform=>{
    const header=(name,methods)=>({name,methods:methods.map(name=>({name,rtype:name==='addListener'?'callback':'promise'}))})
    const calls=window.calls=[]
    const state=window.state={running:false,recording:false,frames:0,files:[],events:[]}
    if(platform==='android' && localStorage.testPreference){
      state.backgroundPreferred=localStorage.testPreference==='on'
    }
    const key='01234567-89ab-cdef-0123-456789abcdef.part'
    const sample=new Uint8Array(188)
    const data=new DataView(sample.buffer)
    data.setUint32(0,400)
    data.setUint32(4,1999)
    data.setFloat64(8,197.25)
    data.setUint16(186,2791,true)
    let callback, timer, joins=localStorage.testAccess?2:0, permission=0
    window.CapacitorCustomPlatform={name:platform}
    window.Capacitor={
      PluginHeaders:[header('App',['addListener']),header('Filesystem',['rmdir']),
        header('BoardWiFi',['join','leave','openStream','closeStream','addListener','removeListener']),
        header('BackgroundMonitor',['authorize','enable','disable','configure','record','status','read','acknowledge'])],
      nativeCallback(plugin,method,options,cb){
        if(plugin==='BoardWiFi' && options.eventName==='stream')callback=cb
        return '123'
      },
      async nativePromise(plugin,method,opts){
        if(method!=='status' && method!=='rmdir')calls.push(method)
        if(method==='join' && !joins++)throw new Error('Wi-Fi request cancelled.')
        if(method==='openStream'){
          if(joins<2)throw new Error('Not connected')
          const packet=btoa(String.fromCharCode(...sample.slice(16)))
          timer=setInterval(()=>callback({id:opts.id,packet}),40)
        }
        if(method==='closeStream')clearInterval(timer)
        if(method==='authorize' && !permission++)throw new Error('Notifications disabled')
        if(method==='authorize')state.backgroundPreferred=true
        if(method==='enable'){state.running=true;state.settings=opts}
        if(method==='disable')state.running=state.backgroundPreferred=false
        if(method==='record'){
          state.recording=opts.start
          if(opts.start)state.frames=2
          else state.files=[{key,frames:2}]
        }
        if(method==='status')return structuredClone(state)
        if(method==='read')return {data:btoa(String.fromCharCode(...sample,...sample))}
        if(method==='acknowledge')state.files=[]
        return {}
      }
    }
  },platform)
  const shot=async name=>{
    if(!process.env.SHOTS)return
    await mkdir(process.env.SHOTS,{recursive:true})
    await page.waitForTimeout(name==='power'?1150:550)
    if(name==='welcome')await page.evaluate(()=>{
      for(const a of document.querySelector('#art').getAnimations({subtree:true})){
        a.pause()
        a.currentTime=720
      }
    })
    await page.screenshot({fullPage:true,path:process.env.SHOTS+'/'+platform+'-setup-'+name+'.png'})
  }
  const next=()=>page.click('#nextStep')
  const waitText=(id,t)=>page.waitForFunction(([id,t])=>document.getElementById(id).textContent.includes(t),[id,t])
  const calls=()=>page.evaluate(()=>window.calls)
  const layout=async()=>{
    assert.equal(await page.locator('#progress .here').count(),1)
    assert.doesNotMatch(await page.innerText('#setup'),/Signal Studio|router/i)
    for(const width of [320,390,768]){
      await page.setViewportSize({width,height:844})
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
    }
    await page.setViewportSize({width:390,height:844})
  }
  await page.goto('http://127.0.0.1:4176/')
  await page.waitForSelector('#setup')
  await shot('welcome')
  await layout()
  await next()
  await layout()
  await shot('choice')
  await page.click('#buildSensor')
  for(const name of ['identify','ground','divider','voltage','pin']){
    await page.waitForSelector('#setup[data-step='+name+']')
    if(name==='divider'){
      await page.reload()
      await page.waitForSelector('#setup[data-step=divider]')
      assert.equal(await page.locator('#progress span').count(),11)
    }
    if(platform==='android')await shot(name)
    await next()
  }
  await page.waitForSelector('#art .powered')
  await shot('power')
  await page.click('#skipSetup')
  await page.waitForSelector('#monitor')
  await page.evaluate(()=>localStorage.clear())
  await page.reload()
  await next()
  await page.click('#assembled')
  await page.waitForSelector('#setup[data-step=power]')
  await page.click('#prevStep')
  await page.click('#assembled')
  await next()
  await page.click('#wifiGuide summary')
  assert.match(await page.textContent('#setupHost'),/Port 81/)
  await page.click('#wifiGuide summary')
  await layout()
  await shot('wifi')
  const swipe=async(from,to)=>{
    await page.mouse.move(from,300)
    await page.mouse.down()
    await page.mouse.move(to,300,{steps:8})
    await page.mouse.up()
  }
  await swipe(65,285)
  await waitText('guideTitle','Power')
  await swipe(285,65)
  await waitText('guideTitle','Connect')
  assert.deepEqual(await calls(),[])
  await next()
  await waitText('setupStatus','cancelled')
  await next()
  await waitText('setupStatus','Live')
  await shot('connected')
  assert.equal((await calls()).includes('authorize'),false)
  await next()
  await layout()
  await shot('grant')
  assert.equal(await page.isChecked('#allowMonitor'),platform==='android')
  if(platform==='ios')await page.click('#allowMonitor')
  await next()
  await waitText('permissionStatus','disabled')
  assert.equal((await calls()).includes('enable'),false)
  await page.click('#allowMonitor')
  await next()
  await waitText('permissionStatus',platform==='android'?'Active':'notifications are on')
  assert.equal((await calls()).includes('enable'),platform==='android')
  await page.waitForSelector('#setup[data-step=tour]')
  await next()
  for(const name of ['view','plus','span','pause','record','arm','threshold','activityIcon']){
    await page.waitForSelector('#monitorTour[open][data-target='+name+']')
    if(platform==='android' && process.env.SHOTS){
      await page.waitForTimeout(200)
      await page.screenshot({path:process.env.SHOTS+'/monitor-'+name+'.png'})
    }
    if(name==='record') {
      const box=await page.locator('#record').boundingBox()
      await page.mouse.click(box.x+box.width/2,box.y+box.height/2)
    }
    await page.click('#tourNext')
  }
  assert.equal(await page.isVisible('#monitorTour'),false)
  assert.equal(await page.isChecked('#arm'),false)
  assert.equal(await page.locator('#phoneAlerts').evaluate(n=>n.open),false)
  assert.equal((await calls()).includes('record'),false)
  await page.waitForSelector('#monitor')
  await waitText('state','Live')
  await page.click('#record')
  await waitText('record','Stop')
  await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')))
  assert.equal(await page.evaluate(()=>window.state.recording),true)
  await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')))
  await waitText('state','Live')
  await page.click('#record')
  await waitText('recInfo','160 samples captured · Interrupted')
  await page.waitForFunction(()=>window.calls.includes('acknowledge'))
  if(platform==='android'){
    await page.evaluate(()=>{window.state.running=window.state.backgroundPreferred=false;window.state.events=[{id:1,kind:'Background monitoring stopped',time:Date.now(),value:''}]})
    await waitText('log','Background monitoring stopped')
    assert.equal(await page.isChecked('#bg'),false)
  }
  await page.locator('summary').filter({hasText:'Signal settings'}).first().click()
  await page.click('#setupGuide')
  await next()
  await page.click('#secondary')
  await page.waitForSelector('#setup[data-step=wifi]')
  assert.equal(await page.locator('#progress span').count(),5)
  await page.reload()
  await page.waitForFunction(()=>window.calls.includes('openStream'))
  assert.equal((await calls()).includes('join'),false)
  await page.click('#prevStep')
  await page.waitForSelector('#setup[data-step=choice]')
  await page.click('#skipSetup')
  await page.reload()
  await page.waitForSelector('#monitor')
  assert.equal(await page.isVisible('#setup'),false)
  assert.equal((await calls()).includes('authorize'),false)
  assert.equal((await calls()).includes('join'),false)
  await page.evaluate(()=>localStorage.clear())
  await page.reload()
  await page.click('#skipSetup')
  await page.waitForSelector('#monitor')
  const skipCalls=await calls()
  assert.equal(skipCalls.includes('authorize') || skipCalls.includes('join'),false)
  if(platform==='ios')assert.equal(skipCalls.includes('openStream'),false)
  if(platform==='android'){
    // Permission can be given without a board. It only starts a service after
    // real data arrives, and Stop must not trigger an immediate restart.
    await page.evaluate(()=>localStorage.clear())
    await page.reload()
    await page.waitForSelector('#setup')
    await next()
    await page.click('#assembled')
    await next()
    await page.click('#secondary')
    await next()
    await waitText('permissionStatus','disabled')
    await page.click('#allowMonitor')
    await next()
    await waitText('permissionStatus','Ready')
    assert.equal((await calls()).includes('enable'),false)
    await page.click('#secondary')
    await page.click('#quickJoin')
    await waitText('waitingHint','cancelled')
    await page.click('#quickJoin')
    await waitText('state','Live')
    await page.waitForFunction(()=>window.state.running)
    await page.locator('summary').filter({hasText:'Phone alerts'}).first().click()
    await page.click('#bg')
    await page.waitForFunction(()=>!window.state.running)
    assert.equal((await calls()).filter(m=>m==='enable').length,1)
    for(const setting of ['on','off']){
      await page.evaluate(value=>{
        localStorage.testPreference=value
        localStorage.testAccess='yes'
      },setting)
      await page.reload()
      await waitText('state','Live')
      if(setting==='on')await page.waitForFunction(()=>window.state.running)
      assert.equal((await calls()).includes('authorize'),false)
      assert.equal((await calls()).includes('enable'),setting==='on')
    }
    await page.emulateMedia({reducedMotion:'reduce'})
    await page.evaluate(()=>localStorage.clear())
    await page.reload()
    await page.waitForSelector('#setup')
    assert.equal(await page.evaluate(()=>document.querySelector('#art').getAnimations({subtree:true}).length),0)
    await next()
    await page.click('#secondary')
    await page.click('#secondary')
    await page.click('#allowMonitor')
    await next()
    await page.waitForSelector('#setup[data-step=tour]')
    assert.equal((await calls()).includes('authorize'),false)
    assert.equal((await calls()).includes('disable'),true)
  }
  console.log(platform,'setup, consent, retry, live stream, native capture, import and skip passed')
  await page.close()
 }
 assert.deepEqual(errors,[])
}finally{await browser.close();server.httpServer.close()}
