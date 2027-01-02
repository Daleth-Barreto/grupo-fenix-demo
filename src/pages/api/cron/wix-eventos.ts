import type { APIRoute } from 'astro'
import { json } from '../../../lib/admin-auth'
import { getEnv } from '../../../lib/server-env'
import { sincronizarWix } from '../../../lib/wix-eventos'

import { sincronizarCursosWix } from '../../../lib/wix-cursos'

export const prerender = false

// Respaldo: Vercel Cron lo llama con Authorization: Bearer CRON_SECRET por si la automatización de Wix falla.
export const GET: APIRoute = async ({ request }) => {
  const secret = getEnv('CRON_SECRET')
  if (!secret) return json({ error: 'Cron sin configurar.' }, 503)
  if (request.headers.get('authorization') !== `Bearer ${secret}`) return json({ error: 'No autorizado' }, 401)
  // Un fallo en el catálogo público no impide guardar los congresos y viceversa.
  const [eventos,cursos]=await Promise.allSettled([sincronizarWix(),sincronizarCursosWix()])
  for(const [nombre,resultado] of [['eventos',eventos],['cursos',cursos]] as const){
    if(resultado.status==='rejected')console.error('[cron wix]',nombre,resultado.reason instanceof Error ? resultado.reason.message.slice(0,180) : 'Error')
  }
  const parcial=cursos.status==='fulfilled' && cursos.value.fallos.length>0
  if(parcial)console.warn('[cron wix] Fichas pendientes',cursos.value.fallos)
  return json({
    ...(eventos.status==='fulfilled'?eventos.value:{error:'Falló la sincronización de congresos.'}),
    cursos:cursos.status==='fulfilled'?cursos.value:{error:'Falló la sincronización de cursos.'},
  },eventos.status==='rejected'||cursos.status==='rejected'||parcial ? 502 : 200)
}
