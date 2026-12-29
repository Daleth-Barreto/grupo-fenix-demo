import { createHash } from 'node:crypto'

type Store = 'apple' | 'google'
export type StoreProduct = {
  kind: 'course' | 'live'
  contentId: string
  appleSku: string
  googleSku: string
}

export type SandboxPurchase = {
  store: Store
  reference: string
  account: string
  product: StoreProduct
  needsAcknowledgement: boolean
}

type AppleTransaction = {
  environment?: string
  bundleId?: string
  type?: string
  quantity?: number
  transactionId?: string
  originalTransactionId?: string
  productId?: string
  appAccountToken?: string
  revocationDate?: number
}

type GooglePurchase = {
  productLineItem?: { productId?: string; productOfferDetails?: { quantity?: number; refundableQuantity?: number; consumptionState?: string } }[]
  purchaseStateContext?: { purchaseState?: string }
  testPurchaseContext?: { fopType?: string } | null
  obfuscatedExternalAccountId?: string
  acknowledgementState?: string
}

function findProduct(catalog: readonly StoreProduct[], store: Store, sku: string | undefined) {
  const matches = catalog.filter((product) => (store === 'apple' ? product.appleSku : product.googleSku) === sku)
  if (matches.length !== 1) throw new Error('Producto de prueba desconocido o ambiguo.')
  return matches[0]
}

// El adaptador real debe usar SignedDataVerifier de Apple con Environment.SANDBOX.
// Este módulo solo acepta lo que devuelve el verificador del servidor, no JSON del cliente.
export async function verifyAppleSandboxPurchase(
  signedTransaction: string,
  expected: { bundleId: string; userId: string; accountToken: string; catalog: readonly StoreProduct[] },
  verifySignedTransaction: (signed: string) => Promise<AppleTransaction>,
): Promise<SandboxPurchase> {
  if (!signedTransaction) throw new Error('Falta la transacción firmada por Apple.')
  const tx = await verifySignedTransaction(signedTransaction)
  if (tx.environment !== 'Sandbox' || !expected.bundleId || tx.bundleId !== expected.bundleId) {
    throw new Error('La compra de Apple no pertenece al Sandbox de esta app.')
  }
  if (!expected.userId || !expected.accountToken || tx.appAccountToken?.toLowerCase() !== expected.accountToken.toLowerCase()) {
    throw new Error('La compra de Apple pertenece a otra cuenta.')
  }
  if (tx.revocationDate != null || tx.type !== 'Non-Consumable' || tx.quantity !== 1 || !tx.originalTransactionId || !tx.transactionId) {
    throw new Error('La compra de Apple no es un desbloqueo válido.')
  }
  return {
    store: 'apple',
    reference: tx.originalTransactionId,
    account: expected.userId,
    product: findProduct(expected.catalog, 'apple', tx.productId),
    needsAcknowledgement: false,
  }
}

export async function verifyGoogleSandboxPurchase(
  purchaseToken: string,
  expected: { packageName: string; userId: string; accountId: string; catalog: readonly StoreProduct[] },
  getAccessToken: () => Promise<string>,
  fetchPurchase: typeof fetch = fetch,
): Promise<SandboxPurchase> {
  if (!purchaseToken || !expected.packageName || !expected.userId || !expected.accountId) throw new Error('Faltan datos para verificar la compra de Google.')
  const url = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(expected.packageName)}/purchases/productsv2/tokens/${encodeURIComponent(purchaseToken)}`
  const response = await fetchPurchase(url, {
    headers: { Authorization: `Bearer ${await getAccessToken()}`, Accept: 'application/json' },
    redirect: 'error',
  })
  if (!response.ok) throw new Error('Google Play no pudo verificar la compra de prueba.')
  const purchase = await response.json() as GooglePurchase
  if (purchase.testPurchaseContext?.fopType !== 'TEST') {
    throw new Error('Google Play no clasificó esta compra como prueba.')
  }
  if (purchase.obfuscatedExternalAccountId !== expected.accountId) throw new Error('La compra de Google pertenece a otra cuenta.')
  if (purchase.purchaseStateContext?.purchaseState !== 'PURCHASED') throw new Error('La compra de Google todavía no está confirmada.')
  if (purchase.acknowledgementState !== 'ACKNOWLEDGEMENT_STATE_PENDING' && purchase.acknowledgementState !== 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED') {
    throw new Error('Google Play devolvió un estado de reconocimiento desconocido.')
  }
  const items = purchase.productLineItem
  const offer = items?.[0]?.productOfferDetails
  if (items?.length !== 1 || offer?.quantity !== 1 || offer.refundableQuantity !== 1 || offer.consumptionState !== 'CONSUMPTION_STATE_YET_TO_BE_CONSUMED') {
    throw new Error('La compra de Google no es un desbloqueo válido.')
  }
  return {
    store: 'google',
    reference: createHash('sha256').update(purchaseToken).digest('hex'),
    account: expected.userId,
    product: findProduct(expected.catalog, 'google', items[0].productId),
    needsAcknowledgement: purchase.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING',
  }
}

// Libro de pruebas efímero. El flujo de tiendas todavía no concede accesos en Supabase.
export class SandboxEntitlements {
  private readonly receipts = new Map<string, SandboxPurchase>()
  private readonly access = new Set<string>()

  grant(purchase: SandboxPurchase): boolean {
    const key = JSON.stringify([purchase.store, purchase.reference])
    const target = JSON.stringify([purchase.account, purchase.product.kind, purchase.product.contentId])
    const previous = this.receipts.get(key)
    if (previous && (previous.account !== purchase.account || previous.product.kind !== purchase.product.kind || previous.product.contentId !== purchase.product.contentId)) {
      throw new Error('El comprobante ya está asociado a otra compra.')
    }
    this.receipts.set(key, purchase)
    const firstGrant = !this.access.has(target)
    this.access.add(target)
    return firstGrant
  }
}
