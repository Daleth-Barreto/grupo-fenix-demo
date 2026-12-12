import { useEffect, useState } from 'react'
import { platformLabels, registerInstallation, type AppPlatform } from '../../lib/app-installation'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../store/auth.store'

type Installation = {
  installation_id: string
  platform: AppPlatform
  last_seen_at: string
}

const date = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' })

export default function InstallationList() {
  const userId = useAuthStore((state) => state.user?.id)
  const [result, setResult] = useState<{ userId: string; current: string | null; rows: Installation[] }>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!userId) return
    let active = true
    setFailed(false)
    async function load(account: string) {
      const current = await registerInstallation(account)
      const { data, error } = await supabase.from('app_installations')
        .select('installation_id, platform, last_seen_at').eq('user_id', account)
        .order('last_seen_at', { ascending: false }).limit(20)
      if (error) throw error
      if (active) setResult({ userId: account, current, rows: data as Installation[] })
    }
    void load(userId).catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [userId])

  if (failed) return <p role="status" className="p-4 text-sm text-on-surface-variant">No se pudieron consultar tus dispositivos.</p>
  if (!result || result.userId !== userId) return <p role="status" className="p-4 text-sm text-on-surface-variant">Consultando dispositivos…</p>
  if (!result.rows.length) return <p className="p-4 text-sm text-on-surface-variant">Todavía no hay dispositivos registrados.</p>

  return (
    <ul className="divide-y divide-surface-variant/70" aria-label="Últimos 20 dispositivos">
      {result.rows.map((row) => (
        <li key={row.installation_id} className="flex min-h-12 flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-primary">{platformLabels[row.platform]}</p>
            <p className="text-xs text-on-surface-variant">Última actividad <time dateTime={row.last_seen_at}>{date.format(new Date(row.last_seen_at))}</time></p>
          </div>
          {row.installation_id === result.current && <span className="text-xs font-semibold text-secondary">Este dispositivo</span>}
        </li>
      ))}
    </ul>
  )
}
