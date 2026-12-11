import type { OfficialDomains, VerifiedStore } from '../../../engine/types.ts'
import { createBrandValidator, storesAsBrands } from '../../../lib/brands.ts'
import brands from '../data/mx_brands.json'
import sites from '../data/mx_official_domains.json'
import stores from '../data/mx_verified_stores.json'

export default createBrandValidator('mx.brand_typosquat', [...brands, ...storesAsBrands(stores as VerifiedStore[])], {
  sites: sites as OfficialDomains[],
  country: { es: 'México', en: 'Mexico' },
})
