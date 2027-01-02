import type { WixConfig } from './wix-orders.ts'

export type RegistrationField = {
  name:string; label:string; mandatory:boolean; maxLength:number
}
export type Review = {
  email:string
  items:{id:string;label:string;cents:number}[]
  total:number|null
  comision?:number
  registration:{separate:boolean;fields:RegistrationField[]}|null
}
type Control={type:string;deleted?:boolean;inputs:(RegistrationField & {array:boolean;type:string})[]}
type EventInfo={id:string;form:{controls:Control[]};registration:{tickets:{guestsAssignedSeparately:boolean}}}

// Fall back to Wix for controls we cannot faithfully reproduce (including consent).
export function registrationFor(event:EventInfo,id:string):Review['registration'] {
  const separate=event.registration?.tickets?.guestsAssignedSeparately
  if(event.id!==id || typeof separate!=='boolean' || !Array.isArray(event.form?.controls))return null
  const fields:RegistrationField[]=[]
  for(const c of event.form.controls){
    if(c.deleted)continue
    if(!['NAME','INPUT','TEXTAREA'].includes(c.type)||!c.inputs?.length)return null
    for(const f of c.inputs){
      if(f.array||f.type!=='TEXT'||!['firstName','lastName','email','phone','comment'].includes(f.name)||
        !f.label||fields.some(v=>v.name===f.name)||!Number.isInteger(f.maxLength)||f.maxLength<1||f.maxLength>5000)return null
      fields.push({name:f.name,label:f.label,mandatory:!!f.mandatory,maxLength:f.maxLength})
    }
  }
  return ['firstName','lastName','email'].every(key=>fields.some(f=>f.name===key))?{separate,fields}:null
}

export function mxn(value?:{currency:string;value:string}){
  if(value?.currency!=='MXN'||typeof value.value!=='string'||!/^\d+(?:\.\d{1,2}0*)?$/.test(value.value))return null
  const cents=Math.round(Number(value.value)*100)
  return Number.isSafeInteger(cents)?cents:null
}

// Only called after matching the authenticated buyer, seats, amount and active reservation.
export async function reviewWix(config:WixConfig,eventId:string,reservationId:string,
  email:string,items:Review['items'],request=fetch):Promise<Review>{
  const read=async <T>(path:string,body?:object)=>{
    const r=await request('https://www.wixapis.com/events/'+path,{
      method:body?'POST':'GET',headers:{Authorization:config.apiKey,'wix-site-id':config.siteId,'Content-Type':'application/json'},
      redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000),body:body?JSON.stringify(body):undefined
    })
    if(!r.ok)throw Error('Wix no disponible')
    return r.json() as Promise<T>
  }
  const [registration,total]=await Promise.all([
    read<{event:EventInfo}>('v3/events/'+eventId+'?fields=FORM&fields=REGISTRATION').then(d=>registrationFor(d.event,eventId)).catch(()=>null),
    read<{invoice:{grandTotal:{currency:string;value:string}}}>('v1/checkout/invoices/'+reservationId,{eventId}).then(d=>mxn(d.invoice?.grandTotal)).catch(()=>null)
  ])
  return {email,items,total,registration}
}
