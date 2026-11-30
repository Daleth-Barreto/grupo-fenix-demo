import { itemRoutes, EVENT_SPEAKER } from '../../../../lib/admin-crud'

export const prerender = false
export const { GET, PUT, DELETE } = itemRoutes(EVENT_SPEAKER)
