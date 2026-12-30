import { test } from 'node:test'
import assert from 'node:assert/strict'
import { address, decode, demoFrame, frameMs, maxFrames, frameLength, Trace, Crossing, sampleCsv } from '../src/signal.ts'

test('Only private network addresses on the board WebSocket port',()=>{
  assert.equal(address('192.168.4.1'),'ws://192.168.4.1:81/')
  assert.equal(address('172.31.23.5'),'ws://172.31.23.5:81/')
  assert.equal(address('10.0.0.1'),'ws://10.0.0.1:81/')
  for (const host of ['8.8.8.8','192.168.4.1/','010.0.0.1','172.32.0.1','localhost','10.0.0.256','192.168.004.1','10.0.0.1@example.com']) {
    assert.throws(()=>address(host))
  }
})
test('Sketch format preserves large counters, mode and exact 12-bit values',()=>{
  const bytes=Buffer.alloc(172)
  bytes.writeUInt32LE(0xfedcba98,0)
  bytes.writeUInt32LE(0x12345678,4)
  bytes.writeUInt32LE(0,8)
  for(let i=0;i<80;i++)bytes.writeUInt16LE(i===79?4095:i*10,12+2*i)
  const packet=decode(bytes.buffer)
  assert.equal(packet.missed,0xfedcba98)
  assert.equal(packet.lost,0x12345678)
  assert.equal(packet.simulation,0)
  assert.deepEqual(Array.from(packet.adc),Array.from({length:80},(_,i)=>i===79?4095:i*10))
  assert.equal(frameMs,40)
  assert.equal(maxFrames*frameLength,600000)
})
test('Reject truncated, malformed, non-binary and out-of-range packets',()=>{
  for(const input of [null,'123',new ArrayBuffer(171),new ArrayBuffer(173)])assert.throws(()=>decode(input))
  for(const offset of [8,12,170]){
    const b=new ArrayBuffer(172)
    new DataView(b).setUint16(offset,4096,true)
    assert.throws(()=>decode(b))
  }
})
test('Simulator and RMS match the supplied double burst and baseline tracking',()=>{
  const trace=new Trace()
  let base=null, phase=0, peaks=0
  for(let packet=0; packet<200;packet++){
    const row=decode(demoFrame(packet))
    let sum=0
    for(const x of row.adc){
      const t=phase++/2000, f=t%2
      const a=28+1290*Math.exp(-((f-.65)**2)/.017)+800*Math.exp(-((f-1.3)**2)/.008)
      assert.equal(x,Math.trunc(2048+a*(.65*Math.sin(t*640)+.35*Math.sin(t*1230))))
      if(base===null)base=x
      base+=.02*(x-base)
      sum+=(x-base)**2
    }
    const rms=trace.add(row.adc)
    assert.equal(rms,Math.sqrt(sum/80))
    if(rms>350)peaks++
  }
  assert.ok(peaks>4)
  assert.equal(trace.count,10000)
  assert.equal(trace.p,6000)
  const paused=trace.snapshot()
  trace.add(new Uint16Array(80))
  assert.equal(paused.p,6000)
  assert.notDeepEqual(paused.raw,trace.raw)
  trace.reset()
  assert.equal(trace.add(new Uint16Array(80).fill(500)),0)
})
test('Threshold requires a hold, a dip to rearm, and elapsed cooldown',()=>{
  const gate=new Crossing()
  const check=(v,t)=>gate.update(v,350,160,4,t)
  for (const t of [0,40,80])assert.equal(check(350,t),false)
  assert.equal(check(350,120),true)
  assert.equal(check(500,4120),false)
  assert.equal(check(349,4160),false)
  for (const t of [4200,4240,4280])assert.equal(check(350,t),false)
  assert.equal(check(350,4320),true)
  check(349,4360)
  for(const t of [4400,4440,4480,4520])assert.equal(check(351,t),false)
  assert.equal(check(351,8320),true)
})
test('CSV rows use original sample index, batch metadata, RMS precision and ADC order',()=>{
  const row={...decode(demoFrame(0)),received:10001,rms:2.387}
  const csv=Array.from(sampleCsv([row,{...row,received:10041}])).join('').trim().split('\n')
  assert.equal(csv[0],'received_index,batch_unix_ms,missed_ticks,buffer_losses,simulation,ac_rms,adc')
  assert.equal(csv.length,161)
  assert.equal(csv[1],'0,10001,0,0,1,2.39,2048')
  assert.equal(csv[81],'80,10041,0,0,1,2.39,2048')
  assert.equal(csv[160].split(',').pop(),String(row.adc[79]))
})
