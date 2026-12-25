export type Quality = 'high' | 'low'

/**
 * Phones and weaker machines start on the cheap glass; `Stage` can also step
 * down later if the frame rate drops. Force a tier with ?quality=high|low.
 */
export function detectQuality(): Quality {
  const forced = new URLSearchParams(window.location.search).get('quality')
  if (forced === 'high' || forced === 'low') return forced
  const phone = window.matchMedia('(pointer: coarse) and (max-width: 900px)').matches
  return phone || (navigator.hardwareConcurrency || 8) <= 4 ? 'low' : 'high'
}
