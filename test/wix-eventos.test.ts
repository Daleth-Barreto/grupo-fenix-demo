import { test } from 'node:test'
import assert from 'node:assert/strict'
import { avisoValido, eventoDesdeWix, fechaLocal, imagenWix } from '../src/lib/wix-eventos-datos.ts'

const base = {
  id: '2fd1a358-1111-4222-8333-444455556666',
  title: '  3er. Congreso Nacional de Tanatología ',
  shortDescription: 'Congreso presencial.',
  status: 'UPCOMING',
  dateAndTimeSettings: { startDate: '2027-05-21T15:00:00Z', endDate: '2027-05-23T03:30:00Z', timeZoneId: 'America/Mexico_City' },
  location: { name: 'Auditorio Metropolitano', type: 'VENUE', address: { formattedAddress: 'Calle Sirio 1, 73700 Puebla, Pue., México', city: 'Puebla' } },
  mainImage: 'wix:image://v1/abc123~mv2.jpg/portada.jpg#originWidth=800&originHeight=600',
  eventPageUrl: { base: 'https://www.eventosgrupofenix.com/', path: '/event-details/tanatologia' },
}

test('convierte un evento de Wix al formato de la app', () => {
  assert.deepEqual(eventoDesdeWix(base), {
    wix_event_id: base.id,
    title: '3er. Congreso Nacional de Tanatología',
    description: 'Congreso presencial.',
    start_date: '2027-05-21',
    end_date: '2027-05-22',
    location: 'Auditorio Metropolitano, Puebla',
    venue_name: 'Auditorio Metropolitano',
    modality: 'presencial',
    cover_image: 'https://static.wixstatic.com/media/abc123~mv2.jpg',
    wix_event_url: 'https://www.eventosgrupofenix.com/event-details/tanatologia',
    canceled: false,
  })
})

test('la fecha se toma en la zona del evento, no en UTC', () => {
  assert.equal(fechaLocal('2027-05-23T03:30:00Z', 'America/Mexico_City'), '2027-05-22')
  assert.equal(fechaLocal('nada', 'America/Mexico_City'), '')
})

test('eventos en línea, cancelados y sin datos', () => {
  assert.equal(eventoDesdeWix({ ...base, location: { type: 'ONLINE' } })?.modality, 'en_linea')
  assert.equal(eventoDesdeWix({ ...base, status: 'CANCELED' })?.canceled, true)
  assert.equal(eventoDesdeWix({ ...base, id: 'x' }), null)
  assert.equal(eventoDesdeWix({ ...base, title: ' ' }), null)
  assert.equal(eventoDesdeWix({ ...base, eventPageUrl: { base: 'https://otro.com', path: '/pagina' } })?.wix_event_url, '')
})

test('imágenes de Wix en sus distintas formas', () => {
  assert.equal(imagenWix({ url: 'https://static.wixstatic.com/media/x.jpg' }), 'https://static.wixstatic.com/media/x.jpg')
  assert.equal(imagenWix({ id: 'y.png' }), 'https://static.wixstatic.com/media/y.png')
  assert.equal(imagenWix('http://inseguro.com/a.jpg'), '')
  assert.equal(imagenWix(undefined), '')
})

test('el aviso de la automatización exige el secreto exacto', () => {
  const s = 'x'.repeat(40)
  assert.equal(avisoValido({ secret: s }, s), true)
  assert.equal(avisoValido({ data: { secret: s } }, s), true)
  assert.equal(avisoValido({ secret: s.slice(1) + 'y' }, s), false)
  assert.equal(avisoValido({ secret: s }, 'corto'), false)
  assert.equal(avisoValido(null, s), false)
})
