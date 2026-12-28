// Pruebas del formato propio del plano y del convertidor de Wix. Correr con: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { planoDesdeWix, type ImportacionWix } from '../src/lib/plano-wix.ts'
import { expandirPlano, limitesPlano, nombreAsiento, validarPlano, type Plano } from '../src/lib/plano.ts'

const wix = JSON.parse(readFileSync(new URL('./fixtures/wix-puebla.json', import.meta.url), 'utf8')) as ImportacionWix
const copia = <T>(v: T): T => JSON.parse(JSON.stringify(v))

test('convierte el Auditorio Metropolitano de Wix completo', () => {
  const { plano, precios, wix: ocupacion } = planoDesdeWix(wix)
  assert.deepEqual(validarPlano(plano), [])
  const { seats } = expandirPlano(plano)
  assert.equal(seats.length, 2570)
  assert.equal(plano.zonas.length, 6)
  assert.equal(new Set(seats.map((s) => s.id)).size, 2570, 'ids únicos')
  assert.equal(ocupacion?.occupied.length, wix.places!.filter((p) => p.occupied).length, 'lugares vendidos en Wix')
  assert.equal(precios['wix-5'], 1650)
  assert.equal(precios['wix-6'], null, 'zona sin precio en Wix queda fuera de venta')
  assert.ok(plano.zonas.every((z) => /^#[0-9a-f]{6}$/.test(z.color)), 'colores rgb() convertidos a hex')
  assert.ok(JSON.stringify(plano).length < 150_000, 'el plano pesa poco')
})

test('los asientos de una fila quedan en orden y separados', () => {
  const { plano } = planoDesdeWix(wix)
  for (const fila of plano.filas) {
    for (let i = 1; i < fila.asientos.length; i++) {
      const [, , x0, y0] = fila.asientos[i - 1], [, , x1, y1] = fila.asientos[i]
      const d = Math.hypot(x1 - x0, y1 - y0)
      assert.ok(d > 20 && d < 80, `separación razonable en fila ${fila.fila}: ${d}`)
    }
  }
})

test('nombre del asiento para el boleto', () => {
  const { plano } = planoDesdeWix(wix)
  const s = expandirPlano(plano).seats[0]
  assert.match(nombreAsiento(plano, s), /^GRAN VIP · Fila A · Asiento 1$/)
})

test('límites encierran todos los asientos', () => {
  const { plano } = planoDesdeWix(wix)
  const b = limitesPlano(plano)
  for (const s of expandirPlano(plano).seats) assert.ok(s.x > b.x && s.x < b.x + b.ancho && s.y > b.y && s.y < b.y + b.alto)
})

test('rechaza planos dañados', () => {
  const { plano } = planoDesdeWix(wix)
  assert.match(validarPlano({ version: 1, objects: [] })[0], /formato de Grupo Fénix/, 'plano de SeatJS')
  const dup = copia(plano); dup.filas[1].asientos[0][0] = dup.filas[0].asientos[0][0]
  assert.match(validarPlano(dup)[0], /mismo identificador/)
  const sinZona = copia(plano); sinZona.filas[0].zona = 'no-existe'
  assert.match(validarPlano(sinZona)[0], /sin zona/)
  const color = copia(plano); color.zonas[0].color = 'red'
  assert.match(validarPlano(color)[0], /zona incompleta/)
  const coord = copia(plano); (coord.filas[0].asientos[0] as unknown[])[2] = 'x'
  assert.match(validarPlano(coord)[0], /asiento incompleto/)
  const ga = copia(plano); ga.filas[0].asientos[0][0] = 'ga:trampa'
  assert.match(validarPlano(ga)[0], /asiento incompleto/, 'no deja ids que choquen con admisión general')
  const vacio: Plano = { ...copia(plano), filas: [], areas: [] }
  assert.match(validarPlano(vacio).join(' '), /Agrega lugares/)
})

test('áreas de admisión general', () => {
  const { plano } = planoDesdeWix(wix)
  const p: Plano = { ...copia(plano), areas: [{ etiqueta: 'Explanada', zona: 'wix-1', capacidad: 100, x: 0, y: 0, ancho: 300, alto: 200 }] }
  assert.deepEqual(validarPlano(p), [])
  assert.equal(expandirPlano(p).areas[0].capacity, 100)
  const choca = copia(p); choca.areas[0].etiqueta = p.filas[0].asientos[0][0]
  assert.match(validarPlano(choca)[0], /mismo nombre/)
})

test('errores claros al importar planos de Wix no compatibles', () => {
  assert.throws(() => planoDesdeWix({ plan: {} } as ImportacionWix), /no trae un plano/)
  const dos = copia(wix); dos.plan.sections![1].elements![0].multiRowProperties!.rows!.push({ title: 'B', capacity: 1 })
  assert.throws(() => planoDesdeWix(dos), /tipo de bloque/)
  const ocup = copia(wix); ocup.places!.pop()
  assert.throws(() => planoDesdeWix(ocup), /disponibilidad de Wix no coincide/)
  const aforo = copia(wix); aforo.plan.totalCapacity = 10
  assert.throws(() => planoDesdeWix(aforo), /aforo/)
})

test('fila recta sin curva', () => {
  const recta: ImportacionWix = { plan: { title: 'Sala', totalCapacity: 3, categories: [{ id: 1, title: 'General' }], sections: [{ title: 'A', elements: [{
    type: 'MULTI_ROW', categoryId: 1, places: [0, 1, 2].map((i) => ({ id: 'p' + i, index: i, label: String(i + 1), capacity: 1, categoryId: 1 })),
    uiProperties: { x: 0, y: 0, width: 300, height: 30, rotationAngle: 0 }, multiRowProperties: { curved: false, rows: [{ title: 'A', capacity: 3 }] },
  }] }] } }
  const { plano, wix: ocupacion } = planoDesdeWix(recta)
  assert.deepEqual(plano.filas[0].asientos.map((a) => [a[2], a[3]]), [[50, 15], [150, 15], [250, 15]])
  assert.equal(ocupacion, undefined, 'sin datos de ocupación no inventa vendidos')
})
