import { test } from 'node:test'
import assert from 'node:assert/strict'
import { esWix } from '../src/lib/wix-disponibilidad.ts'

const plano = (clave: string) => ({ nombre: 'Sala', zonas: [{ clave, nombre: 'Zona', color: '#000' }], filas: [], areas: [] }) as never

test('un plano importado de Wix cobra en Wix por defecto', () => {
  assert.equal(esWix({ plano: plano('wix-1') }), true)
  assert.equal(esWix({ plano: plano('central'), wix: { occupied: [] } as never }), true)
})

test('si el admin elige Stripe, ya no se cobra en Wix aunque venga de Wix', () => {
  assert.equal(esWix({ plano: plano('wix-1'), cobro: 'stripe' }), false)
})

test('un plano propio cobra con Stripe', () => {
  assert.equal(esWix({ plano: plano('central') }), false)
})
