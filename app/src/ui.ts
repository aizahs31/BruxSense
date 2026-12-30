export const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id)! as T
export const input=(id:string)=>el<HTMLInputElement>(id)
export const button=(id:string)=>el<HTMLButtonElement>(id)
export const num=(id:string)=>Number(input(id).value)
export function put(id:string,value:string|number) {
  const node=el(id), text=String(value)
  if(node.textContent!==text)node.textContent=text
}
export function open(id:string) {
  const d=el<HTMLDialogElement>(id)
  if(d.showModal)d.showModal()
  else d.setAttribute('open','')
}
export function close(d:HTMLDialogElement) {
  if(d.close)d.close()
  else d.removeAttribute('open')
}
document.querySelectorAll<HTMLButtonElement>('.close').forEach(b=>b.onclick=()=>close(b.closest('dialog')!))
let timer=0
export function toast(msg:string){
  put('notice',msg)
  el('notice').hidden=false
  clearTimeout(timer)
  timer=window.setTimeout(()=>el('notice').hidden=true,3500)
}
