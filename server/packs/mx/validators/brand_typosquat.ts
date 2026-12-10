import { createBrandValidator } from '../../../lib/brands.ts'
import brands from '../data/mx_brands.json'

export default createBrandValidator('mx.brand_typosquat', brands)
