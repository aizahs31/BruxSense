import { openSocket, type Socket } from './wifi.ts'
import { type Packet, address, decode, demoFrame, frameMs } from './signal.ts'

export type Status='Demo'|'Live'|'Connecting'|'Reconnecting'|'Waiting'|'Offline'
export class Stream {
  status:Status='Offline'
  private socket?:Socket
  private timer?:number
  private timeout?:number
  private retry?:number
  private last=0
  private failures=0
  board=''
  private receive:(packet:Packet)=>void
  private update:(state:Status,reason:string)=>void
  constructor(receive:(packet:Packet)=>void, update:(state:Status,reason:string)=>void) {
    this.receive=receive
    this.update=update
  }
  private change(state:Status, reason='') {
    this.status=state
    this.update(state,reason)
  }
  close() {
    window.clearInterval(this.timer)
    window.clearInterval(this.timeout)
    window.clearTimeout(this.retry)
    const s=this.socket
    this.socket=undefined
    s?.close()
  }
  demo() {
    this.close()
    this.board=''
    this.change('Demo')
    let index=0
    const tick=()=>this.receive(decode(demoFrame(index++)))
    for(let i=0;i<50;i++) tick()
    this.timer=window.setInterval(tick,frameMs)
  }
  connect(host:string) {
    const url=address(host)
    this.close()
    this.board=host
    this.failures=0
    this.open(url)
  }
  private open(url:string) {
    if(!this.failures)this.change('Connecting')
    let socket:Socket
    this.last=performance.now()
    let invalid=0
    const retry=(reason:string)=>{
      if(socket!==this.socket) return
      this.close()
      this.change('Reconnecting',reason)
      this.failures++
      this.retry=window.setTimeout(()=>this.open(url),Math.min(this.failures,5)*1000)
    }
    const receive=(buf:ArrayBuffer)=>{
      if(socket!==this.socket) return
      let packet:Packet
      try { packet=decode(buf) }
      catch {
        if (++invalid===1) this.change('Waiting','Unreadable data. Check that the sketch sends 172-byte packets.')
        return
      }
      invalid=0
      this.failures=0
      this.last=performance.now()
      if(this.status!=='Live') this.change('Live')
      this.receive(packet)
    }
    try {
      socket=openSocket(url,receive,()=>retry('Check ESP32-Graph and local network access.'))
      this.socket=socket
    } catch {
      this.change('Offline','The local connection was blocked. Check network permissions.')
      return
    }
    this.timeout=window.setInterval(()=>{
      if(socket!==this.socket) return
      const elapsed=performance.now()-this.last
      if(elapsed>4000) retry('Stream timeout. Check the board address and Wi-Fi.')
      else if(elapsed>1200 && this.status!=='Waiting') this.change('Waiting','Waiting for data on port 81.')
    },400)
  }
}
