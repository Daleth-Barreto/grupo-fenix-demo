export function validateChart(chart: unknown): { message: string }[]
export function expandChart(chart: unknown): {
  seats: { id: string; category?: string; row?: string; label: string; section?: string }[]
  areas: { label: string; category?: string; capacity: number }[]
}
