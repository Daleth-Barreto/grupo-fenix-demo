import type { APIRoute } from 'astro'
import { requireRole, json } from '../../../lib/admin-auth'

export const prerender = false

// Transmisiones activas para el banner de Inicio. Nunca incluye la URL del stream.
export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await requireRole(request, locals, ['student', 'instructor', 'admin'])
  if (!auth.ok) return auth.response

  const query = (columns: string) => auth.db.from('lives').select(columns).eq('status', 'en_vivo').order('started_at', { ascending: false })
  // cover_image (la plantilla del tema) llega con docs/sql/pedidos_cliente.sql.
  let { data, error }: { data: unknown[] | null; error: { message: string } | null } = await query('id, title, speaker, cover_image')
  if (error && /cover_image/.test(error.message)) ({ data, error } = await query('id, title, speaker'))

  if (error) return json({ error: 'No se pudieron cargar las transmisiones.' }, 500)
  return json({ data: data ?? [] })
}
