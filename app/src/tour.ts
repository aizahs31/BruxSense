import {button,close,el,open,put} from './ui.ts'
import './tour.css'

const tips=[
  ['view','Choose a signal view','Raw shows the original readings. Filtered quiets small wiggles. RMS shows signal strength over 40 ms.'],
  ['plus','Zoom in on a peak','Tap + to spread a shorter stretch of time across the graph. Tap − to see more history.'],
  ['span','Set the time window','Choose 100 ms to inspect a spike or 5 s to compare peaks. Your recording keeps the same sample rate.'],
  ['pause','Freeze the plot','Pause holds the trace still while readings and recordings continue. Resume returns to the latest signal.'],
  ['record','Record a session','Once readings arrive, tap Record to start. Tap Stop to save on your phone, or let it run for up to five minutes.'],
  ['arm','Enable phone alerts','Turn this on to hear a beep when a signal qualifies. With sound off, events still appear in the activity log.'],
  ['threshold','Adjust the threshold','Slide left to catch weaker signals. Increase Minimum activity to ignore brief spikes.'],
  ['activityIcon','Find saved recordings','Open Activity log, then Saved recordings. Select a session to export its samples as a CSV file.']
] as const
const key='studio-monitor-tour'
const tour=el<HTMLDialogElement>('monitorTour')
const bounds=el('tourBounds'),spot=el('spotlight'),tip=el('tourTip')
const alerts=el<HTMLDetailsElement>('phoneAlerts')
const next=button('tourNext')
let index=0, frame=0, originalY=0, expanded=false
let returnTo:HTMLElement|null=null
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value))

// Keep a clear circular window around the actual control. The dialog intercepts
// input, so the tour cannot change a selection or start a recording.
function position(){
  if(!tour.open)return
  // Reopening a modal can scroll its autofocus button into view at the old
  // dimensions before the first layout pass after rotation.
  tour.scrollLeft=tour.scrollTop=0
  const target=el(tips[index][0])
  const area=bounds.getBoundingClientRect()
  const {width:w,height:h}=area
  const {width:tw,height:th}=tip.getBoundingClientRect()
  let box=target.getBoundingClientRect()
  // A range spans the panel. Track the thumb instead of enclosing the track.
  const slider=target instanceof HTMLInputElement && target.type==='range'
  const fraction=slider?(target.valueAsNumber-Number(target.min))/(Number(target.max)-Number(target.min)):0
  const radius=slider?30:Math.ceil(Math.hypot(box.width,box.height)/2)+7
  const x=box.left-area.left+(slider?8+fraction*(box.width-16):box.width/2)
  let y=box.top-area.top+box.height/2
  const gap=13,edge=6
  const side=h<2*radius+th+gap+2*edge && Math.max(x,w-x)>radius+gap+tw
  const space=side?radius:radius+gap+th
  // Scroll only if the circle and tip don't already fit together.
  if(y<radius+edge || y>h-radius-edge || (y<space+edge && h-y<space+edge)){
    const goal=side?h/2:y<h/2?Math.min(h*.36,h-space):Math.max(h*.64,space)
    window.scrollBy(0,y-goal)
    box=target.getBoundingClientRect()
    y=box.top-area.top+box.height/2
  }
  spot.style.width=spot.style.height=2*radius+'px'
  spot.style.left=x-radius+'px'
  spot.style.top=y-radius+'px'
  const below=h-y>=space || y<h/2
  const left=side?(x<w/2?x+radius+gap:x-radius-gap-tw):clamp(x-tw/2,0,w-tw)
  const top=side?y-th/2:below?y+radius+gap:y-radius-gap-th
  tip.style.left=left+'px'
  tip.style.top=clamp(top,0,h-th)+'px'
  tip.dataset.place=side?'side':below?'below':'above'
  tip.style.setProperty('--arrow',clamp(x-left,22,tw-22)+'px')
}
function queuePosition(){
  cancelAnimationFrame(frame)
  frame=requestAnimationFrame(position)
}
const observer=new ResizeObserver(queuePosition)
function show(i:number){
  index=i
  const [id,title,text]=tips[i]
  const target=el(id)
  alerts.open=expanded || alerts.contains(target)
  tour.dataset.target=id
  put('tourCount',(i+1)+' of '+tips.length)
  put('tourTitle',title)
  put('tourText',text)
  put('tourNext',i===tips.length-1?'Done':'Next')
  button('tourBack').hidden=i===0
  button('tourSkip').hidden=i===tips.length-1
  try{localStorage.setItem(key,id)}catch{}
  observer.disconnect()
  for(const node of [bounds,tip,target,el('monitor'),el('scope')])observer.observe(node)
  position()
  next.focus({preventScroll:true})
}
function end(){
  observer.disconnect()
  window.removeEventListener('scroll',queuePosition)
  window.removeEventListener('resize',queuePosition)
  cancelAnimationFrame(frame)
  try{localStorage.removeItem(key)}catch{}
  close(tour)
  document.documentElement.classList.remove('tourOpen')
  el('monitor').removeAttribute('inert')
  alerts.open=expanded
  returnTo?.focus({preventScroll:true})
  window.scrollTo(0,originalY)
}
export function startTour(i=0){
  if(tour.open)return
  originalY=window.scrollY
  expanded=alerts.open
  returnTo=document.activeElement===button('replayTour')?button('replayTour'):button('state')
  document.documentElement.classList.add('tourOpen')
  el('monitor').setAttribute('inert','')
  open('monitorTour')
  window.addEventListener('resize',queuePosition)
  window.addEventListener('scroll',queuePosition)
  show(i)
}
export function resumeTour(){
  let id:string|null=null
  try{id=localStorage.getItem(key)}catch{}
  const i=tips.findIndex(([target])=>target===id)
  if(i>=0)startTour(i)
}
export function tourBack(){
  if(!tour.open)return false
  if(index)show(index-1)
  else end()
  return true
}
next.onclick=()=>index===tips.length-1?end():show(index+1)
button('tourBack').onclick=tourBack
button('tourSkip').onclick=end
tour.oncancel=e=>{e.preventDefault();end()}
tour.onkeydown=e=>{
  if(e.key==='ArrowLeft' && index>0)show(index-1)
  if(e.key==='ArrowRight' && index<tips.length-1)show(index+1)
}
