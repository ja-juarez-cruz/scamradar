import type { VerifiedStore } from '../../../engine/types.ts'
import { createVerifiedStoreValidator } from '../../../lib/verified-stores.ts'
import stores from '../data/mx_verified_stores.json'

export default createVerifiedStoreValidator('mx.verified_store', { es: 'Radar México', en: 'Mexico Radar' }, stores as VerifiedStore[])
