import { startTour,resumeTour } from './tour.ts'
import { artwork,animateCable } from './clay.ts'
import './setup.css'
import { button,el,input,put,toast } from './ui.ts'
import { native,preview } from './wifi.ts'
import { androidMonitor,iosCapture,setupPreference,confirmPreference } from './monitor.ts'
import type { Status } from './stream.ts'

const screens={
  intro:['Let’s get set up','See your ESP32 signal live, record activity and set alerts.','Bench use only. Peaks do not identify grinding.'],
  choice:['Where are you starting?','Choose the setup that matches your board.'],
  identify:['Identify your boards','Classic ESP32 Dev Module and Muscle BioAmp Patchy v0.2 only. Follow the printed pin labels.','Stop if you have an ESP32-S3. Keep pads off skin. Without a meter and resistors, leave the sensor disconnected.'],
  ground:['Connect the ground','With power unplugged, connect black GND to board GND. Leave red VCC and D32 disconnected.','White REF is a separate pad snap. Never connect it to GND or a GPIO pin.'],
  divider:['Build the divider','With power off, wire yellow OUT through two 10 kΩ resistors in series to the same GND.','Never connect OUT directly to D32. The divider provides no body isolation.'],
  voltage:['Check the voltage','Power from a bank disconnected from its charger. Measure 5 V against GND. Use VIN only if verified as a regulated 5 V output.','Unplug before attaching red VCC. Power up and measure OUT and the junction against GND. Stop unless the junction reads half of OUT.'],
  pin:['Connect GPIO 32','Unplug power again. Connect only the verified junction to D32.','Leave the pads off skin. Never charge the power bank during a test.'],
  power:['Power up your board','Connect your ESP32 to a power bank disconnected from its charger.','Keep pads off skin. Unplug power before changing wires.'],
  wifi:['Connect to your ESP32','Your ESP32 creates its own Wi-Fi network. Stay connected even without internet.'],
  permission:androidMonitor?['Keep monitoring','Continue receiving readings when your screen is locked.','Starts with live data and uses more battery. Tap Stop in the notification to switch it off.']:
    iosCapture?['Recording notifications','Get notified when a recording ends or is interrupted.','iPhone allows limited time to finish a recording. Keep the app visible for continuous readings and alerts.']:
    ['Background monitoring','Use the installed app to set up monitoring or recording notifications.'],
  tour:['Explore your monitor','See what each control does, right on the monitor. Your settings stay the same.']
}
type Step=keyof typeof screens
const wiring:Step[]=['identify','ground','divider','voltage','pin']
const setup=el('setup')
const next=button('nextStep'), back=button('prevStep'), skip=button('skipSetup')
const secondary=button('secondary'), preference=input('allowMonitor')
const progressKey='studio-guide-v7'
let step:Step='intro', build=false, powered=false, pending=false, replay=false
let route:Step[]=[]
let connection:Status='Offline', joining=false, blocked=false, failed=false
const inMotion=()=>!matchMedia('(prefers-reduced-motion: reduce)').matches
export const inSetup=()=>!setup.hidden

function path():Step[]{
  return ['intro','choice',...(build?wiring:[]),...(powered?[]:['power'] as Step[]),'wifi','permission','tour']
}
function controls(){
  const wifi=step==='wifi', live=connection==='Live'
  const busy=pending || joining
  skip.disabled=back.disabled=secondary.disabled=busy
  next.hidden=step==='choice'
  next.disabled=busy || (wifi && !live && !preview && blocked)
  preference.disabled=pending || (iosCapture && setupPreference())
  const action=step==='choice'?'Already powered? Go to Wi-Fi':
    step==='tour'?'Open monitor':wifi && !live && !preview?'Continue offline':''
  secondary.hidden=!action
  put('secondary',action)
  put('nextLabel',step==='intro'?'Get started':step==='tour'?'Show me around':
    step==='power'?'Next · Wi-Fi':
    wifi && !live && !preview?(joining?'Joining…':failed?'Try again':native?'Join ESP32-Graph':'Check connection'):
    step==='permission' && preference.checked && !setupPreferenceConfirmed()?'Allow and continue':'Continue')
}
function setupPreferenceConfirmed(){
  return androidMonitor?input('bg').checked:iosCapture && setupPreference()
}
export function setupStatus(host:string,status:Status,message:string,busy:boolean,unavailable:boolean,joinError:boolean){
  connection=status
  joining=busy
  blocked=unavailable
  const live=status==='Live'
  failed=!busy && !live && (joinError || status==='Reconnecting' || status==='Offline' && !!message || status==='Waiting' && message.includes('Unreadable'))
  const phase=live?'live':busy?'approval':failed?'failed':status==='Connecting'?'connecting':status==='Waiting'?'checking':'ready'
  setup.dataset.signal=phase
  put('setupHost',host+' · Port 81')
  put('setupStatus',preview?'Use the installed app to join ESP32-Graph.':live?'Connected · Live readings':busy?'Approve the Wi-Fi request on your phone.':message)
  button('setupCheck').disabled=unavailable || busy
  button('setupCheck').hidden=!native || live
  controls()
}
function remember(){
  try{localStorage.setItem(progressKey,JSON.stringify({step,build,powered,replay}))}catch{}
}

type Options={join:()=>void,check:()=>void,autoCheck:()=>void,finish:()=>void,canOpen:()=>boolean,refresh:()=>void}
let options:Options
function show(target:Step){
  const reverse=route.indexOf(target)<route.indexOf(step) && route.includes(target)
  step=target
  if(step==='choice'){build=powered=false}
  route=path()
  const index=route.indexOf(step)
  setup.hidden=false
  el('monitor').hidden=true
  document.title='Setup'
  setup.dataset.step=step
  setup.dataset.tone=step==='intro'?'sun':step==='permission' || step==='choice'?'lilac':
    step==='wifi'?'peach':wiring.includes(step)?'mint':'sky'
  el('progress').innerHTML=route.map((_,i)=>'<span class="'+(i<index?'past':i===index?'here':'')+'"></span>').join('')
  const [title,text,note]=screens[step]
  put('stepName','Step '+(index+1)+' of '+route.length)
  put('guideTitle',title)
  put('instruction',text)
  put('safety',note || '')
  el('art').innerHTML=artwork(step)
  el('paths').hidden=step!=='choice'
  el('wifiOptions').hidden=step!=='wifi'
  el<HTMLDetailsElement>('wifiGuide').open=false
  el('permissionOptions').hidden=step!=='permission' || !(androidMonitor || iosCapture)
  if(step==='permission')preference.checked=setupPreference()
  back.hidden=index===0
  remember()
  options.refresh()
  if(step==='wifi')options.autoCheck()
  if(step==='power')animateCable()
  if(inMotion())for(const id of ['art','guideCopy']){
    el(id).animate([{opacity:0,transform:'translateX('+(reverse?-24:24)+'px)'},{opacity:1,transform:'translateX(0)'}],{duration:350,easing:'ease-out'})
  }
  controls()
  el('guideTitle').focus({preventScroll:true})
  window.scrollTo(0,0)
}
export function setupBack(){
  if(!inSetup())return false
  if(!back.disabled && !back.hidden)show(route[route.indexOf(step)-1])
  return true
}
function finish(){
  if(pending || joining)return
  try{
    localStorage.setItem('studio-setup','1')
    localStorage.removeItem(progressKey)
  }catch{}
  setup.hidden=true
  el('monitor').hidden=false
  document.title='Signal Studio · Monitor'
  window.scrollTo(0,0)
  options.finish()
}
function advance(){
  const target=route[route.indexOf(step)+1]
  if(target)show(target)
  else finish()
}
async function proceed(swipe=false){
  if(pending || joining || step==='choice')return
  if(step==='wifi' && connection!=='Live' && !preview){
    if(swipe)advance()
    else if(!blocked)(native?options.join:options.check)()
    return
  }
  if(step==='permission' && (androidMonitor || iosCapture)){
    // Swiping must never trigger an OS prompt or silently grant permission.
    if(swipe && preference.checked){advance();return}
    pending=true
    controls()
    const ok=await confirmPreference(preference.checked)
    pending=false
    if(!ok){
      preference.checked=false
      controls()
      return
    }
  }
  if(step==='tour'){
    finish()
    if(!swipe)startTour()
    return
  }
  advance()
}
export function initSetup(callbacks:Options){
  options=callbacks
  put('switchText',androidMonitor?'Background monitoring':'Recording notifications')
  put('accessHint',!native?'Use Wi-Fi settings on your phone to select ESP32-Graph.':iosCapture?'Approve Wi-Fi and Local Network access to receive readings.':
    'Allow Nearby devices or Location access if Android requests it. Stay connected to ESP32-Graph without internet.')
  preference.onchange=controls
  button('assembled').onclick=()=>{build=powered=false;show('power')}
  button('buildSensor').onclick=()=>{powered=false;build=true;show('identify')}
  button('setupCheck').onclick=options.check
  skip.onclick=finish
  back.onclick=setupBack
  next.onclick=()=>void proceed()
  secondary.onclick=()=>{
    if(step==='choice'){build=false;powered=true;show('wifi')}
    else if(step==='tour')finish()
    else advance()
  }
  let drag:{x:number,y:number,id:number}|undefined
  setup.addEventListener('pointerdown',e=>{
    drag=e.isPrimary && !(e.target as Element).closest('button,summary,input,label')?{x:e.clientX,y:e.clientY,id:e.pointerId}:undefined
    if(drag)setup.setPointerCapture(e.pointerId)
  })
  setup.addEventListener('pointercancel',()=>{drag=undefined})
  setup.addEventListener('pointerup',e=>{
    if(!drag || drag.id!==e.pointerId)return
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y
    drag=undefined
    if(Math.abs(dx)<52 || Math.abs(dx)<1.6*Math.abs(dy))return
    if(dx>0)setupBack()
    else void proceed(true)
  })
  button('setupGuide').onclick=()=>{
    if(!options.canOpen()){toast('Finish recording or joining Wi-Fi before reopening setup.');return}
    build=powered=false
    replay=true
    show('intro')
  }
  let done=false
  try{
    done=localStorage.getItem('studio-setup')==='1'
    const saved=JSON.parse(localStorage.getItem(progressKey)||'null')
    if(saved && (!done || saved.replay===true)){
      build=saved.build===true
      powered=!build && saved.powered===true
      replay=saved.replay===true
      if(path().includes(saved.step))step=saved.step
      else if(['views','threshold','records'].includes(saved.step))step='tour'
    }
  }catch{}
  button('replayTour').onclick=()=>{
    if(!options.canOpen()){toast('Finish recording or joining Wi-Fi before starting the tour.');return}
    startTour()
  }
  if(done && !replay){
    finish()
    if(options.canOpen())resumeTour()
  }
  else show(step)
}
