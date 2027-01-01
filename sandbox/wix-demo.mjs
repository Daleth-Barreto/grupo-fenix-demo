// Generate a self-contained preview without credentials, external resources or live codes.
import { build } from 'esbuild'
import { writeFile, mkdir } from 'node:fs/promises'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import QRCode from 'qrcode'

await mkdir('.vercel',{recursive:true})
await build({entryPoints:['src/components/account/TicketCard.tsx'],bundle:true,
  platform:'node',packages:'external',jsx:'automatic',format:'esm',outfile:'.vercel/demo-card.mjs'})
const {default:Card}=await import('../.vercel/demo-card.mjs')
const tickets=await Promise.all(['A12','A13'].map(async (seat,i)=>{
  const code='DEMO-'+seat
  const checkInUrl='SIMULACIÓN GRUPO FÉNIX · SIN VALIDEZ · '+code
  const ticket={source:'wix',title:'Encuentro Internacional Universitario de Psicología',location:'Puebla · Auditorio de muestra',
    place:'Platea · Fila A · Asiento '+seat.slice(1),date:'2027-10-23',code,checkInUrl,
    complimentary:i===0,image:await QRCode.toDataURL(checkInUrl,{width:520,margin:4})}
  return [false,true].map(used=>renderToStaticMarkup(createElement(Card,{ticket:{...ticket,used,image:used?'':ticket.image}})))
}))
const html=`<!doctype html><html lang="es"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'unsafe-inline'">
<title>Mis boletos · Demostración de Grupo Fénix</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f2f5f9;color:#0f2a44;font:16px/1.4 system-ui,sans-serif}
main{max-width:450px;margin:auto;padding:22px 16px}small{font-weight:750;letter-spacing:2px}
h1{margin:4px 0 12px;font-size:28px}aside{background:#fff0d6;color:#773b00;border-radius:14px;padding:12px 15px;font-size:14px}
nav{display:flex;gap:8px;margin:16px 0}button{border:1px solid #b8c7d6;min-height:46px;border-radius:14px;font:inherit;font-size:14px;font-weight:650;flex:1;background:white;color:inherit;cursor:pointer}
[aria-pressed=true]{background:#0f2a44;color:white;border-color:#0f2a44}
article{border-radius:24px;overflow:hidden;background:white;box-shadow:0 9px 24px #0f2a4410}
header{background:linear-gradient(125deg,#0f2a44,#214971);color:white;padding:20px}
p{margin:0}h3{margin:8px 0;font-size:18px}.text-secondary{font-size:12px;letter-spacing:1px;color:#ffad45;font-weight:750}
.text-sm{font-size:14px}.text-center{text-align:center;padding:20px;border-top:2px dashed #c0ccdb}
.text-primary{font-weight:700}.font-mono{font:14px monospace;letter-spacing:2px}
img{display:block;width:min(240px,100%);height:auto;margin:12px auto}.font-mono{margin-top:12px}
#toggle{width:100%;margin:16px 0;background:#fe9511;border:0}
</style>
<main><small>GRUPO FÉNIX</small><h1>Mis boletos</h1>
<aside><b>Demostración sin validez de acceso</b><br>Los datos y los QR son ficticios. Puedes probar el registro de entrada sin modificar Wix.</aside>
<nav><button aria-pressed="true">Cortesía · A12</button><button aria-pressed="false">Compra · A13</button></nav>
<section aria-live="polite">${tickets.map((pair,i)=>pair.map((content,j)=>'<div class="state"'+(i||j?' hidden':'')+'>'+content+'</div>').join('')).join('')}</section>
<button id="toggle">Simular acceso</button></main>
<script>
const tabs=document.querySelectorAll('nav button'),cards=document.querySelectorAll('.state'),toggle=document.querySelector('#toggle'),used=[false,false]
let selected=0
function show(i){
  selected=i
  tabs.forEach((b,n)=>b.setAttribute('aria-pressed',String(i===n)))
  cards.forEach((c,n)=>c.hidden=n!==2*i+Number(used[i]))
  toggle.textContent=used[i]?'Restablecer boleto':'Simular acceso'
}
tabs.forEach((b,i)=>b.onclick=()=>show(i))
toggle.onclick=()=>{used[selected]=!used[selected];show(selected)}
</script></html>`
await writeFile('.vercel/mis-boletos-demo.html',html)
