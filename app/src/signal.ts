// The sketch packs little-endian counters before 80 ADC readings at 2 kHz.
export const sampleRate = 2000
export const frameLength = 80
export const frameMs = frameLength * 1000 / sampleRate
export const maxFrames = 5 * 60000 / frameMs

export interface Packet {
  missed: number
  lost: number
  simulation: number
  adc: Uint16Array
}
export interface Batch extends Packet {
  received: number
  rms: number
}

export function address(host:string) {
  const parts = host.split('.')
  const [a,b] = parts.map(Number)
  if (parts.length !== 4 || parts.some(p => !/^(0|[1-9]\d{0,2})$/.test(p) || +p > 255) ||
      !(a===10 || (a===192 && b===168) || (a===172 && b>=16 && b<=31)))
    throw new Error('Enter the local IPv4 address shown under Router or Gateway in Wi-Fi settings.')
  return 'ws://'+host+':81/'
}

export function decode(buf:ArrayBuffer): Packet {
  if (!(buf instanceof ArrayBuffer) || buf.byteLength!==172) throw new Error('Expected 172 bytes')
  const view=new DataView(buf)
  const missed=view.getUint32(0,true), lost=view.getUint32(4,true), simulation=view.getUint32(8,true)
  if (simulation>1) throw new Error('Unexpected mode')
  const adc=new Uint16Array(frameLength)
  for(let i=0;i<frameLength;i++){
    adc[i]=view.getUint16(12+2*i,true)
    if (adc[i]>4095) throw new Error('Expected a 12-bit sample')
  }
  return {missed,lost,simulation,adc}
}

// The double burst from StudioPreview, separate from the sketch's own TEST_MODE.
export function demoFrame(index:number) {
  const buf=new ArrayBuffer(172), view=new DataView(buf)
  view.setUint32(8,1,true)
  for(let j=0;j<frameLength;j++){
    const t=(index*frameLength+j)/sampleRate, f=t%2
    const amp=28+1290*Math.exp(-((f-.65)**2)/.017)+800*Math.exp(-((f-1.3)**2)/.008)
    view.setUint16(12+j*2,2048+amp*(.65*Math.sin(t*640)+.35*Math.sin(t*1230)),true)
  }
  return buf
}

export class Trace {
  raw=new Uint16Array(sampleRate*5)
  ac=new Float32Array(this.raw.length)
  env=new Float32Array(this.raw.length)
  p=0
  count=0
  base:number|null=null

  add(a:Uint16Array) {
    const N=this.raw.length
    let sum=0
    for(const x of a){
      if(this.base===null) this.base=x
      this.base+=.02*(x-this.base)
      const y=x-this.base
      sum+=y*y
      this.raw[this.p]=x
      this.ac[this.p]=y
      this.p=(this.p+1)%N
    }
    const rms=Math.sqrt(sum/a.length)
    for(let i=1;i<=a.length;i++) this.env[(this.p+N-i)%N]=rms
    this.count=Math.min(this.count+a.length,N)
    return rms
  }
  reset(){ this.p=this.count=0; this.base=null }
  snapshot() {
    const copy=new Trace()
    copy.raw.set(this.raw)
    copy.ac.set(this.ac)
    copy.env.set(this.env)
    copy.p=this.p
    copy.count=this.count
    return copy
  }
}

export class Crossing {
  active=0
  latched=false
  next=0
  reset() {this.active=0; this.latched=false}
  update(rms:number,threshold:number,hold:number,cool:number,now:number) {
    if(rms<threshold) this.reset()
    else {
      this.active+=frameMs
      if(!this.latched && this.active>=hold && now>=this.next){
        this.latched=true
        this.next=now+cool*1000
        return true
      }
    }
    return false
  }
}

export function* sampleCsv(rows:Batch[]) {
  yield 'received_index,batch_unix_ms,missed_ticks,buffer_losses,simulation,ac_rms,adc\n'
  let i=0
  for(const row of rows) {
    const block=[row.received,row.missed,row.lost,row.simulation,row.rms.toFixed(2)].join(',')
    let lines=''
    for(const value of row.adc) lines+=(i++)+','+block+','+value+'\n'
    yield lines
  }
}
