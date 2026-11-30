import { itemRoutes, LIVE_TEMPLATE } from '../../../../lib/admin-crud'

export const prerender = false
export const { GET, PUT, DELETE } = itemRoutes(LIVE_TEMPLATE)
