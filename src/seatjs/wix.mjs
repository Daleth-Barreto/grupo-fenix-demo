export function wixSnapshot(places, seats, importedAt) {
  if (!Array.isArray(places)) throw Error('Wix no indicó la disponibilidad de los lugares.')
  const occupancy = new Map(places.map(p => [p.placeId,p.occupied]))
  if (places.length !== seats.length || occupancy.size !== seats.length ||
      seats.some(seat => ![0,1].includes(occupancy.get(seat.id)))) {
    throw Error('La disponibilidad de Wix no coincide con el plano. Vuelve a importar.')
  }
  return { occupied: seats.filter(s=>occupancy.get(s.id)).map(s=>s.id), importedAt }
}

function color(value) {
  if (/^#[a-f\d]{6}$/i.test(value)) return value
  const rgb = /^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/.exec(value)
  if (rgb && rgb.slice(1).every(n => Number(n) <= 255)) {
    return '#' + rgb.slice(1).map(n => Number(n).toString(16).padStart(2, '0')).join('')
  }
}

export function fromWix({ plan }) {
  const categories = plan.categories.map(category => ({
    key: 'wix-' + category.id,
    label: category.title,
    color: color(category.config?.color),
  }))
  const objects = []
  const ids = new Set()
  for (const section of plan.sections) {
    for (const element of section.elements) {
      if (element.type === 'SHAPE' && !element.places?.length) continue
      const layout = element.uiProperties
      const group = element.multiRowProperties
      if (element.type !== 'MULTI_ROW' || group?.rows?.length !== 1 || !layout) {
        throw Error('Este plano contiene un tipo de bloque de Wix todavía incompatible.')
      }
      const row = group.rows[0]
      const count = element.places.length
      if (!count || count !== row.capacity || element.overrides?.length) {
        throw Error('La fila de Wix tiene lugares incompletos o modificaciones individuales.')
      }

      // Wix da la caja exterior de la fila. SeatJS rota en torno al centro del arco.
      const rotation = layout.rotationAngle ?? 0
      const angle = rotation * Math.PI / 180
      const radius = group.curved ? group.curveRadius : 0
      const span = group.curved ? (group.curveAngleTo - group.curveAngleFrom + 360) % 360 : 0
      const radians = span * Math.PI / 180
      const spacing = (radius ? radius * radians : layout.width) / count
      const offset = radius * (1 - Math.cos(radians / 2)) / 2
      if (![rotation, layout.x, layout.y, layout.width, layout.height, spacing, offset].every(Number.isFinite) || spacing <= 0) {
        throw Error('Faltan coordenadas del plano.')
      }
      const seats = {}
      for (const place of element.places) {
        if (!place.id || ids.has(place.id) || place.capacity !== 1 || seats[place.index + 1] ||
            !Number.isInteger(place.index) || place.index < 0 || place.index >= count) {
          throw Error('Revisa la numeración de los asientos de Wix.')
        }
        ids.add(place.id)
        seats[place.index + 1] = { id: place.id, label: String(place.label) }
        if (place.categoryId !== element.categoryId) seats[place.index + 1].category = 'wix-' + place.categoryId
      }
      objects.push({
        type: 'section',
        x: layout.x + layout.width / 2 + Math.sin(angle) * offset,
        y: layout.y + layout.height / 2 - Math.cos(angle) * offset,
        rotation, seatSpacing: spacing, curve: -span * (count - 1) / count,
        category: 'wix-' + element.categoryId,
        rows: [{ label: row.title, count, seats }],
      })
    }
  }
  if (!ids.size || ids.size !== plan.totalCapacity) throw Error('El aforo del archivo no coincide con las filas.')
  return { version: 1, name: plan.title, categories, objects }
}
