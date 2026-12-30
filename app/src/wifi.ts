import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'

interface WiFiPlugin {
  join(): Promise<{settings?:boolean} | undefined>
  leave(): Promise<void>
  openStream(options:{id:string,host:string}): Promise<void>
  closeStream(options:{id:string}): Promise<void>
  addListener(name:'stream',listener:(data:{id:string,packet?:string,closed?:boolean})=>void): Promise<PluginListenerHandle>
}
const boardWiFi=registerPlugin<WiFiPlugin>('BoardWiFi')
export const native=Capacitor.isNativePlatform()
export const preview=!native && location.protocol==='https:'
export const joinBoard=()=>boardWiFi.join()
export const leaveBoard=()=>boardWiFi.leave()

export type Socket={close:()=>void}
let serial=Date.now()
// Android can keep cellular as the default route while providing a separate
// local-only network. Its socket must use the Wi-Fi network's socket factory.
export function openSocket(url:string,packet:(data:ArrayBuffer)=>void,fail:()=>void):Socket {
  if(Capacitor.getPlatform()!=='android' && !(Capacitor.getPlatform()==='ios' && Capacitor.isPluginAvailable('BackgroundMonitor'))){
    const ws=new WebSocket(url)
    ws.binaryType='arraybuffer'
    ws.onmessage=e=>packet(e.data)
    ws.onerror=ws.onclose=fail
    return ws
  }
  const id=String(++serial)
  const host=new URL(url).hostname
  let closed=false, listener:PluginListenerHandle|undefined
  async function start(){
    listener=await boardWiFi.addListener('stream',e=>{
      if(closed || e.id!==id)return
      if(e.closed){fail();return}
      const bytes=atob(e.packet || '')
      const data=new Uint8Array(bytes.length)
      for(let i=0;i<data.length;i++)data[i]=bytes.charCodeAt(i)
      packet(data.buffer)
    })
    if(closed){await listener.remove();return}
    await boardWiFi.openStream({id,host})
  }
  void start().catch(()=>{if(!closed)fail()})
  return {close(){
    closed=true
    void listener?.remove().catch(()=>{})
    void boardWiFi.closeStream({id}).catch(()=>{})
  }}
}
