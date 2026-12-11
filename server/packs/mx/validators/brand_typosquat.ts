import { createBrandValidator, storesAsBrands } from '../../../lib/brands.ts'
import brands from '../data/mx_brands.json'
import stores from '../data/mx_verified_stores.json'
import type { VerifiedStore } from '../../../engine/types.ts'

export default createBrandValidator('mx.brand_typosquat', [...brands, ...storesAsBrands(stores as VerifiedStore[])])
