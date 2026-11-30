import { collectionRoutes, EVENT_SPEAKER } from '../../../../lib/admin-crud'

export const prerender = false
export const { GET, POST } = collectionRoutes(EVENT_SPEAKER)
