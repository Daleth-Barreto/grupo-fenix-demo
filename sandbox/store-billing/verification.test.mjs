import assert from 'node:assert/strict'
import test from 'node:test'
import { verifyAppleSandboxPurchase, verifyGoogleSandboxPurchase, SandboxEntitlements } from './verification.ts'

const course = { kind: 'course', contentId: 'course-test', appleSku: 'course.ios', googleSku: 'course.android' }
const live = { kind: 'live', contentId: 'live-test', appleSku: 'live.ios', googleSku: 'live.android' }
const catalog = [course, live]
const accountToken = 'd8b4217d-4331-45f4-a1db-44979f66f065'
const bundleId = 'mx.fenix.tests'
const googleAccount = 'opaque-test-account'
const userId = 'fenix-test-account'
const apple = {
  environment: 'Sandbox', bundleId, type: 'Non-Consumable', quantity: 1, transactionId: '2',
  originalTransactionId: '1', appAccountToken: accountToken, productId: course.appleSku,
}
const offer = { quantity: 1, refundableQuantity: 1, consumptionState: 'CONSUMPTION_STATE_YET_TO_BE_CONSUMED' }
const google = {
  testPurchaseContext: { fopType: 'TEST' },
  purchaseStateContext: { purchaseState: 'PURCHASED' },
  obfuscatedExternalAccountId: googleAccount,
  acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
  productLineItem: [{ productId: live.googleSku, productOfferDetails: offer }],
}

const appleCheck = (patch = {}) => verifyAppleSandboxPurchase('fake-jws', { bundleId, userId, accountToken, catalog }, async (signed) => {
  assert.equal(signed, 'fake-jws')
  return { ...apple, ...patch }
})
const googleCheck = (patch = {}) => verifyGoogleSandboxPurchase('fake/token', { packageName: bundleId, userId, accountId: googleAccount, catalog },
  async () => 'fake-access-token',
  async (url, init) => {
    assert.equal(url, 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/mx.fenix.tests/purchases/productsv2/tokens/fake%2Ftoken')
    assert.match(init.headers.Authorization, /^Bearer /)
    assert.equal(init.redirect, 'error')
    return Response.json({ ...google, ...patch })
  })

test('Apple prueba un curso y restaura la misma compra sin duplicar acceso', async () => {
  const ledger = new SandboxEntitlements()
  const receipt = await appleCheck()
  assert.equal(receipt.product, course)
  assert.equal(ledger.grant(receipt), true)
  assert.equal(ledger.grant(await appleCheck({ transactionId: 'restored' })), false)
  assert.throws(() => ledger.grant({ ...receipt, account: 'otra-cuenta' }), /asociado/)
})

test('Apple rechaza firma inválida, producción, otra app, otra cuenta y revocaciones', async () => {
  await assert.rejects(verifyAppleSandboxPurchase('invalid', { bundleId, userId, accountToken, catalog },
    async () => { throw new Error('firma inválida') }), /firma/)
  for (const patch of [
    { environment: 'Production' }, { bundleId: 'otra.app' }, { appAccountToken: 'otra-cuenta' },
    { revocationDate: 1 }, { quantity: 2 }, { productId: 'desconocido' },
  ]) await assert.rejects(appleCheck(patch))
})

test('Google prueba un live, pide reconocimiento y no guarda el token en claro', async () => {
  const ledger = new SandboxEntitlements()
  const receipt = await googleCheck()
  assert.equal(receipt.product, live)
  assert.equal(receipt.needsAcknowledgement, true)
  assert.match(receipt.reference, /^[a-f0-9]{64}$/)
  assert.equal(ledger.grant(receipt), true)
  const recognized = await googleCheck({ acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED' })
  assert.equal(recognized.needsAcknowledgement, false)
  assert.equal(ledger.grant(recognized), false)
})

test('Google rechaza pago pendiente, cancelado, reembolsado, de producción o de otra cuenta', async () => {
  for (const patch of [
    { purchaseStateContext: { purchaseState: 'PENDING' } },
    { purchaseStateContext: { purchaseState: 'CANCELLED' } },
    { testPurchaseContext: undefined }, { testPurchaseContext: {} }, { obfuscatedExternalAccountId: 'otra-cuenta' },
    { productLineItem: [{ productId: live.googleSku, productOfferDetails: { ...offer, refundableQuantity: 0 } }] },
    { productLineItem: [{ productId: 'desconocido', productOfferDetails: offer }] },
  ]) await assert.rejects(googleCheck(patch))
})

test('un live se puede mapear en Apple y Google a un solo acceso de la cuenta Fénix', async () => {
  const ledger = new SandboxEntitlements()
  assert.equal(ledger.grant(await appleCheck({ productId: live.appleSku })), true)
  assert.equal(ledger.grant(await googleCheck()), false)
})
