// Exercise the app's side of both Capacitor bridges, including an Android
// local-only socket, without making OS requests or contacting a real device.
import { chromium, webkit } from 'playwright-core'
import { preview } from 'vite'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'

const server=await preview({preview:{host:'127.0.0.1',port:4175,strictPort:true}})
const browser=process.env.ENGINE==='webkit' ? await webkit.launch({executablePath:process.env.WEBKIT_BIN}) : await chromium.launch({executablePath:process.env.CHROME_BIN || '/usr/bin/chromium'})
const errors=[]
try{
  for(const platform of ['android','ios','preview']){
    const page=await browser.newPage({viewport:{width:390,height:844}})
    page.setDefaultTimeout(7000)
    page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript(platform=>{
      localStorage.setItem('studio-setup','1')
      window.joins=0
      window.attempts=[]
      const frame=new Uint8Array(172)
      new DataView(frame.buffer).setUint16(170,2791,true)
      let callback
      window.WebSocket=class {
        constructor(url){
          window.attempts.push(url)
          if(window.joins<2)setTimeout(()=>this.onerror?.({}),10)
          else this.timer=setInterval(()=>this.onmessage?.({data:frame.buffer}),40)
        }
        close(){clearInterval(this.timer)}
      }
      if(platform==='preview')return
      window.CapacitorCustomPlatform={name:platform}
      const header=(name,methods)=>({name,methods:methods.map(name=>({name,rtype:name==='addListener'?'callback':'promise'}))})
      window.Capacitor={
        PluginHeaders:[header('App',['addListener']),header('Filesystem',['rmdir']),
          header('BoardWiFi',['join','leave','openStream','closeStream','addListener','removeListener'])],
        nativeCallback(plugin,method,options,cb){
          if(plugin==='BoardWiFi' && options.eventName==='stream')callback=cb
          return '123'
        },
        async nativePromise(plugin,method,opts){
          if(plugin!=='BoardWiFi')return
          if(method==='join'){
            window.joins++
            if(window.joins===1)throw new Error('Wi-Fi request cancelled.')
            return {}
          }
          if(method==='openStream'){
            window.attempts.push('ws://'+opts.host+':81/')
            if(window.joins<2)throw new Error('No Wi-Fi')
            const packet=btoa(String.fromCharCode(...frame))
            window.timer=setInterval(()=>callback({id:opts.id,packet}),40)
          }
          if(method==='closeStream')clearInterval(window.timer)
        }
      }
    },platform)
    const waitText=(id,t)=>page.waitForFunction(([id,t])=>document.getElementById(id).textContent.includes(t),[id,t])
    const shot=async name=>{
      if(!process.env.SHOTS)return
      await mkdir(process.env.SHOTS,{recursive:true})
      await page.screenshot({path:process.env.SHOTS+'/'+platform+'-'+name+'.png'})
    }
    if(platform==='preview'){
      await page.route('https://preview.invalid/**',async route=>{
        const res=await route.fetch({url:route.request().url().replace('https://preview.invalid/','http://127.0.0.1:4175/')})
        await route.fulfill({response:res})
      })
      await page.goto('https://preview.invalid/')
      await waitText('state','Offline')
      assert.equal(await page.locator('#record').isDisabled(),true)
      assert.equal(await page.locator('#quickJoin').isVisible(),false)
      assert.deepEqual(await page.evaluate(()=>window.attempts),[])
      await shot('offline')
      await page.click('#state')
      await page.click('#demo')
      await waitText('state','Demo')
      await page.reload()
      await waitText('state','Offline')
    } else {
      await page.goto('http://127.0.0.1:4175/')
      await page.waitForFunction(()=>window.attempts.length>0)
      await waitText('state','Reconnecting')
      assert.equal(await page.evaluate(()=>window.attempts[0]),'ws://192.168.4.1:81/')
      assert.equal(await page.evaluate(()=>window.joins),0)
      assert.equal(await page.locator('#record').isDisabled(),true)
      assert.equal(await page.locator('#rms').textContent(),'—')
      await shot('join')
      await page.click('#quickJoin')
      await waitText('waitingHint','cancelled')
      await page.click('#state')
      await shot('settings')
      await page.click('#join')
      await waitText('state','Live')
      await waitText('source','GPIO 32')
      await waitText('adc','2791')
      assert.equal(await page.evaluate(()=>window.joins),2)
      assert.equal(await page.locator('#record').isDisabled(),false)
      await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')))
      await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')))
      await waitText('state','Live')
      assert.equal(await page.evaluate(()=>window.joins),2)
      await page.click('#state')
      await page.click('#demo')
      await waitText('state','Demo')
      await page.waitForTimeout(1200)
      assert.equal(await page.locator('#state').textContent(),'Demo')
    }
    console.log(platform+' startup, source selection and connection checks passed')
    await page.close()
  }
  assert.deepEqual(errors,[])
}finally{
  await browser.close()
  server.httpServer.close()
}
