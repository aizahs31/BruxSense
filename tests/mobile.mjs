import { chromium, webkit } from 'playwright-core'
import { WebSocketServer } from 'ws'
import assert from 'node:assert/strict'
import { readFile, mkdir } from 'node:fs/promises'
import { once } from 'node:events'
import { preview } from 'vite'

const server = await preview({preview:{host:'127.0.0.1',port:4173,strictPort:true}})
const board = new WebSocketServer({host:'127.0.0.1', port:0})
await once(board,'listening')
const packet=Buffer.alloc(172)
packet.writeUInt32LE(12,0)
packet.writeUInt32LE(24,4)
packet.writeUInt32LE(0,8)
for(let i=0;i<80;i++)packet.writeUInt16LE(i%2?2800:1200,12+2*i)
let connections=0
let socket
board.on('connection',ws=>{
  connections++
  socket=ws
  const interval=setInterval(()=>ws.send(packet),40)
  ws.on('close',()=>clearInterval(interval))
})
const browser=process.env.ENGINE==='webkit' ? await webkit.launch({executablePath:process.env.WEBKIT_BIN}) : await chromium.launch({executablePath:process.env.CHROME_BIN || '/usr/bin/chromium'})
const errors=[]
try {
  const page=await browser.newPage()
  page.setDefaultTimeout(5000)
  page.on('pageerror',e=>errors.push(e.message))
  // Preserve the production URL check. Only the test browser redirects this
  // specific, simulated ESP32 to a WebSocket fixture on the loopback adapter.
  await page.addInitScript(port=>{
      localStorage.setItem('studio-setup','1')
    const Native=window.WebSocket
    window.WebSocket = class extends Native {
      constructor(url, protocols) {
        if (url!=='ws://192.168.4.1:81/') throw new Error('Unexpected board endpoint')
        super('ws://127.0.0.1:'+port+'/',protocols)
      }
    }
  },board.address().port)
  const click = selector=>page.locator(selector).click()
  const text = selector=>page.locator(selector).textContent()
  const visible = selector=>page.locator(selector).waitFor({state:'visible'})
  const shot = async name=>{
    const dir=process.env.SHOTS
    if (!dir) return
    await mkdir(dir,{recursive:true})
    await page.screenshot({path:dir+'/'+name+'.png'})
  }
  const download=async selector=>{
    const pending=page.waitForEvent('download')
    await click(selector)
    const file=await pending
    return (await readFile(await file.path(),'utf8')).trim().split('\n').map(line=>line.split(','))
  }
  const waitText=(id,t)=>page.waitForFunction(([id,t])=>document.getElementById(id).textContent.includes(t),[id,t])
  const expand=async name=>page.locator('summary').filter({hasText:name}).first().click()
  const history=async()=>{await expand('Activity log');await expand('Saved recordings')}
  await page.goto('http://127.0.0.1:4173/')
  await waitText('source','GPIO 32')
  assert.equal(await text('#monitor h1'),'Signal Studio')
  assert.equal(await text('#state'),'Live')
  assert.equal(await text('#adc'),'2800')
  assert.equal(await page.locator('#waiting').isVisible(),false)
  await click('#state')
  await click('#demo')
  await waitText('source','Simulation')
  assert.equal(await text('#state'),'Demo')
  assert.equal(await text('#enabled'),'Off')
  for (const [width,height,top,bottom] of [[320,568,0,0],[360,740,24,24],[393,852,59,34],[768,1024,0,0],[1366,900,0,0],[390,844,0,0]]) {
    await page.setViewportSize({width,height})
    await page.evaluate(([t,b])=>{
      document.documentElement.style.setProperty('--safe-area-inset-top',t+'px')
      document.documentElement.style.setProperty('--safe-area-inset-bottom',b+'px')
    }, [top,bottom])
    await page.waitForTimeout(140)
    assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),'Horizontal overflow '+width)
    const rows=await page.locator('.actions>*').evaluateAll(els=>els.map(el=>Math.round(el.getBoundingClientRect().top)))
    assert.ok(rows.every(v=>Math.abs(v-rows[0])<2),'Wrapped controls '+width)
    await shot('monitor-'+width)
  }
  console.log('Monitor at all six viewport sizes passed')
  await page.selectOption('#view','Raw')
  await click('#pause')
  await click('#plus')
  await visible('#scrub')
  await page.locator('#pan').focus()
  await page.keyboard.press('Home')
  await page.waitForTimeout(150)
  const frozen=await page.locator('#plot').evaluate(c=>c.toDataURL())
  await click('#record')
  await page.waitForTimeout(2300)
  assert.ok(frozen===await page.locator('#plot').evaluate(c=>c.toDataURL()))
  await click('#record')
  await visible('#csv')
  const data=await download('#csv')
  assert.deepEqual(data[0],['received_index','batch_unix_ms','missed_ticks','buffer_losses','simulation','ac_rms','adc'])
  assert.ok(data.length>2401 && (data.length-1)%80===0)
  assert.ok(data.slice(1).every(([i,t,m,d,s,r,v],n)=>+i===n && +t>0 && +m===0 && +d===0 && +s===1 && +r>=0 && +v>=0 && +v<=4095))
  await click('#restore')
  await click('#pause')
  await page.selectOption('#view','RMS')
  await expand('Signal settings')
  await page.selectOption('#zoom','4')
  await click('#restore')
  assert.equal(await page.inputValue('#zoom'),'1')
  await expand('Phone alerts')
  await click('#arm')
  await waitText('enabled','On')
  await click('#test')
  await waitText('log','Manual test')
  await click('#arm')
  await expand('Advanced settings')
  await page.locator('#threshold').focus()
  await page.keyboard.press('ArrowLeft')
  await waitText('limit','340')
  await shot('controls')
  await history()
  const events=await download('#events')
  assert.deepEqual(events[0],['utc','event','value'])
  assert.ok(events.some(row=>row[1]==='Manual test'))
  assert.ok(events.some(row=>row[1]==='RMS crossing'))
  await click('#sessions button')
  await page.fill('#name','Test <one>')
  await click('#editor [type=submit]')
  await waitText('sessions','Test <one>')
  await page.reload()
  await waitText('source','GPIO 32')
  await history()
  await waitText('sessions','Test <one>')
  await click('#sessions button')
  assert.deepEqual(await download('#export'),data)
  page.once('dialog',async d=>await d.accept())
  await click('#delete')
  await waitText('sessions','No recordings')
  console.log('Graph controls, pause, recording, audio, events, CSV, rename, reload and delete passed')
  await click('#state')
  await click('#demo')
  await click('#state')
  await page.fill('#host','0.0.0.0')
  await click('#connect')
  await waitText('network','IPv4')
  await page.fill('#host','192.168.4.1')
  await click('#connect')
  await waitText('source','GPIO 32')
  assert.equal(await text('#state'),'Live')
  assert.equal(await text('#adc'),'2800')
  assert.match(await text('#stats'),/Missed ticks 12.*Buffer losses 24/)
  await click('#record')
  await page.waitForTimeout(360)
  packet.writeUInt32LE(13,0)
  await waitText('log','Timing gap')
  const previousConnections=connections
  socket.close()
  await waitText('recInfo','Interrupted')
  const rows=(await download('#csv')).slice(1)
  assert.ok(rows.length>0 && rows.every(([i,t,m,d,s,r,x],n)=>+i===n && +s===0 && +d===24 && +x===(n%2?2800:1200)))
  await waitText('state','Live')
  assert.ok(connections>previousConnections)
  packet.writeUInt32LE(1,8)
  await waitText('source','Simulation')
  await click('#state')
  await click('#demo')
  await waitText('state','Demo')
  assert.deepEqual(errors,[])
  console.log('Simulated board passed, including counters, gaps, reconnect and simulation flag')
} finally {
  await browser.close()
  for(const ws of board.clients) ws.terminate()
  board.close()
  server.httpServer.close()
}
