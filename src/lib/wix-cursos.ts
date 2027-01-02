import { createClient } from '@supabase/supabase-js'
import { getEnv } from './server-env'
import { leerCursosPublicos } from './wix-cursos-publicos'

export async function sincronizarCursosWix(){
  const token=getEnv('SEATJS_SERVER_KEY')
  if(!token) throw Error('Falta configurar la llave de sincronización')
  const {items,fallos}=await leerCursosPublicos()
  const db=createClient(getEnv('PUBLIC_SUPABASE_URL'),getEnv('PUBLIC_SUPABASE_ANON_KEY'),{auth:{persistSession:false}})
  const {data,error}=await db.rpc('fenix_wix_courses_sync',{token,items})
  if(error)throw Error('Error al guardar cursos de Wix: '+error.code)
  return {...data,leidos:items.length,fallos}
}
