import {test} from 'node:test'
import assert from 'node:assert/strict'
import type Stripe from 'stripe'
import {captureOptions,settleCheckout} from '../src/lib/seat-capture.ts'

function setup(){
  const order={id:'o',event_id:'e',buyer:'b',labels:{},seats:['MM43'],session_id:'cs_test_1',total:75000,state:'held'}
  const session={id:order.session_id,status:'complete',payment_status:'unpaid',currency:'mxn',amount_total:order.total,
    metadata:{seatjs_order:'o',seatjs_event:'e',seatjs_wix:'w'},payment_intent:'pi_1',livemode:false}
  const intent={id:'pi_1',status:'requires_capture',amount:order.total,amount_received:0,amount_capturable:order.total,
    currency:'mxn',capture_method:'manual',livemode:false}
  const calls:string[]=[]
  const stripe={
    checkout:{sessions:{retrieve:async()=>session,expire:async()=>{calls.push('expire');return {...session,status:'expired'}}}},
    paymentIntents:{
      retrieve:async()=>intent,
      capture:async(id:string,body:{amount_to_capture:number},opts:{idempotencyKey:string})=>{
        assert.equal(id,intent.id)
        assert.equal(body.amount_to_capture,order.total)
        assert.equal(opts.idempotencyKey,'seat-capture-o')
        calls.push('capture')
        intent.status='succeeded'
        intent.amount_received=order.total
        return intent
      },
      cancel:async()=>{calls.push('cancel');intent.status='canceled';return intent}
    }
  }
  const settle=(check: (id:string)=>Promise<boolean>,cancel=false)=>settleCheckout(stripe as unknown as Stripe,order,cancel,check)
  return {settle,intent,session,calls,stripe}
}

test('La captura manual solo aplica al plano importado',async()=>{
  assert.deepEqual(captureOptions(),{})
  assert.equal(captureOptions('w').payment_intent_data?.capture_method,'manual')
  const {session,calls,settle}=setup()
  session.metadata.seatjs_wix=''
  session.payment_status='paid'
  assert.equal(await settle(async()=>false),'paid')
  assert.deepEqual(calls,[])
})
test('El webhook y el regreso del comprador pueden repetirse sin capturar dos veces',async()=>{
  const {calls,settle}=setup()
  assert.equal(await settle(async id=>id==='w'),'paid')
  assert.equal(await settle(async()=>false),'paid')
  assert.deepEqual(calls,['capture'])
})
test('Si Wix reabre, vende la butaca o falla al confirmar, se cancela la autorización',async()=>{
  for(const check of [async()=>false,async()=>{throw Error('Wix no disponible')}]){
    const {calls,settle}=setup()
    assert.equal(await settle(check),'released')
    assert.equal(await settle(async()=>true),'released')
    assert.deepEqual(calls,['cancel'])
  }
})
test('El comprador puede cancelar antes y después de autorizar',async()=>{
  for(const status of ['open','complete']){
    const {session,calls,settle}=setup()
    session.status=status
    assert.equal(await settle(async()=>true,true),'released')
    assert.deepEqual(calls,[status==='open'?'expire':'cancel'])
  }
})
test('Una respuesta incierta no libera el asiento ni emite boleto',async()=>{
  const {stripe,calls,settle,intent}=setup()
  stripe.paymentIntents.cancel=async()=>{throw Error('timeout')}
  await assert.rejects(settle(async()=>false),/timeout/)
  intent.status='processing'
  assert.equal(await settle(async()=>true),null)
  assert.deepEqual(calls,[])
})
test('Rechaza cobros reales, otra sesión o un importe diferente',async()=>{
  for(const bad of [{livemode:true},{amount:10},{capture_method:'automatic'},{id:'pi_2'}]){
    const {settle,intent,calls}=setup()
    Object.assign(intent,bad)
    await assert.rejects(settle(async()=>true),/incorrecta/)
    assert.deepEqual(calls,[])
  }
})
