import {detectSeats,groupRows,toggleSeat,type Point} from './plano-foto/index.mjs'
import {validarPlano, type Plano, type AsientoCrudo} from './plano'

type Draft={plano:Plano;prices:Record<string,number|null>;blocked:string[];wix?:{occupied:string[];importedAt?:string}}
const uid=()=>Array.from(crypto.getRandomValues(new Uint32Array(3)),n=>n.toString(36)).join('-')
const input=(id:string)=>document.getElementById(id) as HTMLInputElement
const select=(id:string)=>document.getElementById(id) as unknown as HTMLSelectElement
const value=(id:string)=>input(id).value.trim()
const number=(id:string,min=-100000,max=100000)=>{
 const n=input(id).valueAsNumber
 if(!Number.isInteger(n)||n<min||n>max)throw Error('Revisa '+(input(id).parentElement?.firstChild?.textContent??id)+' ('+min+' a '+max+').')
 return n
}
function letter(n:number):string{return (n>=26?letter(Math.floor(n/26)-1):'')+String.fromCharCode(65+n%26)}
const COLORES_ZONA=['#1ba583','#e8833a','#3a7bd5','#c2185b','#8e44ad','#f1c40f','#16a085','#d35400','#2c3e50','#7f8c8d']
const empty=():Draft=>({plano:{formato:'fenix-plano/1',nombre:'Mi auditorio',zonas:[{clave:'central',nombre:'Central',color:'#1ba583'}],filas:[],areas:[]},prices:{central:null},blocked:[]})

export function editorPlano(read:()=>Draft|null,write:(draft:Draft|null)=>void) {
 const stack:(Draft|null)[]=[]
 const note=(t:string)=>{input('herramientas-estado').textContent=t}
 const active=()=>Number(value('fila-activa'))
 const zone=()=>value('zona-activa')
 let seat=''
 const action=(id:string,fn:()=>void)=>{
  input(id).onclick=()=>{try{fn()}catch(e){note((e as Error).message)}}
 }
 function zoneFields(){
  const z=read()?.plano.zonas.find(z=>z.clave===zone())
  if(z){input('nombre-zona').value=z.nombre;input('color-zona').value=z.color}
 }
 function rowFields(){
  seat=''
  const rows=read()?.plano.filas??[]
  const row=rows[active()]
  const first=row?.asientos[0]
  input('fila').value=row?.fila??letter(rows.length)
  input('filas').value='1'
  input('filas').disabled=!!row
  input('cantidad').value=String(row?.asientos.length??12)
  input('inicio').value=String(Number(first?.[1])||1)
  input('pos-x').value=String(Math.round(first?.[2]??0))
  input('pos-y').value=String(Math.round(first?.[3]??((rows[rows.length-1]?.asientos[0][3]??-40)+40)))
  input('curva').value='0'
  if(row){select('zona-activa').value=row.zona;zoneFields()}
  input('poner-fila').textContent=row?'Redibujar fila':'Crear filas'
  for(const k of ['quitar-fila','espaciar','asignar-zona'])input(k).disabled=!row
 }
 function sync(reset=true){
  const d=read(),p=d?.plano
  input('deshacer').disabled=!stack.length
  input('editor-plano').hidden=!p
  if(!p){input('elegir-asiento').checked=false;return}
  input('nombre-plano').value=p.nombre
  const current=zone(),index=active()
  select('zona-activa').replaceChildren(...p.zonas.map(z=>new Option(z.nombre,z.clave)))
  if(!reset&&p.zonas.some(z=>z.clave===current))select('zona-activa').value=current
  select('fila-activa').replaceChildren(new Option('Nueva fila','-1'),...p.filas.map((r,i)=>new Option([r.seccion??p.zonas.find(z=>z.clave===r.zona)?.nombre,r.fila,'('+r.asientos.length+')'].join(' · '),String(i))))
  if(!reset&&p.filas[index])select('fila-activa').value=String(index)
  zoneFields();rowFields()
  if(p.escenario){
   input('esc-texto').value=p.escenario.texto??''
   for(const k of ['x','y','ancho','alto'] as const) input('esc-'+k).value=String(Math.round(p.escenario[k]))
  }
 }
 function replace(d:Draft){
  if(read()&&!confirm('¿Reemplazar el borrador actual? Podrás deshacer el cambio.'))return
  commit(d,true)
  ;(document.getElementById('editor-plano') as HTMLDetailsElement).open=true
 }
 function commit(d:Draft,reset=false){
  const ids=new Set(d.plano.filas.flatMap(r=>r.asientos.map(a=>a[0])))
  const errors=validarPlano(d.plano).filter(e=>e!=='Agrega lugares antes de guardar.')
  if(errors.length)throw Error(errors[0])
  if(d.wix?.occupied.some(id=>!ids.has(id)))throw Error('No puedes borrar una butaca ocupada de Wix.')
  d.blocked=d.blocked.filter(id=>ids.has(id))
  stack.push(structuredClone(read()))
  if(stack.length>12)stack.shift()
  write(d);sync(reset)
  note(ids.size+' butacas · '+d.plano.filas.length+' filas. Revisa precios y guarda el plano.')
 }
 function change(id:string,fn:(p:Plano,d:Draft)=>void){
  action(id,()=>{
   const d=structuredClone(read()??empty())
   const previous=d.plano.zonas.length
   fn(d.plano,d);commit(d)
   if(d.plano.zonas.length>previous){
    select('zona-activa').value=d.plano.zonas[previous].clave
    select('fila-activa').value='-1'
    rowFields();zoneFields()
   }
  })
 }
 input('zona-activa').onchange=zoneFields
 input('fila-activa').onchange=rowFields
 action('nuevo',()=>replace(empty()))
 action('ir-mapa',()=>input('mapa').scrollIntoView({block:'center'}))
 action('deshacer',()=>{if(stack.length){write(stack.pop()!);sync();note('Cambio deshecho.')}})
 change('renombrar',p=>{p.nombre=value('nombre-plano')})
 for(const add of [true,false]) change(add?'agregar-zona':'editar-zona',(p,d)=>{
  const nombre=value('nombre-zona'),color=value('color-zona')
  if(!nombre||p.zonas.some(z=>(add||z.clave!==zone())&&z.nombre.toLowerCase()===nombre.toLowerCase()))throw Error('Escribe un nombre de zona diferente.')
  if(add){
   const clave=uid()
   // Si dejaron el color de otra zona, se toma uno libre para que se distingan en el mapa.
   const usados=new Set(p.zonas.map(z=>z.color.toLowerCase()))
   const libre=usados.has(color.toLowerCase())?COLORES_ZONA.find(c=>!usados.has(c))??color:color
   p.zonas.push({clave,nombre,color:libre});d.prices[clave]=null
   input('color-zona').value=libre
  }else Object.assign(p.zonas.find(z=>z.clave===zone())!,{nombre,color})
 })
 change('borrar-zona',(p,d)=>{
  if(p.filas.some(f=>f.zona===zone())||p.areas.some(a=>a.zona===zone()))throw Error('Primero mueve los lugares de esta zona.')
  p.zonas=p.zonas.filter(z=>z.clave!==zone());delete d.prices[zone()]
 })
 change('poner-fila',p=>{
  const x=number('pos-x'),y=number('pos-y'),gap=number('paso',26,200),curve=number('curva',-500,500)
  const count=number('cantidad',1,200),start=number('inicio',1,9999),rows=number('filas',1,100)
  const name=value('fila').toUpperCase()
  if(!name)throw Error('Dale un nombre a la fila.')
  for(let j=0;j<rows;j++){
   const fila=rows===1?name:/^[A-Z]$/.test(name)?letter(name.charCodeAt(0)-65+j):name+'-'+(j+1)
   const prev=p.filas[active()]
   const asientos=Array.from({length:count},(_,i):AsientoCrudo=>{
    const ratio=count===1?0:i/(count-1)
    return [prev?.asientos[i]?.[0]??uid(),String(start+i),x+i*gap,Math.round(y+j*(gap+4)+4*curve*ratio*(1-ratio))]
   })
   const row={fila,zona:zone(),asientos,seccion:prev?.seccion}
   if(prev)p.filas[active()]=row
   else p.filas.push(row)
  }
 })
 change('quitar-fila',p=>{p.filas.splice(active(),1)})
 change('asignar-zona',p=>{p.filas[active()].zona=zone()})
 change('espaciar',p=>{
  const a=p.filas[active()].asientos
  const x=a[0][2],step=number('paso',26,200)
  a.forEach((s,i)=>{s[2]=x+step*i})
 })
 ;[[-1,0],[0,-1],[0,1],[1,0]].forEach(([dx,dy],i)=>action('mover-'+i,()=>{
  const d=structuredClone(read()),chosen=input('elegir-asiento').checked?seat:''
  const row=d?.plano.filas[active()]
  if(!d||!row||(input('elegir-asiento').checked&&!chosen))throw Error('Primero selecciona una fila o toca la butaca.')
  for(const a of row.asientos)if(!chosen||a[0]===chosen){a[2]+=dx*6;a[3]+=dy*6}
  commit(d);seat=chosen
 }))
 change('escenario',p=>{p.escenario={texto:value('esc-texto'),x:number('esc-x'),y:number('esc-y'),alto:number('esc-alto',10),ancho:number('esc-ancho',10)}})
 change('borrar-escenario',p=>{delete p.escenario})
 const canvas=document.getElementById('muestra') as HTMLCanvasElement
 const ctx=canvas.getContext('2d')!
 let original:ImageData,points:Point[]=[]
 const size=()=>points.map(p=>p.size).sort((a,b)=>a-b)[Math.floor(points.length/2)]??12
 const rows=()=>groupRows(points,size()*Number(value('tolerancia'))/100)
 function paint(){
  ctx.putImageData(original,0,0)
  ctx.lineWidth=Math.max(1,canvas.width/650)
  rows().forEach((r,i)=>{ctx.strokeStyle=i%2?'#ff751a':'#00b794'
   for(const p of r){ctx.beginPath();ctx.arc(p.x,p.y,p.size*.64,0,2*Math.PI);ctx.stroke()}
  })
  input('conteo').textContent=points.length+' marcas · '+rows().length+' filas estimadas'
  input('usar-foto').disabled=!points.length||points.length>20000
 }
 function detect(){
  try{points=detectSeats(original,{contrast:Number(value('contraste'))});paint()}
  catch(e){points=[];paint();note((e as Error).message)}
 }
 input('foto').onchange=async()=>{
  const file=input('foto').files?.[0]
  if(!file)return
  input('foto').value=''
  try{
   if(file.size>16000000||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error()
   const img=await createImageBitmap(file)
   const scale=Math.min(1,1800/Math.max(img.width,img.height))
   canvas.width=Math.round(scale*img.width);canvas.height=Math.round(scale*img.height)
   ctx.drawImage(img,0,0,canvas.width,canvas.height);img.close()
   original=ctx.getImageData(0,0,canvas.width,canvas.height)
   input('revision-foto').hidden=false;detect()
   note('Revisa las marcas sobre la imagen.')
  }catch{note('No se pudo abrir la imagen. Usa PNG, JPG o WebP de hasta 16 MB.')}
 }
 input('contraste').onchange=detect
 input('tolerancia').oninput=paint
 canvas.onclick=e=>{
  const box=canvas.getBoundingClientRect()
  points=toggleSeat(points,(e.clientX-box.left)*canvas.width/box.width,(e.clientY-box.top)*canvas.height/box.height)
  paint()
 }
 action('cerrar-foto',()=>{input('revision-foto').hidden=true;note('')})
 action('usar-foto',()=>{
  const d=empty(),scale=30/size()
  d.plano.filas=rows().map((r,i)=>({zona:'central',fila:letter(i),asientos:r.map((p,j):AsientoCrudo=>[uid(),String(j+1),Math.round(p.x*scale),Math.round(p.y*scale)])}))
  replace(d)
  if(read()===d)input('revision-foto').hidden=true
 })
 sync()
 return {sync,pick(id:string){
  if(!input('elegir-asiento').checked)return false
  const i=read()?.plano.filas.findIndex(r=>r.asientos.some(a=>a[0]===id))??-1
  if(i<0)return false
  select('fila-activa').value=String(i);rowFields();seat=id
  note('Butaca elegida. Usa las flechas para moverla.')
  input('mover-0').scrollIntoView({block:'center'})
  return true
 }}
}
