/** Ícono para cada cosa de "Qué incluye". Lo que no esté aquí sale con una palomita. */
const ICONS: Array<[RegExp, string]> = [
  [/conferencia/i, 'groups'],
  [/constancia|diploma|certificad/i, 'workspace_premium'],
  [/kit|bienvenida/i, 'redeem'],
  [/material/i, 'description'],
  [/caf[eé]|coffee/i, 'coffee'],
  [/comida|alimento|desayuno|cena/i, 'restaurant'],
  [/hospedaje|hotel|habitaci/i, 'hotel'],
  [/transporte|traslado/i, 'directions_bus'],
  [/grabaci|video/i, 'videocam'],
  [/taller/i, 'construction'],
  [/app/i, 'smartphone'],
  [/estacionamiento/i, 'local_parking'],
]

export function includeIcon(text: string): string {
  return ICONS.find(([pattern]) => pattern.test(text))?.[1] ?? 'check_circle'
}

/** Lo de siempre, para los eventos que todavía no tienen su lista propia. */
export const DEFAULT_INCLUDES = [
  'Acceso a todas las conferencias',
  'Kit de bienvenida',
  'Material de trabajo',
  'Coffee break',
  'Constancia con valor curricular',
]
