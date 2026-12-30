// Local vector parts. Each moving part has its own transform or path.
const grad=(name:string,colors:string[],direction='x2="0" y2="1"')=>
  `<linearGradient id="${name}" ${direction}>${colors.map((c,i)=>`<stop offset="${i/(colors.length-1)}" stop-color="${c}"/>`).join('')}</linearGradient>`
const repeat=(n:number,f:(i:number)=>string)=>Array.from({length:n},(_,i)=>f(i)).join('')
const across='x2="1" y2="0"'
const materials=`<defs>
${grad('bank',['#ffffff','#f5f9ff','#d7e0ed'],'x2=".55" y2="1"')}
${grad('edge',['#b8c7da','#ebf1fb','#c2cee0','#91a1ba'],across)}
${grad('pcb',['#4a617f','#263955','#17243a'])}
${grad('shield',['#fff','#bdcad9','#e8f1fd','#94a8c2'],'x2=".75" y2="1"')}
${grad('plug',['#c4cfdf','#fff','#e7edf8','#98abc4'],across)}
${grad('amber',['#ffbe7b','#ff713a','#bf3712'])}
<pattern id="pins" width="8" height="9" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="3" fill="#f7c57c"/><circle cx="4" cy="4" r="1.6" fill="#5e4937"/></pattern>
</defs>
`
const devModule=`<rect x="206" y="15" width="96" height="125" rx="12" fill="#111d31"/>
<rect x="206" y="10" width="96" height="124" rx="12" fill="url(#pcb)" stroke="#6e83a0"/>
<path d="M220 19V127M292 19V127" stroke="url(#pins)" stroke-width="8"/>
<rect x="226" y="12" width="56" height="70" rx="4" fill="#172c40"/>
<path d="M232 28V17H238V25H244V17H250V25H256V17H262V25H268V17H276V29" fill="none" stroke="#e9ae67" stroke-width="2"/>
<rect x="227" y="34" width="54" height="48" rx="5" fill="#768aa3"/>
<rect x="227" y="31" width="54" height="48" rx="5" fill="url(#shield)"/>
<text x="254" y="56" font-size="12" font-weight="800" text-anchor="middle" fill="#384b66">ESP32</text>
<path d="M237 64H271M237 68H262" stroke="#8496ac" stroke-width="2"/>
<g fill="#101e32"><rect x="241" y="89" width="24" height="20" rx="3"/><circle cx="229" cy="120" r="7"/><circle cx="279" cy="120" r="7"/></g>
<path d="M245 92H261M245 106H261" stroke="#cdd9ee" stroke-width="3" stroke-dasharray="2 2"/>
<circle cx="229" cy="120" r="4" fill="#96aec9"/><circle cx="279" cy="120" r="4" fill="#96aec9"/>
<circle class="powerLed" cx="277" cy="95" r="4"/>
<rect x="238" y="115" width="32" height="26" rx="6" fill="url(#plug)"/>
<rect x="238" y="130" width="32" height="13" rx="6" fill="#8c9eb8"/><rect x="241" y="132" width="26" height="9" rx="4" fill="#16223b"/>
`
const power=`<svg viewBox="0 0 340 236" role="img" aria-label="A USB-C plug connects a power bank to the ESP32 and its indicator lights up">
${materials}
<g class="cast">
<rect x="25" y="18" width="117" height="127" rx="23" fill="url(#edge)"/>
<rect x="25" y="9" width="117" height="124" rx="23" fill="url(#bank)" stroke="white"/>
<rect x="63" y="131" width="41" height="10" rx="5" fill="#8999af"/>
<rect x="65" y="133" width="37" height="7" rx="3" fill="#273650"/>
<g fill="#475f80">${repeat(4,i=>`<circle cx="${66+i*11}" cy="29" r="3" fill="${i===3?'#bdc9d9':'#456c99'}"/>`)}</g>
<circle cx="83" cy="69" r="22" fill="#d2deed" stroke="#fff" stroke-width="2"/>
<path d="M87 53 72 72H82L79 85 94 65H84Z" fill="url(#amber)"/>
<text x="83" y="114" text-anchor="middle" font-size="11" font-weight="700" fill="#54667f">Power bank</text>
${devModule}
</g>
<g class="cable">
<defs><path id="lead" fill="none"/></defs><use href="#lead" stroke="#9baec4" stroke-width="12"/>
<use href="#lead" stroke="#eef5ff" style="stroke-width:9" transform="translate(0 -1)"/>
<path id="leadShine" fill="none" stroke="white" stroke-width="3" transform="translate(0 -3)"/>
<rect x="69" y="135" width="29" height="29" rx="6" fill="url(#plug)"/>
<g id="tip"><rect x="244" y="136" width="20" height="14" rx="4" fill="url(#shield)" stroke="#8999ae"/>
<rect x="240" y="144" width="28" height="24" rx="6" fill="url(#plug)"/>
<path d="M248 153H260" stroke="#eb572a" stroke-width="3" stroke-linecap="round"/></g>
</g></svg>`

export function animateCable(){
  const start=performance.now(), svg=document.querySelector<SVGElement>('#art svg')!
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
  function draw(now:number){
    if(!svg.getClientRects().length)return
    const t=reduced?1:Math.max(0,Math.min(1,(now-start-950)/1000))
    const gap=38*(1-t*t*(3-2*t))
    const d=`M83 157C83 238 254 236 254 ${164+gap}`
    for(const id of ['lead','leadShine'])document.getElementById(id)!.setAttribute('d',d)
    document.getElementById('tip')!.setAttribute('transform','translate(0 '+gap+')')
    svg.classList.toggle('powered',gap<1)
    if(t<1)requestAnimationFrame(draw)
  }
  draw(start)
}

const bell=`<svg viewBox="0 0 340 236">
<defs>
${grad('enamel',['#a53a22','#f66a3c','#ffb381','#ff8651','#ee5426','#ba341e','#f47045'],across)}
${grad('rim',['#ffb88a','#ff774b','#be3216'])}
${grad('knob',['#0f182a','#6482ad','#273b59','#121a2a'],across)}
</defs>
<ellipse cx="170" cy="211" rx="57" ry="6" fill="#3a2c65" opacity=".23" style="filter:blur(5px)"/>
<g class="bell">
<circle cx="170" cy="42" r="12" fill="url(#knob)"/>
<path d="M98 158C125 134 96 44 170 44S215 134 242 158Z" fill="url(#enamel)"/>
<path d="M128 96Q131 64 155 58" stroke="#fff3db" opacity=".6" stroke-width="6" fill="none" stroke-linecap="round"/>
<rect x="92" y="151" width="156" height="27" rx="14" fill="url(#rim)"/>
<ellipse cx="170" cy="172" rx="74" ry="10" fill="#9b321b"/>
<circle cx="170" cy="177" r="17" fill="url(#knob)"/>
<path d="M95 169Q170 158 245 169" stroke="#fa7041" stroke-width="6" fill="none"/>
</g></svg>`

const frame=(body:string)=>`<svg viewBox="0 0 340 236" xmlns="http://www.w3.org/2000/svg">${body}</svg>`
const previewSignal=()=>Array.from({length:341},(_,i)=>{
  const t=i/340
  const height=6+87*Math.exp(-(((t-.32)/.085)**2))+62*Math.exp(-(((t-.68)/.06)**2))
  const y=height*(.54*Math.sin(i*.83)+.29*Math.cos(i*1.9)+.17*Math.cos(i*2.21))
  return (i?'L':'M')+i+' '+(118-y).toFixed(1)
}).join('')

// Draw a family of parallel curves and converge on the same sample trace.
const intro=frame(`
  <g stroke="#171d2b" fill="none" stroke-width="1.65" stroke-linejoin="round">
  ${repeat(27,i=>{
    const t=i/26
    return `<path class="strand" d="M-10 ${86+58*t}C50 ${142-106*t} 80 ${-97+332*t} 166 ${89+44*t}S284 ${251-273*t} 350 ${117+44*t}"/>`
  })}
  <path class="sample" d="${previewSignal()}"/>
  </g>`)

const radio=frame(`
  <defs>${grad('wifiPaint',['#537daf','#213c61','#162846'])}</defs>
  <g stroke="currentColor" stroke-width="24" fill="none" stroke-linecap="round">
    <path d="M136 151Q170 122 204 151"/>
    <path d="M103 115Q170 56 237 115"/>
    <path d="M69 80Q170 -10 271 80"/>
  </g>
  <circle cx="170" cy="187" r="16" fill="currentColor"/>
  <g class="confirmed"><circle cx="260" cy="173" r="26" fill="#fff"/>
    <path d="M248 173l8 8 16-17" stroke="#203a56" stroke-width="5" stroke-linecap="round" fill="none"/>
  </g>`)

const boards=frame(`${grad('sensor',['#425477','#1d2b4a'])}
  <g class="cast" transform="translate(0 42)">
    ${materials}${devModule}
    <rect x="25" y="29" width="132" height="96" rx="16" fill="#101c34"/>
    <rect x="25" y="24" width="132" height="94" rx="16" fill="url(#sensor)" stroke="#697c99"/>
    ${repeat(4,i=>`<circle cx="145" cy="${44+i*17}" r="4.5" fill="#ffce85"/><circle cx="145" cy="${44+i*17}" r="2" fill="#202d42"/>`)}
    <circle cx="60" cy="58" r="21" fill="url(#shield)"/><circle cx="60" cy="58" r="12" fill="#596d83"/>
    <rect x="97" y="44" width="21" height="28" rx="3" fill="#121725"/>
    <path d="M95 48v22m25-22v22" stroke="#c6d2df" stroke-width="5" stroke-dasharray="3 3"/>
    <text x="85" y="100" text-anchor="middle" fill="#fff" font-size="14" font-weight="600">Patchy</text>
  </g>`)

function wiring(stage:number){
  const part=(steps:number[],body:string)=>`<g opacity="${steps.includes(stage)?1:.27}">${body}</g>`
  return frame(`<g fill="#17263d" font-size="14" font-weight="600" text-anchor="middle">
    ${part([3],`<text x="42" y="33">VCC</text><path d="M67 28H235" stroke="#d84226" stroke-width="4"/><text x="275" y="33">5 V</text>`)}
    ${part([1,2,3],`<text x="42" y="76">GND</text><path d="M67 71H235" stroke="#25334a" stroke-width="4"/><text x="275" y="76">GND</text>`)}
    ${part([2,3,4],`<text x="42" y="153">OUT</text><path d="M67 148H83l5-10 9 20 9-20 9 20 5-10H157" stroke="#c78700" fill="none" stroke-width="3"/>
      <path d="M157 148H179l5-10 9 20 9-20 9 20 5-10H235V71" stroke="#25334a" stroke-width="3" fill="none"/>
      <text x="102" y="121">10 kΩ</text><text x="198" y="121">10 kΩ</text>
      <circle cx="157" cy="148" r="6" fill="#e34e27"/>`)}
    ${stage===4?'<path d="M157 148V197H229" stroke="#e34e27" stroke-width="4" fill="none"/><text x="270" y="202">GPIO 32</text>':''}
    ${stage===3?'<text x="157" y="198">½ OUT</text>':''}
  </g>`)
}

const monitorPreview=frame(`<g class="cast">
  <rect x="18" y="18" width="304" height="200" rx="24" fill="#1c2330"/>
  <g font-size="14" fill="white"><text x="40" y="53">Signal monitor</text>
    <text x="298" y="53" text-anchor="end" fill="#c3dcf1">Example</text>
    <path d="${previewSignal()}" transform="translate(35 35) scale(.79 .64)" fill="none" stroke="#b9defb" stroke-width="1.9"/>
    <text x="170" y="194" text-anchor="middle">2 seconds</text>
  </g></g>`)
export function artwork(step:string){
  switch(step){
    case 'intro':return intro
    case 'choice':case 'identify':return boards
    case 'ground':case 'divider':case 'voltage':case 'pin':return wiring(['','ground','divider','voltage','pin'].indexOf(step))
    case 'power':return power
    case 'wifi':return radio
    case 'permission':return bell
    default:return monitorPreview
  }
}
