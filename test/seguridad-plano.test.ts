import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validarPlano, type Plano } from '../src/lib/plano.ts'
import { detectSeats, groupRows } from '../src/lib/plano-foto/index.mjs'

const base:Plano={formato:'fenix-plano/1',nombre:'Demo',zonas:[{clave:'Z',color:'#204061',nombre:'Central'}],areas:[],
 filas:[{fila:'A',zona:'Z',asientos:[['uno','1',1,2],['dos','2',40,2]]}]}
test('dos IDs no pueden ocupar el mismo punto aunque cambie la etiqueta',()=>{
 const p=structuredClone(base)
 p.filas[0].asientos[1][2]=1
 assert.match(validarPlano(p).join(),/mismo punto/)
})
test('no se puede repetir un número dentro de una misma sección y fila',()=>{
 const p=structuredClone(base)
 p.filas.push({fila:' a ',zona:'Z',asientos:[['tres','1',140,2]]})
 assert.match(validarPlano(p).join(),/mismo número/)
 p.filas[1].seccion='Palco'
 assert.deepEqual(validarPlano(p),[])
})
test('la copia local del detector distingue dos filas',()=>{
 const data=new Uint8ClampedArray(90*60*4).fill(255)
 for(let y=0;y<60;y++)for(let x=0;x<90;x++){
  if(Math.hypot(x%30-15,y%30-15)<7)data.fill(0,(y*90+x)*4,(y*90+x)*4+3)
 }
 const seats=detectSeats({data,width:90,height:60})
 assert.deepEqual(groupRows(seats).map(r=>r.length),[3,3])
})
