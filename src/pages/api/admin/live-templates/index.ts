import { collectionRoutes, LIVE_TEMPLATE } from '../../../../lib/admin-crud'

export const prerender = false
export const { GET, POST } = collectionRoutes(LIVE_TEMPLATE)
