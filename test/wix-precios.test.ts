import {test} from 'node:test'
import assert from 'node:assert/strict'
import {comisionesPorZona, desgloseWix} from '../src/lib/wix-precios.ts'

test('los importes coinciden con las pantallas de pago de Wix en MXN',()=>{
  assert.deepEqual(desgloseWix([{precio:2250,comision:true}]),{base:225000,cargo:5625,total:230625})
  assert.deepEqual(desgloseWix([{precio:750,comision:true}]),{base:75000,cargo:1875,total:76875})
})

test('suma las comisiones por boleto sin cobrar al cliente cargos absorbidos',()=>{
  assert.deepEqual(desgloseWix([{precio:750,comision:true},{precio:850,comision:true},
    {precio:2899,comision:false},{precio:0,comision:true}]),{base:449900,cargo:4000,total:453900})
  assert.equal(desgloseWix([{precio:5300,comision:true}])?.total,543250)
  assert.equal(desgloseWix([{precio:0.25,comision:true},{precio:0.25,comision:true}])?.cargo,2)
})

test('vincula por ID y evita cotizar cuando falta la tarifa o comisión',()=>{
  const base={name:'General',price:750,status:'SALE_STARTED'}
  const fees=comisionesPorZona({a:'2',b:'1',c:'3'},[{...base,id:'1',fee:true},{...base,id:'2',fee:false}])
  assert.equal(fees.a,false)
  assert.equal(fees.b,true)
  assert.equal(desgloseWix([{precio:750,comision:fees.c}]),null)
  assert.equal(desgloseWix([{precio:null,comision:true}]),null)
})
