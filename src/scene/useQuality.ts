import { useState } from 'react'
import { detectQuality, isQualityForced, type Quality } from './quality'

/** Sharpest canvas worth paying for: beyond this, extra pixels only cost frames. */
const SHARPEST = { high: 1.75, low: 1.5 }

interface Level {
  quality: Quality
  maxDpr: number
}

/** What each stage settled on, so reopening one does not start with the same stutter again. */
const settled = new Map<string, Level>()

function start(): Level {
  const quality = detectQuality()
  return { quality, maxDpr: SHARPEST[quality] }
}

/** For a PerformanceMonitor: anything that misses frames regularly is too slow, whatever the display's rate. */
export const getFrameBounds = (refreshRate: number): [number, number] => [Math.min(52, refreshRate * 0.87), 60]

/**
 * Quality of one 3D stage. `stepDown` is for a PerformanceMonitor: it sheds
 * resolution first, then the expensive glass and reflections.
 */
export function useQuality(stage: string) {
  const [level, setLevel] = useState(() => settled.get(stage) ?? start())

  const stepDown = () => {
    // A throttled background tab is not a slow machine.
    if (document.hidden || isQualityForced()) return
    const dpr = Math.min(window.devicePixelRatio, level.maxDpr)
    const next: Level = dpr > 1 ? { ...level, maxDpr: dpr > 1.3 ? 1.25 : 1 } : { ...level, quality: 'low' }
    settled.set(stage, next)
    setLevel(next)
  }

  return { quality: level.quality, dpr: [1, level.maxDpr] as [number, number], stepDown }
}
