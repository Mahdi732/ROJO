export type Quality = 'high' | 'low'

const readForced = () => new URLSearchParams(window.location.search).get('quality')

/** With ?quality=high|low in the address, stages stay on that tier. */
export const isQualityForced = () => ['high', 'low'].includes(readForced() ?? '')

/** Phones and weaker machines start on the cheap glass; `useQuality` can also step down later. */
export function detectQuality(): Quality {
  const forced = readForced()
  if (forced === 'high' || forced === 'low') return forced
  const phone = window.matchMedia('(pointer: coarse) and (max-width: 900px)').matches
  return phone || (navigator.hardwareConcurrency || 8) <= 4 ? 'low' : 'high'
}
