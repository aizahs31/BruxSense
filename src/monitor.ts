import { Capacitor,registerPlugin } from '@capacitor/core'
import { log,resetAlert } from './alerts.ts'
import { type Session,save } from './records.ts'
import { type Batch,decode,maxFrames } from './signal.ts'
import { input,num,el,put,toast } from './ui.ts'

type Item={key:string,frames:number}
type Settings=ReturnType<typeof settings>
type State={
  backgroundPreferred?:boolean, running:boolean, recording:boolean, frames:number, settings?:Settings, files:Item[],
  events:{id:number,kind:string,value:string,time:number}[]
}
interface MonitorPlugin {
  authorize():Promise<void>
  enable(params:Settings):Promise<void>
  disable():Promise<void>
  configure(params:Settings):Promise<void>
  record(options:{start:boolean}):Promise<void>
  status(options:{after:number}):Promise<State>
  read(options:{key:string,offset:number}):Promise<{data:string}>
  acknowledge(options:{key:string}):Promise<void>
}
const plugin=registerPlugin<MonitorPlugin>('BackgroundMonitor')
const available=Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('BackgroundMonitor')
export const androidMonitor=available && Capacitor.getPlatform()==='android'
export const iosCapture=available && Capacitor.getPlatform()==='ios'
export let monitoring=false, nativeRecording=false
let initialized=false, wanted=false, live=false, busy=false, lastEvent=0, enabledNotice=false
let foregroundCapture=false, lastError='', nextImport=0
let update:(recording:boolean,frames:number,saved?:Session)=>void=()=>{}
let sourceControls=()=>{}
export const locked=()=>monitoring || busy
export const nativeReady=()=>monitoring || iosCapture
const toggle=input('bg')
let preference:boolean|undefined
export function setupPreference(){
  return androidMonitor ? (monitoring || wanted || (preference ?? true)) : enabledNotice
}
export async function confirmPreference(enabled:boolean){
  if(!androidMonitor && !enabled)return true
  if(androidMonitor && (enabled !== (monitoring || wanted) || preference!==enabled))await permission(enabled)
  if(iosCapture && enabled && !enabledNotice)await permission(true)
  return !lastError
}


function settings(){
  return {threshold:num('threshold'),hold:num('hold'),cool:num('cool'),vol:num('vol'),
    dur:num('dur'),vib:input('vib').checked,arm:input('arm').checked}
}
function restore(values:Settings){
  for(const [id,v] of Object.entries(values)){
    if(typeof v==='boolean')input(id).checked=v
    else {input(id).value=String(v);input(id).dispatchEvent(new Event('input'))}
  }
  put('enabled',values.arm?'On':'Off')
}
function render(){
  const selected=wanted || monitoring
  toggle.checked=selected
  toggle.disabled=busy || nativeRecording || foregroundCapture
  const help=lastError || (monitoring?'Active · Use Stop in the ongoing notification to end monitoring.':
    wanted?'Ready · Starts when the board sends live data.':'Monitor while locked. Requires a notification and uses more battery.')
  put('bgHelp',help)
  const ok=selected || enabledNotice
  el('permissionStatus').dataset.ok=ok?'yes':'no'
  put('permissionStatus',lastError || (androidMonitor && selected?help:enabledNotice?'Recording notifications are on.':''))
  sourceControls()
}
export function setLocalCapture(active:boolean){
  foregroundCapture=active
  toggle.disabled=busy || active || nativeRecording
  if(!active)void startIfReady()
}
function fail(e:unknown){
  lastError=e instanceof Error?e.message:'Unable to enable background operation.'
  wanted=false
  render()
}
async function startIfReady(){
  if(!androidMonitor || !wanted || !live || busy || document.hidden || foregroundCapture)return
  busy=true
  render()
  try{
    await plugin.enable(settings())
    monitoring=true
    wanted=false
    resetAlert(true)
    put('msg','Monitoring continues when locked. Alerts follow the switches above.')
    await poll()
  }catch(e){fail(e)}
  finally{busy=false;render()}
}
export function setLive(value:boolean){
  live=value
  if(value)void startIfReady()
}
async function permission(enable:boolean){
  if(busy)return
  busy=true
  lastError=''
  render()
  try{
    if(enable){
      await plugin.authorize()
      if(androidMonitor)preference=wanted=true
      else enabledNotice=true
    }else{
      preference=wanted=false
      await plugin.disable()
      await poll()
    }
  }catch(e){fail(e)}
  finally{busy=false;render()}
  await startIfReady()
}
export async function recordNative(start:boolean){
  await plugin.record({start})
  await poll()
}
async function importFile({key,frames}:Item) {
  // Native rows have a big-endian phone time and RMS, then the untouched packet.
  if(!/^[0-9a-f-]{36}\.(done|part)$/i.test(key) || !Number.isInteger(frames) || frames<1 || frames>maxFrames)throw Error()
  const rows:Batch[]=[]
  while(rows.length<frames){
    const {data}=await plugin.read({key,offset:rows.length})
    const raw=Uint8Array.from(atob(data),c=>c.charCodeAt(0))
    if(!raw.length || raw.length%188 || raw.length/188+rows.length>frames)throw Error()
    const view=new DataView(raw.buffer)
    for(let i=0;i<raw.length;i+=188){
      const received=view.getUint32(i)*4294967296+view.getUint32(i+4)
      const rms=view.getFloat64(i+8)
      const packet=decode(raw.buffer.slice(i+16,i+188))
      if(!Number.isFinite(rms) || (rows.length && rows[0].simulation!==packet.simulation))throw Error()
      rows.push({...packet,received,rms})
    }
  }
  const start=rows[0].received
  const source=rows[0].simulation?'ESP32 simulation':'GPIO 32'
  const title=source+' · '+new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(start)
  const session:Session={id:'native-'+key.slice(0,36),source,start,title,count:frames,interrupted:key.endsWith('.part')}
  await save(session,rows)
  update(nativeRecording,0,session)
  await plugin.acknowledge({key})
}
let pending:Promise<void>|undefined
async function sync(){
  const state=await plugin.status({after:lastEvent})
  if(androidMonitor){
    preference=state.backgroundPreferred
    // Restore only at launch. A timeout or Stop must never immediately restart a service.
    if(!initialized && !state.running && preference)wanted=true
    if(preference===false && !busy)wanted=false
  }
  const serviceChanged=monitoring!==state.running
  if(serviceChanged){
    monitoring=state.running
    wanted=false
    if(monitoring && state.settings)restore(state.settings)
    resetAlert(true)
    put('msg',monitoring?'Monitoring continues when locked.':'Background monitoring stopped. Keep the app visible.')
  }
  for(const e of state.events){
    log(e.kind,e.value,e.time)
    lastEvent=e.id
  }
  const changed=state.recording!==nativeRecording
  nativeRecording=state.recording
  if(changed || nativeRecording)update(nativeRecording,state.frames)
  if(!initialized || changed || serviceChanged)render()
  initialized=true
  if(Date.now()>=nextImport){
    for(const file of state.files){
      try{await importFile(file)}
      catch{
        nextImport=Date.now()+30000
        toast('Recording still on device. Check free space to finish saving.')
      }
    }
  }
}
async function poll(){
  if(!available)return
  if(pending)await pending
  if(!pending)pending=sync().catch(()=>{put('bgHelp','Status unavailable. Check the monitoring notification.')}).finally(()=>{pending=undefined})
  await pending
}
export function bindCapture(listener:typeof update){update=listener}
export async function initMonitor(onChange:()=>void){
  sourceControls=onChange
  if(!available)return
  el('bgRow').hidden=!androidMonitor
  toggle.onchange=()=>void permission(toggle.checked)
  for(const id of Object.keys(settings())){
    input(id).addEventListener('change',()=>{
      if(monitoring)void plugin.configure(settings()).catch(()=>toast('Could not update background alerts.'))
    })
  }
  await poll()
  window.setInterval(()=>{if(!document.hidden && !pending)void poll()},900)
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden){void poll();void startIfReady()}
  })
}
