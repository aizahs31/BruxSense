import { tourBack } from './tour.ts'
import { initSetup,inSetup,setupBack,setupStatus } from './setup.ts'
import { initMonitor,monitoring,locked,setLive,iosCapture } from './monitor.ts'
import { native, preview, joinBoard, leaveBoard } from './wifi.ts'
import { App } from '@capacitor/app'
import { type Packet, address, frameLength } from './signal.ts'
import { Stream, type Status } from './stream.ts'
import { createPlot } from './chart.ts'
import { log, resetAlert, checkAlert } from './alerts.ts'
import { capture, stop, isRecording, setSource } from './capture.ts'
import { el, input, put, button, open, close, toast } from './ui.ts'

const plot=createPlot()
const stream=new Stream(receive,change)
const defaultHost='192.168.4.1'
let host=defaultHost
let joining=false, joinFeedback=''
let demo=false
let initialized=false, requested=false, attempted=false, verified=false
function grantLocalAccess(){
  requested=true
  try{localStorage.setItem('signal-local','yes')}catch{}
}
try{
  requested=localStorage.getItem('signal-local')==='yes'
  verified=localStorage.getItem('signal-verified')==='yes'
}catch{}
let last:Packet|undefined
let total=0, received=0, previous=performance.now(), lastTime=0
let backgrounded=false, note=''
function reset(newSource:boolean) {
  plot.reset(newSource)
  resetAlert(newSource)
  last=undefined
  lastTime=0
  if(newSource){
    total=received=0
    previous=performance.now()
    put('stats','')
    put('rate','—')
  }
}
function receive(packet:Packet){
  const now=performance.now(), stamp=Date.now()
  const {missed,lost,simulation,adc}=packet
  if(last && simulation!==last.simulation){
    if(isRecording())void stop(true)
    if(!monitoring)log('Source changed')
    reset(true)
  } else if(last && (now-lastTime>500 || last.missed!==missed || last.lost!==lost)) {
    if(!monitoring)log('Timing gap')
    reset(false)
  }
  if(!last){
    setSource(stream.status==='Demo'?'Demo':simulation?'ESP32 simulation':'GPIO 32')
    put('source',simulation?'Simulation':'GPIO 32 · Bench')
  }
  last=packet
  lastTime=now
  total+=frameLength
  received+=frameLength
  put('adc',adc[frameLength-1])
  put('stats','Received '+total+'   ·   Missed ticks '+missed+'   ·   Buffer losses '+lost)
  const rms=plot.add(adc)
  checkAlert(rms,now,monitoring)
  capture({...packet,received:stamp,rms})
}
function connectionInfo() {
  const unavailable=isRecording() || joining || locked()
  const prompt=locked() && !isRecording()?'Turn off background monitoring before changing sources.':joining?'Approve the Wi-Fi request on your phone.':joinFeedback || note
  const addressInfo=demo?'Using the built-in demo.':preview?'':stream.status+' · '+host+':81'
  put('network',isRecording()?'Stop recording to switch sources.':prompt || addressInfo)
  button('join').disabled=button('demo').disabled=unavailable
  button('connect').disabled=unavailable || preview
  input('host').disabled=unavailable || preview
  put('join',joining?'Joining…':'Join ESP32-Graph')
  const ready=stream.status==='Live' || stream.status==='Demo'
  const waiting=joining || !ready
  el('waiting').hidden=!waiting
  button('quickJoin').hidden=!native || unavailable
  button('pause').disabled=waiting
  put('waitingTitle',preview?'Live input needs the app':joining?'Joining ESP32-Graph':'Looking for your ESP32')
  if(inSetup()){
    const feedback=joining?prompt:joinFeedback || (attempted && !demo ? note || 'Looking for the board on port 81…':'')
    setupStatus(host,demo || !attempted ? 'Offline' : stream.status,feedback,joining,unavailable,!!joinFeedback)
  }
  const fallback=native?'Turn on the board and join its Wi-Fi.':'Join ESP32-Graph in Wi-Fi settings.'
  put('waitingHint',preview?'Open Signal Studio on your phone to connect to port 81.':joining?prompt:joinFeedback || fallback)
}
function change(status:Status, reason:string) {
  if(status==='Live' && !verified){
    verified=true
    try{localStorage.setItem('signal-verified','yes')}catch{}
  }
  setLive(status==='Live')
  put('state',status)
  button('state').dataset.status=status==='Live'?'live':status==='Demo'?'demo':'waiting'
  button('state').setAttribute('aria-label',status+' · Change signal source')
  if(status==='Live' || status==='Demo')joinFeedback=''
  note=reason
  if(status!=='Live' && status!=='Demo') {
    if(isRecording())void stop(true)
    if(last)log(status==='Waiting'?'Stream paused':'Disconnected')
    setSource(null)
    reset(false)
    put('source',preview?'Offline':host+':81')
    put('adc','—');put('rms','—')
    el('level').style.width='0'
  }
  connectionInfo()
}
setInterval(()=>{
  const t=performance.now()
  put('rate',Math.round(received*1000/(t-previous)))
  previous=t
  received=0
},1000)
try {
  const saved=localStorage.getItem('signal-host')
  if(saved){address(saved);host=saved}
} catch { /* Use the firmware default if stored settings are invalid. */ }
input('host').value=host
el('secure').hidden=!preview
el('wifiSetup').hidden=!native
el('manual').hidden=preview || native
const device=el<HTMLDialogElement>('device')
function startSource() {
  if(!initialized || backgrounded || joining || (inSetup() && !attempted))return
  if(iosCapture && !requested && !demo){change('Offline','Tap Join to allow access to the local network.');return}
  reset(true)
  if(demo){
    stream.demo()
    // The simulator pre-roll is only for the initial plot.
    received=0
    previous=performance.now()
  } else if(preview) change('Offline','')
  else {attempted=true;stream.connect(host)}
}
button('state').onclick=button('openBoard').onclick=()=>{
  input('host').value=host
  connectionInfo()
  open('device')
}
function selectBoard() {
  const value=input('host').value.trim()
  try { address(value) }catch(error){ put('network',(error as Error).message);return false }
  host=value
  try {localStorage.setItem('signal-host',host)}catch{}
  demo=false
  joinFeedback=''
  return true
}
el('connection').onsubmit=e=>{
  e.preventDefault()
  if(isRecording() || joining || locked() || preview || !selectBoard())return
  grantLocalAccess()
  close(device)
  startSource()
  window.scrollTo(0,0)
}
async function join() {
  if(isRecording() || joining || locked() || !native)return
  if(!device.open)input('host').value=host
  if(!selectBoard())return
  attempted=true
  joining=true
  stream.close()
  reset(true)
  change('Connecting','')
  if(device.open)close(device)
  window.scrollTo(0,0)
  try {
    const result=await joinBoard()
    grantLocalAccess()
    if(result?.settings)joinFeedback='Select ESP32-Graph in Wi-Fi settings, then return here.'
    else log('Wi-Fi request accepted')
  } catch(e) {
    joinFeedback=e instanceof Error ? e.message : 'Could not join. Check Wi-Fi and retry.'
    log('Wi-Fi request failed')
  } finally {
    joining=false
    startSource()
  }
}
button('quickJoin').onclick=button('join').onclick=join
button('demo').onclick=()=>{
  if(isRecording() || joining || locked())return
  demo=true
  stream.close()
  if(native)void leaveBoard().catch(()=>{})
  close(device)
  startSource()
  window.scrollTo(0,0)
}
function background() {
  if(backgrounded)return
  backgrounded=true
  setLive(false)
  if(isRecording())void stop(true)
  stream.close()
  log('App hidden')
}
function foreground(){
  if(!backgrounded || document.hidden)return
  backgrounded=false
  log('App visible')
  startSource()
}
document.addEventListener('visibilitychange',()=>document.hidden?background():foreground())
window.addEventListener('pagehide',background)
window.addEventListener('pageshow',foreground)
if(native) {
  void App.addListener('pause',background)
  void App.addListener('resume',foreground)
  void App.addListener('backButton',()=>{
    const d=document.querySelector<HTMLDialogElement>('dialog[open]')
    if(tourBack() || setupBack())return
    if(d)close(d)
    else if(isRecording())toast('Stop recording before leaving Signal Studio.')
    else void App.minimizeApp()
  })
}

async function boot(){
  await initMonitor(connectionInfo)
  initialized=true
  initSetup({
    join,
    autoCheck:()=>{
      if(!verified || !requested || attempted || demo || joining || locked() || isRecording() || preview)return
      attempted=true
      startSource()
    },
    check:()=>{
      if(joining || locked() || isRecording() || preview)return
      grantLocalAccess()
      attempted=true
      demo=false
      joinFeedback=''
      startSource()
    },
    finish:()=>{
      if(stream.status!=='Live' && stream.status!=='Demo')startSource()
      connectionInfo()
    },
    canOpen:()=>!joining && !isRecording(),
    refresh:connectionInfo
  })
}
void boot()
