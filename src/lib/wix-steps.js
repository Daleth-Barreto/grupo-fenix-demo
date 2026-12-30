(function plan(view, data, step) {
  const {fields,buttons,ticket,payment}=view
  if(payment || step>data.guests.length)return null
  const clean=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'')
  const aliases={firstName:['nombre','firstname'],lastName:['apellido','lastname'],email:['email','correoelectronico'],phone:['telefono','numerodetelefono','phone'],comment:['comentario','quieresagregaruncomentario','comment']}
  const buyer=data.separate && step===0
  const person=buyer?data.buyer:data.guests[Math.max(0,step-1)]
  if(!person || fields.length!==Object.keys(person).length)return null
  if(data.separate && (buyer?ticket!==0:ticket!==step))return null
  const action=step>0 && step<data.guests.length?'Siguiente entrada':'Continuar'
  if(buttons.filter(s=>s===action).length!==1)return null
  const keys=fields.map(f=>Object.keys(aliases).filter(k=>f.labels.some(s=>aliases[k].includes(clean(s)))))
  if(keys.some(k=>k.length!==1)||new Set(keys.flat()).size!==fields.length)return null
  const values=keys.map(([k])=>person[k])
  if(values.some((v,i)=>typeof v!=='string'||(fields[i].value && fields[i].value!==v)))return null
  return {values,action}
})
