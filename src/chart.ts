import { Trace } from './signal.ts'

const el=<E extends HTMLElement=HTMLInputElement>(id:string)=>document.getElementById(id)! as E
const num=(id:string)=>Number(el(id).value)

export function createPlot() {
  const trace=new Trace()
  let frozen:Trace|null=null, offset=0, dirty=true
  const canvas=el<HTMLCanvasElement>('plot')
  const span=el<HTMLSelectElement>('span')
  function syncZoom(){
    const length=num('span')*2
    el('plus').disabled=span.selectedIndex===0
    el('minus').disabled=span.selectedIndex===span.options.length-1
    const max=frozen?Math.max(0,frozen.count-length):0
    offset=Math.max(0,Math.min(max,Math.round(offset)))
    el('scrub').hidden=!max
    el('pan').max=String(max)
    el('pan').value=String(max-offset)
    el('back').textContent=offset/2+' ms before pause at right edge'
    dirty=true
  }
  function stepZoom(d:number){
    const old=num('span')
    span.selectedIndex+=d
    if(frozen)offset+=old-num('span')
    syncZoom()
  }
  el('plus').onclick=()=>stepZoom(-1)
  el('minus').onclick=()=>stepZoom(1)
  span.onchange=()=>{offset=0;syncZoom()}
  el('restore').onclick=()=>{span.value='2000';el('zoom').value='1';offset=0;syncZoom()}
  el('pan').oninput=()=>{offset=Number(el('pan').max)-num('pan');syncZoom()}
  function pause(enabled:boolean) {
    frozen=enabled?trace.snapshot():null
    offset=0
    el('pause').textContent=frozen?'Resume plot':'Pause plot'
    syncZoom()
  }
  el('pause').onclick=()=>pause(!frozen)
  syncZoom()

  // Preserve the preview's coordinates, grid, trace colors and display-only gate.
  function draw(){
    requestAnimationFrame(draw)
    if(!dirty)return
    dirty=false
    const c=canvas,w=c.clientWidth,h=c.clientHeight,k=devicePixelRatio||1
    if(!w || !h)return
    c.width=w*k;c.height=h*k
    const g=c.getContext('2d')!
    g.scale(k,k)
    const {raw,ac,env,p,count}=frozen||trace
    const N=raw.length,W=w-54,H=h-34,L=num('span')*2,n=Math.min(L,count-offset),type=el('view').value,z=num('zoom')
    const center=type==='Raw'?2048:0,range=2048/z,low=type==='RMS'?0:center-range,high=center+range
    const Y=(x:number)=>8+H*(high-x)/(high-low)
    g.font='11px monospace';g.fillStyle='#a6bfd6';g.strokeStyle='#344052'
    for(let i=0;i<=4;i++){
      const y=8+i*H/4,x=43+i*W/4
      g.beginPath();g.moveTo(43,y);g.lineTo(43+W,y);g.moveTo(x,8);g.lineTo(x,H+8);g.stroke()
      g.fillText(String(Math.round(high-i*(high-low)/4)),0,y+4)
      g.fillText(String((i-4)*L/8),x-10,h-5)
    }
    g.save();g.beginPath();g.rect(43,8,W,H);g.clip()
    if(type==='RMS'){
      g.strokeStyle='#ffbd72';g.setLineDash([5,5]);g.beginPath()
      g.moveTo(43,Y(num('threshold')));g.lineTo(w,Y(num('threshold')));g.stroke();g.setLineDash([])
    }
    g.strokeStyle=type==='Raw'?'#65bfff':'#b0d9ff';g.lineWidth=1.4;g.beginPath()
    let pk=0
    const gate=num('gate')
    for(let i=0;i<n;i++){
      const j=(p+N-n+i-offset)%N,y=ac[j]
      pk=Math.max(pk,Math.abs(y))
      const val=type==='Raw'?raw[j]:type==='RMS'?env[j]:Math.sign(y)*Math.max(0,Math.abs(y)-gate)
      g.lineTo(43+(i+L-n)*W/L,Y(val))
    }
    g.stroke();g.restore()
    el('peak').textContent=n?String(Math.round(pk)):'—'
    el('caption').textContent='ADC counts · ms from latest sample · '+(type==='Filtered'?'DC removed + soft deadband':type==='Raw'?'Unfiltered input':'40 ms AC RMS · amber threshold')
  }
  const redraw=()=>{dirty=true}
  new ResizeObserver(redraw).observe(canvas)
  window.addEventListener('resize',redraw)
  document.addEventListener('input',redraw)
  document.addEventListener('change',redraw)
  draw()
  return {
    add(a:Uint16Array) {if(!frozen)dirty=true; return trace.add(a)},
    reset(newSource=false){trace.reset(); if(newSource)pause(false); dirty=true}
  }
}
