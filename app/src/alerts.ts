import { Haptics } from '@capacitor/haptics'
import { Capacitor } from '@capacitor/core'
import { Crossing } from './signal.ts'
import { exportCSV } from './records.ts'
import { input, num, button, el, put, toast } from './ui.ts'

const native=Capacitor.isNativePlatform()
const settings=[
  ['threshold','RMS threshold',10,1500,10,350,'counts','RMS measures signal strength over 40 ms. Lower the limit to pick up weaker signals.'],
  ['hold','Minimum activity',40,1000,40,160,'ms','How long the signal must stay at or above the limit. Increase it to ignore brief spikes.'],
  ['cool','Cooldown',1,30,1,4,'s','Wait this long before another event. The signal must also dip below the limit before it can trigger again.'],
  ['vol','Volume',0,100,1,12,'%','Sets beep loudness. Your phone’s media volume also matters.'],
  ['dur','Beep length',50,800,50,150,'ms','How long each beep and optional vibration last. 1,000 ms is one second.']
] as const
for(const [id,title,min,max,step,val,unit,help] of settings){
  const label=document.createElement('label')
  label.innerHTML='<output id="'+id+'Out"></output><input type="range" id="'+id+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+val+'"><small>'+help+'</small>'
  label.prepend(title)
  el(['cool','vol','dur'].includes(id)?'advanced':'basic').append(label)
  const sync=()=>{
    put(id+'Out',num(id)+' '+unit)
    if(id==='threshold')put('limit',num(id))
  }
  input(id).oninput=sync
  sync()
}
const syncGate=()=>put('gateOut',num('gate')+' counts')
input('gate').oninput=syncGate
syncGate()

let audio:AudioContext|undefined
const logs:string[][]=[]
const detector=new Crossing()
const arm=input('arm'), vib=input('vib')
export function log(kind:string,value='',time=Date.now()){
  const d=new Date(time)
  const iso=d.toISOString()
  const before=logs.findIndex(item=>item[0]<=iso)
  const position=before<0?logs.length:before
  logs.splice(position,0,[iso,kind,value])
  logs.length=Math.min(100,logs.length)
  put('entries',logs.length)
  const row=document.createElement('div')
  row.textContent=d.toLocaleTimeString()+' · '+kind+' '+value
  el('log').insertBefore(row,el('log').children.item(position))
  if(el('log').children.length>100)el('log').lastChild!.remove()
}

async function unlock(){
  if(!audio || audio.state==='closed') audio=new AudioContext()
  await audio.resume()
  if(audio.state!=='running') throw Error()
}
function beep(){
  if(audio?.state!=='running'){put('msg','Audio suspended. Tap Test beep.');return}
  const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime,end=t+num('dur')/1000
  o.frequency.value=740
  g.gain.setValueAtTime(0,t)
  g.gain.linearRampToValueAtTime(num('vol')*.0015,t+.01)
  g.gain.setValueAtTime(num('vol')*.0015,end-.015)
  g.gain.linearRampToValueAtTime(0,end)
  o.connect(g).connect(audio.destination)
  o.start(t);o.stop(end)
  put('msg','Tone requested · Check media volume')
  if(vib.checked) {
    if(native) void Haptics.vibrate({duration:num('dur')}).catch(()=>put('msg','Vibration unavailable'))
    else if(!navigator.vibrate?.(num('dur'))) put('msg','Vibration unavailable or blocked')
  }
}
vib.disabled=!native && !navigator.vibrate
if(vib.disabled)put('vhelp','Vibration unavailable in this browser.')
if(Capacitor.getPlatform()==='ios')put('vhelp','Add a vibration. iOS controls its duration.')
button('test').onclick=async()=>{
  try{await unlock();beep();log('Manual test')}catch{put('msg','Audio unavailable')}
}
arm.onchange=async()=>{
  detector.reset()
  if(!arm.checked){put('msg','Alerts off');put('enabled','Off');return}
  try{
    await unlock()
    if(arm.checked){put('msg',input('bg').checked?'Enabled · Check media volume':'Enabled · Keep Signal Studio visible');put('enabled','On')}
  }catch{arm.checked=false;put('msg','Audio unavailable');put('enabled','Off')}
}

export function resetAlert(newSource:boolean) {
  detector.reset()
  if(newSource)detector.next=0
}
export function checkAlert(rms:number,now:number,handled=false) {
  const threshold=num('threshold')
  put('rms',rms.toFixed(1))
  el('level').style.width=Math.min(100,rms/threshold*100)+'%'
  if(!handled && !document.hidden && detector.update(rms,threshold,num('hold'),num('cool'),now)){
    log('RMS crossing',rms.toFixed(1))
    if(arm.checked)beep()
  }
}
button('events').onclick=async()=>{
  const rows=['utc,event,value\n',...logs.slice().reverse().map(x=>x.join(',')+'\n')]
  try{await exportCSV('events-'+Date.now()+'.csv',rows)}
  catch(e){if(!/cancel/i.test(String(e)))toast('Unable to save events CSV.')}
}
