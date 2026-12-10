import type { Locale } from '../engine/types.ts'

export const pick = (locale: Locale, es: string, en: string): string => (locale === 'en' ? en : es)
