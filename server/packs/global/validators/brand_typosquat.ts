import { createBrandValidator } from '../../../lib/brands.ts'
import brands from '../data/brands.json'

export default createBrandValidator('global.brand_typosquat', brands)
