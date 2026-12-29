import assert from 'node:assert/strict'
import test from 'node:test'
import { effectiveLiveStatus, MAX_LIVE_DURATION_MS } from '../src/lib/live-status.ts'

const now = Date.parse('2026-12-12T21:00:00Z')
const at = (offset) => new Date(now + offset).toISOString()

test('una transmisión de semanas anteriores deja de estar en vivo', () => {
  assert.equal(effectiveLiveStatus({ status: 'en_vivo', started_at: '2026-11-22T18:00:00Z' }, now), 'finalizado')
  assert.equal(effectiveLiveStatus({ status: 'en_vivo', started_at: at(-MAX_LIVE_DURATION_MS) }, now), 'finalizado')
})

test('respeta inicio reciente, hora de cierre, horario futuro y estados manuales', () => {
  assert.equal(effectiveLiveStatus({ status: 'en_vivo', started_at: at(-60_000) }, now), 'en_vivo')
  assert.equal(effectiveLiveStatus({ status: 'en_vivo', started_at: at(-60_000), ended_at: at(0) }, now), 'finalizado')
  assert.equal(effectiveLiveStatus({ status: 'en_vivo', scheduled_at: at(60_000), created_at: at(-60_000) }, now), 'programado')
  assert.equal(effectiveLiveStatus({ status: 'programado', scheduled_at: at(-MAX_LIVE_DURATION_MS) }, now), 'programado')
  assert.equal(effectiveLiveStatus({ status: 'cancelado', started_at: at(-60_000) }, now), 'cancelado')
})

test('cierra registros heredados sin inicio válido y usa la creación como respaldo', () => {
  assert.equal(effectiveLiveStatus({ status: 'en_vivo', started_at: 'invalido' }, now), 'finalizado')
  assert.equal(effectiveLiveStatus({ status: 'en_vivo', created_at: at(-60_000) }, now), 'en_vivo')
  assert.equal(effectiveLiveStatus({ status: 'en_vivo', started_at: at(-60_000), scheduled_at: at(-2 * MAX_LIVE_DURATION_MS) }, now), 'en_vivo')
})
