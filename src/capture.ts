import { nativeReady,nativeRecording,recordNative,bindCapture,setLocalCapture,locked,monitoring } from './monitor.ts'
import { type Session, listSessions, readSession, save, erase, exportCSV, clearExportCache } from './records.ts'
import { type Batch, frameLength, maxFrames, sampleCsv } from './signal.ts'
import { button, el, input, put, open, close, toast } from './ui.ts'
import { log } from './alerts.ts'

const maxPending=50
const csv=button('csv')
const record=button('record')
let active:Session|null=null
let last:Session|null=null
let selected:Session|null=null
let pending:Batch[]=[]
let lock:WakeLockSentinel|undefined
let saving=false,ready=false
let source:Session['source']='Demo'
const dateFormat=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'})
void clearExportCache()
export function isRecording(){return !!active || nativeRecording}
export function setSource(label:Session['source']|null) {
  ready=!!label
  if(label)source=label
  record.disabled=saving || (!ready && !nativeRecording)
}
function markActive() {
  setLocalCapture(!!active)
  record.classList.toggle('active',isRecording())
  put('record',isRecording()?'Stop':'Record')
  record.disabled=saving || (!ready && !nativeRecording)
  csv.disabled=csv.hidden=isRecording()||!last
  button('join').disabled=isRecording() || locked()
  button('connect').disabled=isRecording() || locked()
  button('demo').disabled=isRecording() || locked()
}
function flush(interrupted:boolean) {
  const s=active!
  const rows=pending
  pending=[]
  s.count+=rows.length
  s.interrupted=interrupted
  return save({...s},rows)
}
function release() {
  void lock?.release()
  lock=undefined
  pending=[]
  active=null
  markActive()
}
function storageError() {
  put('recInfo','Storage error. Check Activity log for saved samples.')
  log('Storage error')
  void refreshHistory()
}
bindCapture((recording,frames,saved)=>{
  if(saved){
    if(!last || saved.start>=last.start)last=saved
    if(!isRecording())put('recInfo',saved.count*frameLength+' samples captured'+(saved.interrupted?' · Interrupted':''))
    void refreshHistory()
  }else if(recording)put('recInfo','Recording · '+frames*frameLength+' samples')
  else if(!active)put('recInfo','Recording stopped')
  markActive()
})
record.onclick=async()=>{
  if(active){void stop();return}
  if(saving || (!ready && !nativeRecording))return
  if(nativeRecording || (nativeReady() && source!=='Demo')){
    saving=true
    record.disabled=true
    try{await recordNative(!nativeRecording)}
    catch(e){toast(e instanceof Error?e.message:'Could not change recording.')}
    finally{saving=false;markActive()}
    return
  }
  if(locked() && !monitoring){toast('Wait for the notification request to finish.');return}
  const start=Date.now()
  const session={id:start.toString(36)+'-'+Math.random().toString(36).slice(2),title:source+' · '+dateFormat.format(start),source,start,count:0,interrupted:true}
  active=session
  navigator.wakeLock?.request('screen').then(result=>{
    if(active===session)lock=result
    else void result.release()
  }).catch(()=>{})
  markActive()
  put('recInfo','Recording · 0 samples')
  log('Recording started')
}
export function capture(batch:Batch){
  if(!active)return
  pending.push(batch)
  const count=active.count+pending.length
  if(count>=maxFrames || Date.now()-active.start>=300000){void stop();return}
  if(count%5===0)put('recInfo','Recording · '+count*frameLength+' samples')
  if(pending.length>=maxPending){
    const session=active
    void flush(true).catch(()=>{
      if(active===session){release();storageError()}
    })
  }
}
export async function stop(interrupted=false){
  if(!active)return
  const s=active
  if(!s.count && !pending.length){
    release()
    put('recInfo','No samples captured')
    return
  }
  saving=true
  const result=flush(interrupted)
  release()
  put('recInfo','Saving…')
  log(interrupted?'Recording interrupted':'Recording stopped')
  try {
    await result
    last=s
    put('recInfo',s.count*frameLength+' samples captured'+(interrupted?' · Interrupted':''))
    void refreshHistory()
  } catch { storageError() }
  finally { saving=false;markActive() }
}
async function download(s:Session, control:HTMLButtonElement){
  const feedback=control===csv?'recInfo':'exportStatus'
  control.disabled=true
  const before=el(feedback).textContent || ''
  put(feedback,'Preparing CSV…')
  try{
    const rows=await readSession(s.id)
    if(rows.length!==s.count)throw new Error('Missing batches')
    const prefix=s.source==='Demo'?'demo':s.source==='GPIO 32'?'gpio32':'esp32-simulation'
    await exportCSV('samples-'+prefix+'-'+s.start+'.csv',sampleCsv(rows))
    put(feedback,before)
  } catch(e){put(feedback,/cancel/i.test(String(e))?before:'Could not export CSV. Check device storage.')}
  finally{control.disabled=false}
}
csv.onclick=()=>{if(last)void download(last,csv)}
button('export').onclick=()=>{if(selected)void download(selected,button('export'))}
function describe(s:Session) {
  return s.source+' · '+s.count*frameLength+' samples'+(s.interrupted?' · Interrupted':'')
}
function manage(s:Session) {
  selected=s
  input('name').value=s.title
  put('summary',dateFormat.format(s.start)+' · '+describe(s))
  put('exportStatus','')
  open('manage')
}
el('editor').onsubmit=async e=>{
  e.preventDefault()
  const title=input('name').value.trim()
  if(!title || !selected)return
  try {
    await save({...selected,title})
    close(el('manage'))
    void refreshHistory()
  } catch {put('exportStatus','Unable to rename.')}
}
button('delete').onclick=async()=>{
  if(!selected || !confirm('Delete this saved recording from this device?'))return
  try{
    await erase(selected)
    if(last?.id===selected.id){
      last=null
      markActive()
      if(!active)put('recInfo','Up to 5 min per recording')
    }
    close(el('manage'))
    void refreshHistory()
  }catch{put('exportStatus','Unable to delete.')}
}
async function refreshHistory(){
  try {
    const sessions=(await listSessions()).filter(s=>s.id!==active?.id)
    const rows=sessions.map(s=>{
      const b=document.createElement('button'),info=document.createElement('small')
      b.textContent=s.title
      info.textContent=describe(s)
      b.append(info)
      b.onclick=()=>manage(s)
      return b
    })
    el('sessions').replaceChildren(...(rows.length?rows:['No recordings yet']))
  } catch {put('sessions','Storage unavailable.')}
}
el('history').ontoggle=()=>void refreshHistory()
void refreshHistory()
