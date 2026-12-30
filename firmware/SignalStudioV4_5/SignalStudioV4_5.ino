// Signal Studio V4 | Arduino-ESP32 3.x + WebSockets by Markus Sattler
#include <Arduino.h>
#include <WiFi.h>
#include <WebServer.h>
#include <WebSocketsServer.h>
#include <math.h>
#include "arduino_secrets.h"
const bool TEST_MODE = true; // false for GPIO 32 bench input
WebServer server(80);
WebSocketsServer webSocket(81);
TaskHandle_t sampler=nullptr;
hw_timer_t *clockTimer=nullptr;
portMUX_TYPE mux=portMUX_INITIALIZER_UNLOCKED;
uint16_t samples[2048];
uint32_t wr=0,rd=0,missed=0,lost=0;
void IRAM_ATTR tickISR(){
  BaseType_t wake=pdFALSE;
  vTaskNotifyGiveFromISR(sampler,&wake);
  if(wake) portYIELD_FROM_ISR();
}
void sampleTask(void*){
  uint32_t n=0;
  for(;;){
    uint32_t ticks=ulTaskNotifyTake(pdTRUE,portMAX_DELAY);
    n=(n+ticks)%6000;
    int x;
    if(TEST_MODE){
      float a=(n>=3000 && n<4000)?900:20;
      x=2048+a*sinf(2*PI*110*n/2000.0f)+random(-10,11);
    }else x=analogRead(32);
    portENTER_CRITICAL(&mux);
    missed+=ticks-1;
    if(wr-rd>=2048){rd++;lost++;}
    samples[wr++%2048]=x;
    portEXIT_CRITICAL(&mux);
  }
}
const char webpage[] PROGMEM=
"<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content=\"width=device-width,initial-scale=1\"><title>Signal Studio · Monitor</title>\n"
"<style>\n"
"*{box-sizing:border-box}body{margin:0;background:#919db3;color:#192235;font:15px/1.45 system-ui,sans-serif;accent-color:#d94520;font-variant-numeric:tabular-nums}\n"
"main{max-width:1160px;margin:5vh auto;padding:clamp(16px,3vw,44px);background:#ebedef;border-radius:38px}header,.row,summary{display:flex;align-items:center;justify-content:space-between;gap:9px;flex-wrap:wrap}header{margin-bottom:28px}h1,h2,h3,p{margin:0}h1{display:flex;align-items:center;gap:10px;font-size:19px;letter-spacing:-.8px}svg{display:block}h2{font-size:clamp(25px,3.2vw,42px);font-weight:450;letter-spacing:-1.4px}h3{font-size:19px;letter-spacing:-.65px;font-weight:550}\n"
".layout{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(310px,1fr);gap:24px;align-items:start}\n"
"section,article{border-radius:32px;padding:clamp(18px,2.3vw,32px);background:white;min-width:0}\n"
"section{background:#1c2330;color:white;box-shadow:0 18px 35px #23324619}\n"
"small,p,label{font-size:13px;color:#546175}section small{color:#c3cddb}\n"
"#state,button,select{font:500 14px system-ui;color:inherit;border-radius:60px;background:white;padding:0 16px;border:1px solid #cdd3da;min-height:43px;cursor:pointer}\n"
"#state{display:flex;align-items:center;background:#fff9;border:0;cursor:default;gap:7px}#state:before{content:'';background:#e25227;border-radius:99px;width:8px;height:8px}\n"
"section select,section button{background:#252f40;border-color:#536072;color:white}#record{background:white;color:#172134;border:0}#record:before{content:'●';color:#e04a21;margin-right:7px}button:disabled{opacity:.45}button:active{transform:scale(.97)}\n"
"canvas{display:block;width:100%;height:clamp(210px,32vh,350px);margin:22px 0 12px}\n"
"#recInfo{display:block;margin-top:14px;font-size:12px}\n"
"article{padding:22px}#rms{font-size:clamp(38px,5vw,62px);letter-spacing:-2px;font-weight:500}\n"
".meter{margin-top:16px;background:#c3dcf1;border-radius:24px;padding:18px 20px}\n"
".track{height:15px;background:repeating-linear-gradient(120deg,#849db4 0 1px,transparent 1px 5px);border:1px solid;border-radius:12px;overflow:hidden}#level{background:#202a3b;height:100%;width:0;transition:width .12s}\n"
"details{border-bottom:1px solid #cfd4da;padding:17px 4px}summary{cursor:pointer;font-size:16px;font-weight:550;letter-spacing:-.4px}summary::-webkit-details-marker{display:none}summary:after{content:'+';font-size:21px;font-weight:400;background:#dce1e6;width:34px;height:34px;text-align:center;border-radius:50%}details[open] summary:after{content:'−'}summary span{margin-right:auto}summary i{display:grid;place-items:center;border-radius:13px;width:40px;height:40px;background:white;font-style:normal;font-size:21px}summary small{font-weight:400}\n"
"details p,details .row,#log{margin:14px 0}input[type=checkbox]{width:18px;height:18px;vertical-align:middle}input[type=range]{width:100%;margin:12px 0;display:block}output{float:right;color:#20283a;font-weight:600}\n"
"#log{max-height:180px;overflow:auto;font-size:13px}#log div{padding:7px;border-left:2px solid #88adce}#log:empty:before{content:'No events yet'}footer{margin-top:18px;color:#566278;font-size:12px}\n"
"@media(max-width:1190px){body{background:#ebedef}main{margin:0 auto}}\n"
"@media(max-width:810px){.layout{grid-template-columns:100%;gap:14px}header{margin:0 3px 16px}main{padding:12px}canvas{height:clamp(175px,27vh,260px);margin:14px 0}article{padding:15px}button,select,#state{padding:0 12px;font-size:13px}.meter{margin-top:8px;padding:10px 16px}section,article{border-radius:25px}details{padding:12px 4px}h1{font-size:17px}}\n"
" .alertbox{background:white;border-radius:22px;padding:16px;margin-top:14px}\n"
".switchrow{display:flex;align-items:center;justify-content:space-between;gap:14px;cursor:pointer;padding:10px 0}\n"
".switchrow,#controls label{font-size:14px;font-weight:600;color:#192235}\n"
".switchrow small,#controls small,.alertbox>small{display:block;font-weight:400;font-size:12px;margin-top:4px}\n"
".switchrow input[type=checkbox]{appearance:none;-webkit-appearance:none;flex:none;width:46px;height:26px;margin:0;background:#8592a4;border-radius:18px;padding:3px;cursor:pointer}\n"
".switchrow input:before{content:'';display:block;width:20px;height:20px;border-radius:50%;background:white;box-shadow:0 1px 4px #15203840;transition:transform .16s}\n"
".switchrow input:checked{background:#d94520}\n"
".switchrow input:checked:before{transform:translateX(20px)}\n"
".switchrow input:disabled{opacity:.45;cursor:default}\n"
"#test{background:#1c2330;color:white;width:100%;margin:12px 0 3px;border:none}\n"
"#msg{margin:10px 0 0;font-size:12px}\n"
"#controls label{display:block;margin-top:18px}\n"
"#controls input{margin:9px 0 4px}\n"
"#controls output{background:#d0e4f6;padding:2px 9px;border-radius:20px;font-size:12px}\n"
"main select{appearance:none;-webkit-appearance:none;padding:0 36px 0 14px;background-image:url(\"data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20aria-hidden%3D%22true%22%20width%3D%2221%22%20height%3D%2221%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22%23192235%22%20stroke-width%3D%221.8%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22M6%209l6%206%206-6%22/%3E%3C/svg%3E\");background-repeat:no-repeat;background-size:18px;background-position:right 11px center}\n"
"main section select{background-image:url(\"data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20aria-hidden%3D%22true%22%20width%3D%2221%22%20height%3D%2221%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22%23ffffff%22%20stroke-width%3D%221.8%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22M6%209l6%206%206-6%22/%3E%3C/svg%3E\")}\n"
"main details>summary:after{content:'';flex:0 0 34px;height:34px;background:#dce1e6 url(\"data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20aria-hidden%3D%22true%22%20width%3D%2221%22%20height%3D%2221%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22%23192235%22%20stroke-width%3D%221.8%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22M6%209l6%206%206-6%22/%3E%3C/svg%3E\") center/20px no-repeat}\n"
"main details[open]>summary:after{content:'';transform:rotate(180deg)}\n"
"button:not([hidden]){display:inline-flex;align-items:center;justify-content:center;gap:7px}\n"
"#record:before{content:'';width:10px;height:10px;background:#df4926;border-radius:50%;margin:0}\n"
"#csv{margin-top:10px}\n"
"</style>\n"
"<main><header><h1><svg width=\"36\" height=\"36\" viewBox=\"0 0 36 36\"><circle cx=\"18\" cy=\"18\" r=\"18\" fill=\"#e44e27\"/><path d=\"M5 19H11L15 10L20 26L24 16L26 19H31\" fill=\"none\" stroke=\"white\" stroke-width=\"2.4\" stroke-linejoin=\"round\"/></svg>Signal Studio</h1><span id=state>Connecting</span></header>\n"
"<div class=layout><section><div class=row><h2>Waveform</h2><select id=view aria-label=Signal><option>Filtered</option><option>Raw</option><option>RMS</option></select></div>\n"
"<small><span id=source>Waiting for stream</span> · ADC counts / ms</small>\n"
"<canvas id=plot aria-label=\"Signal over time\"></canvas>\n"
"<div class=row style=\"margin-bottom:12px\"><small>Time zoom</small><div class=row><button id=minus aria-label=\"Zoom out\">−</button><button id=restore>Reset</button><button id=plus aria-label=\"Zoom in\">+</button></div></div>\n"
"<div id=scrub hidden><small>Browse paused signal · <span id=back></span></small><input type=range id=pan aria-label=\"Browse paused signal\" min=0 step=1></div>\n"
"<div class=row><select id=span aria-label=Window><option value=100>100 ms</option><option value=250>250 ms</option><option value=500>0.5 s</option><option value=1000>1 s</option><option selected value=2000>2 s</option><option value=5000>5 s</option></select><button id=pause>Pause plot</button><button id=record>Record</button></div>\n"
"<small id=recInfo>Up to 5 min per recording</small><button hidden id=csv disabled>Save CSV<svg xmlns=\"http://www.w3.org/2000/svg\" aria-hidden=\"true\" width=\"21\" height=\"21\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 3v12m-5-5 5 5 5-5M4 16v2q0 3 3 3h10q3 0 3-3v-2\"/></svg></button></section>\n"
"<aside><article><div class=row><h3>Signal activity</h3><small>40 ms RMS</small></div>\n"
"<div class=meter><div class=row><b id=rms>—</b><small>Threshold <strong id=limit>350</strong></small></div><div class=track><div id=level></div></div></div></article>\n"
"<details><summary><i style=\"background:#e34c25;color:white\"><svg xmlns=\"http://www.w3.org/2000/svg\" aria-hidden=\"true\" width=\"21\" height=\"21\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 10a7 7 0 0 1 14 0v3l2 4H3l2-4zM10 20q2 2 4 0\"/></svg></i><span>Phone alerts</span><small id=enabled>Off</small></summary>\n"
"<div class=alertbox>\n"
"<label class=switchrow><span>Enable alerts<small>Beep on qualifying events. Logging continues when off.</small></span><input type=checkbox role=switch id=arm></label>\n"
"<label class=switchrow><span>Vibrate<small id=vhelp>Add a phone vibration to alerts and tests.</small></span><input type=checkbox role=switch id=vib></label>\n"
"<button id=test><svg xmlns=\"http://www.w3.org/2000/svg\" aria-hidden=\"true\" width=\"21\" height=\"21\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 9h4l5-4v14l-5-4H4zM16 9q3 3 0 6M19 6q6 6 0 12\"/></svg>Test beep</button><small>Try the current sound once, even with alerts off.</small>\n"
"<p id=msg role=status>Start with low media volume. Keep Chrome visible.</p></div>\n"
"<div id=controls><div id=basic></div><details style=\"border:0;background:white;border-radius:20px;padding:14px;margin-top:18px\"><summary>Advanced settings</summary><div id=advanced></div></details></div></details>\n"
"<details><summary><i><svg xmlns=\"http://www.w3.org/2000/svg\" aria-hidden=\"true\" width=\"21\" height=\"21\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 7h4m5 0h9M3 17h9m5 0h4M7 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M12 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0\"/></svg></i><span>Signal settings</span></summary>\n"
"<p>These settings only change the graph. Recordings and alerts stay the same.</p>\n"
"<div class=row style=\"margin-bottom:4px\"><label for=zoom><b>Vertical gain</b></label><select id=zoom aria-describedby=gainHelp><option value=1>1×</option><option value=2>2×</option><option value=4>4×</option><option value=8>8×</option></select></div>\n"
"<small id=gainHelp>Higher gain makes small peaks look taller. Lower it if the tips go off the graph.</small>\n"
"<div style=\"margin-top:18px\"><label for=gate><b>Filtered view deadband</b></label><output id=gateOut></output>\n"
"<input id=gate aria-describedby=gateHelp type=range min=0 max=400 value=35 style=\"margin-bottom:4px\">\n"
"<small id=gateHelp>Slide right to flatten small wiggles near zero. Slide left to see more detail. Only affects Filtered view.</small></div>\n"
"<p><b>Graph views</b><br>Raw shows the original readings. Filtered centers the trace and reduces small wiggles. RMS shows signal strength over 40 ms.</p>\n"
"<small>The time menu sets how many seconds fit on the graph.</small>\n"
"<p id=caption hidden></p>\n"
"<details><summary>Stream readings</summary>\n"
"<p><b>Latest ADC · <span id=adc>—</span></b><br>The newest raw reading, from 0 to 4095.</p>\n"
"<p><b>Peak · <span id=peak>—</span></b><br>The largest swing from the baseline in the plotted window, before the deadband.</p>\n"
"<p><b><span id=rate>—</span> samples/s</b><br>How many readings reach this page each second.</p>\n"
"<small id=stats></small><p>Received counts samples in this tab. Missed ticks are skipped sampling times. Buffer losses count samples overwritten before sending.</p></details>\n"
"</details>\n"
"<details><summary><i><svg xmlns=\"http://www.w3.org/2000/svg\" aria-hidden=\"true\" width=\"21\" height=\"21\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M8 3h8q5 0 5 5v8q0 5-5 5H8q-5 0-5-5V8q0-5 5-5zM6 12h3l2-4 3 8 2-4h2\"/></svg></i><span>Activity log</span><small id=entries>0</small></summary><div id=log></div><button id=events>Events CSV<svg xmlns=\"http://www.w3.org/2000/svg\" aria-hidden=\"true\" width=\"21\" height=\"21\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 3v12m-5-5 5 5 5-5M4 16v2q0 3 3 3h10q3 0 3-3v-2\"/></svg></button><p>Latest 100 events. Save recordings before refresh. Batch times come from your phone.</p></details></aside></div>\n"
"<footer>Bench use only · Threshold crossings do not identify grinding.</footer></main>\n"
"<script>\n"
"\n"
"const $=id=>document.getElementById(id),put=(id,t)=>$(id).textContent=t,num=id=>+$(id).value;\n"
"const help={threshold:'RMS measures signal strength over 40 ms. Lower the limit to pick up weaker signals.',hold:'How long the signal must stay at or above the limit. Increase it to ignore brief spikes.',cool:'Wait this long before another event. The signal must also dip below the limit before it can trigger again.',vol:'Sets beep loudness. Your phone’s media volume also matters.',dur:'How long each beep and optional vibration last. 1,000 ms is one second.'};\n"
"for(const [id,title,min,max,step,val,unit] of [\n"
" ['threshold','RMS threshold',10,1500,10,350,'counts'],['hold','Minimum activity',40,1000,40,160,'ms'],['cool','Cooldown',1,30,1,4,'s'],['vol','Volume',0,100,1,12,'%'],['dur','Beep length',50,800,50,150,'ms']]){\n"
" $(['cool','vol','dur'].includes(id)?'advanced':'basic').insertAdjacentHTML('beforeend','<label>'+title+'<output id=\"'+id+'Out\"></output><input type=range id='+id+' min='+min+' max='+max+' step='+step+' value='+val+'><small>'+help[id]+'</small></label>');\n"
" $(id).oninput=()=>put(id+'Out',num(id)+' '+unit);$(id).oninput()\n"
"}\n"
"$('gate').oninput=()=>put('gateOut',num('gate')+' counts');$('gate').oninput();\n"
"let audio,logs=[],active=0,latched=false,next=0;\n"
"function log(kind,v=''){\n"
" let d=new Date();logs.unshift([d.toISOString(),kind,v]);logs.length=Math.min(100,logs.length);put('entries',logs.length);\n"
" let el=document.createElement('div');el.textContent=d.toLocaleTimeString()+' · '+kind+' '+v;\n"
" $('log').prepend(el);if($('log').children.length>100)$('log').lastChild.remove()\n"
"}\n"
"async function unlock(){\n"
" if(!audio)audio=new AudioContext();await audio.resume();if(audio.state!=='running')throw Error()\n"
"}\n"
"function beep(){\n"
" if(audio?.state!=='running'){put('msg','Audio suspended. Tap Test beep.');return}\n"
" const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime,end=t+num('dur')/1000;\n"
" o.frequency.value=740;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(num('vol')*.0015,t+.01);\n"
" g.gain.setValueAtTime(num('vol')*.0015,end-.015);g.gain.linearRampToValueAtTime(0,end);\n"
" o.connect(g).connect(audio.destination);o.start(t);o.stop(end);\n"
" const blocked=$('vib').checked&&!navigator.vibrate?.(num('dur'));\n"
" put('msg',blocked?'Vibration unavailable or blocked':'Tone requested · Check media volume')\n"
"}\n"
"$('vib').disabled=!navigator.vibrate;if(!navigator.vibrate)put('vhelp','Vibration unavailable in this browser.');\n"
"$('test').onclick=async()=>{try{await unlock();beep();log('Manual test')}catch{put('msg','Audio unavailable')}};\n"
"$('arm').onchange=async()=>{active=0;latched=false;if(!$('arm').checked){put('msg','Alerts off');return}\n"
" try{await unlock();put('msg','Enabled · Keep this tab visible')}catch{$('arm').checked=false;put('msg','Audio unavailable')}};\n"
"let recording=false,rows=[],N=10000,raw=new Uint16Array(N),ac=new Float32Array(N),env=new Float32Array(N),p=0,count=0,base=null,paused=false,dirty=true;\n"
"let last=0,received=0,total=0,prev=performance.now(),ws,miss,loss,seq;\n"
"function reset(){p=count=active=0;base=null;latched=false;dirty=true}\n"
"function receive(buf){\n"
" if(buf.byteLength!==172)return;\n"
" const v=new DataView(buf),m=v.getUint32(0,true),d=v.getUint32(4,true),mode=v.getUint32(8,true),a=new Uint16Array(buf,12),now=performance.now(),stamp=Date.now();\n"
" if(miss!==undefined&&last&&(now-last>500||m!==miss||d!==loss)){log('Timing gap');reset()}\n"
" last=now;miss=m;loss=d;received+=80;total+=80;\n"
" put('state','Live');put('source',mode?'Simulation':'GPIO 32 · Bench');put('adc',a[79]);\n"
" put('stats','Received '+total+'   ·   Missed ticks '+m+'   ·   Buffer losses '+d);\n"
" let sum=0;\n"
" for(let x of a){if(base===null)base=x;base+=.02*(x-base);let y=x-base;sum+=y*y;raw[p]=x;ac[p]=y;p=(p+1)%N}\n"
" let r=Math.sqrt(sum/80);for(let i=1;i<=80;i++)env[(p+N-i)%N]=r;\n"
" count=Math.min(count+80,N);put('rms',r.toFixed(1));$('level').style.width=Math.min(100,r/num('threshold')*100)+'%';\n"
" if(r<num('threshold')){active=0;latched=false}else if(!document.hidden){\n"
" active+=40;if(!latched&&active>=num('hold')&&now>=next){latched=true;next=now+num('cool')*1000;log('RMS crossing',r.toFixed(1));if($('arm').checked)beep()}}\n"
" if(recording){rows.push([stamp,m,d,mode,r.toFixed(2),a.slice()]);if(rows.length>=7500)stop()}\n"
" dirty=true\n"
"}\n"
"function connect(){\n"
" let s=ws=new WebSocket('ws://'+location.hostname+':81/');s.binaryType='arraybuffer';last=performance.now();reset();\n"
" s.onmessage=e=>{if(ws===s&&e.data instanceof ArrayBuffer)receive(e.data)};\n"
" s.onclose=()=>{if(ws===s){ws=null;log('Disconnected');put('state','Reconnecting');setTimeout(connect,1000)}};\n"
" s.onerror=()=>s.close()\n"
"}\n"
"setInterval(()=>{let t=performance.now();put('rate',Math.round(received*1000/(t-prev)));prev=t;received=0;\n"
" if(ws&&t-last>1200)put('state','Waiting for data');\n"
" if(ws&&t-last>4000){let old=ws;ws=null;old.close();log('Stream timeout');connect()}\n"
" if(recording)put('recInfo','Recording · '+rows.length*80+' samples')\n"
"},1000);\n"
"let frozen=null,offset=0;\n"
"function syncZoom(){\n"
" const s=$('span'),L=num('span')*2;\n"
" $('plus').disabled=s.selectedIndex===0;\n"
" $('minus').disabled=s.selectedIndex===s.options.length-1;\n"
" const max=paused?Math.max(0,frozen.count-L):0;\n"
" offset=Math.max(0,Math.min(max,Math.round(offset)));\n"
" $('scrub').hidden=!max;$('pan').max=max;$('pan').value=max-offset;\n"
" put('back',offset/2+' ms before pause at right edge');dirty=true\n"
"}\n"
"function stepZoom(d){\n"
" const old=num('span');$('span').selectedIndex+=d;\n"
" if(paused)offset+=old-num('span');syncZoom()\n"
"}\n"
"$('plus').onclick=()=>stepZoom(-1);$('minus').onclick=()=>stepZoom(1);\n"
"$('span').onchange=()=>{offset=0;syncZoom()};\n"
"$('restore').onclick=()=>{$('span').value='2000';$('zoom').value='1';offset=0;syncZoom()};\n"
"$('pan').oninput=()=>{offset=+$('pan').max-num('pan');syncZoom()};\n"
"$('pause').onclick=()=>{\n"
" paused=!paused;frozen=paused?{raw:raw.slice(),ac:ac.slice(),env:env.slice(),p,count}:null;\n"
" offset=0;put('pause',paused?'Resume plot':'Pause plot');syncZoom()\n"
"};\n"
"syncZoom();\n"
"function draw(){\n"
" requestAnimationFrame(draw);if(!dirty)return;dirty=false;\n"
" const c=$('plot'),w=c.clientWidth,h=c.clientHeight,k=devicePixelRatio||1;c.width=w*k;c.height=h*k;\n"
" const g=c.getContext('2d');g.scale(k,k);const W=w-54,H=h-34,L=num('span')*2,n=Math.min(L,(paused?frozen.count:count)-offset),type=$('view').value,z=num('zoom');\n"
" let center=type==='Raw'?2048:0,range=2048/z,low=type==='RMS'?0:center-range,high=center+range;\n"
" const Y=x=>8+H*(high-x)/(high-low);g.font='11px monospace';g.fillStyle='#a6bfd6';g.strokeStyle='#344052';\n"
" for(let i=0;i<=4;i++){let y=8+i*H/4,x=43+i*W/4;g.beginPath();g.moveTo(43,y);g.lineTo(43+W,y);g.moveTo(x,8);g.lineTo(x,H+8);g.stroke();g.fillText(Math.round(high-i*(high-low)/4),0,y+4);g.fillText((i-4)*L/8,x-10,h-5)}\n"
" g.save();g.beginPath();g.rect(43,8,W,H);g.clip();\n"
" if(type==='RMS'){g.strokeStyle='#ffbd72';g.setLineDash([5,5]);g.beginPath();g.moveTo(43,Y(num('threshold')));g.lineTo(w,Y(num('threshold')));g.stroke();g.setLineDash([])}\n"
" g.strokeStyle=type==='Raw'?'#65bfff':'#b0d9ff';g.lineWidth=1.4;g.beginPath();let pk=0,gate=num('gate');\n"
" for(let i=0;i<n;i++){let j=((paused?frozen.p:p)+N-n+i-offset)%N,y=(paused?frozen.ac:ac)[j];pk=Math.max(pk,Math.abs(y));let val=type==='Raw'?(paused?frozen.raw:raw)[j]:type==='RMS'?(paused?frozen.env:env)[j]:Math.sign(y)*Math.max(0,Math.abs(y)-gate);\n"
" g.lineTo(43+(i+L-n)*W/L,Y(val))}\n"
" g.stroke();g.restore();put('peak',Math.round(pk));put('caption','ADC counts · ms from latest sample · '+(type==='Filtered'?'DC removed + soft deadband':type==='Raw'?'Unfiltered input':'40 ms AC RMS · amber threshold'))\n"
"}\n"
"function stop(){recording=false;put('record','Record');$('csv').hidden=$('csv').disabled=!rows.length;put('recInfo',rows.length*80+' samples captured');log('Recording stopped')}\n"
"$('record').onclick=()=>{if(recording)return stop();if(rows.length&&!confirm('Replace previous capture?'))return;rows=[];recording=true;$('csv').hidden=$('csv').disabled=true;put('record','Stop');log('Recording started')};\n"
"function save(name,parts){let a=document.createElement('a');a.href=URL.createObjectURL(new Blob(parts,{type:'text/csv'}));a.download=name+'-'+Date.now()+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)}\n"
"$('csv').onclick=()=>{let parts=['received_index,batch_unix_ms,missed_ticks,buffer_losses,simulation,ac_rms,adc\\n'],i=0;\n"
" for(let [t,m,d,s,r,a] of rows){let block='';for(let x of a)block+=[i++,t,m,d,s,r,x].join(',')+'\\n';parts.push(block)}save('samples',parts)};\n"
"$('events').onclick=()=>save('events',['utc,event,value\\n',...logs.slice().reverse().map(x=>x.join(',')+'\\n')]);\n"
"window.onresize=()=>dirty=true;document.oninput=()=>dirty=true;document.onvisibilitychange=()=>{reset();log(document.hidden?'Tab hidden':'Tab visible')};\n"
"setInterval(()=>{put('limit',num('threshold'));put('enabled',$('arm').checked?'On':'Off')},300);\n"
"connect();draw()\n"
"</script></html>";
void setup(){
  Serial.begin(230400);
  analogReadResolution(12);
  WiFi.mode(WIFI_AP);
  if(!WiFi.softAP("ESP32-Graph", AP_PASSWORD)){Serial.println("AP failed");return;}
  Serial.println(WiFi.softAPIP());
  server.on("/",[](){
    server.sendHeader("Cache-Control","no-store");
    server.send_P(200,"text/html",webpage);
  });
  server.begin();
  webSocket.begin();
  if(xTaskCreate(sampleTask,"ADC",4096,nullptr,3,&sampler)!=pdPASS){
    Serial.println("Sampler failed");return;
  }
  clockTimer=timerBegin(1000000);
  if(!clockTimer){Serial.println("Timer failed");return;}
  timerAttachInterrupt(clockTimer,&tickISR);
  timerAlarm(clockTimer,500,true,0);
}
void loop(){
  if(!clockTimer){delay(500);return;}
  server.handleClient();
  webSocket.loop();
  uint8_t packet[172];
  uint32_t mode=TEST_MODE?1:0;
  portENTER_CRITICAL(&mux);
  bool ready=wr-rd>=80;
  if(ready){
    memcpy(packet,&missed,4);
    memcpy(packet+4,&lost,4);
    memcpy(packet+8,&mode,4);
    for(int i=0;i<80;i++){
      uint16_t v=samples[rd++%2048];
      memcpy(packet+12+2*i,&v,2);
    }
  }
  portEXIT_CRITICAL(&mux);
  if(ready) webSocket.broadcastBIN(packet,sizeof(packet));
  delay(1);
}
