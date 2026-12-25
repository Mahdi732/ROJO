import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { AnimatePresence, motion, useInView } from 'motion/react'
import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { ARC_ORDER, FLAVORS, type Flavor } from '../config/flavors'
import { nearestStep, wrap } from '../scene/orbit'
import { ExploreView } from './ExploreView'
import { SceneBoundary } from './SceneBoundary'

const FlavorStage = lazy(() => import('../scene/FlavorStage'))

interface Props {
  step: number
  onStep: (step: number) => void
  /** Glow of the hero above, so the two backgrounds meet in the same color. */
  seam: Pick<Flavor, 'glow' | 'floorTint'>
}

export function Flavors({ step, onStep, seam }: Props) {
  const root = useRef<HTMLElement>(null)
  const visible = useInView(root, { amount: 0.3 })
  const revealed = useInView(root, { amount: 0.4, once: true })
  const [mounted, setMounted] = useState(false)
  const [exploring, setExploring] = useState(false)

  // Let the hero load alone, then prepare this scene before it is needed.
  useEffect(() => {
    const timer = window.setTimeout(() => setMounted(true), 2500)
    return () => window.clearTimeout(timer)
  }, [])

  const slot = wrap(step)
  const flavor = FLAVORS[ARC_ORDER[slot]]
  const total = String(FLAVORS.length).padStart(2, '0')

  const style = {
    '--glow-core': flavor.glow.core,
    '--glow-mid': flavor.glow.mid,
    '--seam-core': seam.glow.core,
    '--seam-mid': seam.glow.mid,
    '--seam-tint': seam.floorTint,
  } as CSSProperties

  const onKeyDown = (event: KeyboardEvent) => {
    if (exploring) return
    if (event.key === 'ArrowLeft') onStep(step - 1)
    if (event.key === 'ArrowRight') onStep(step + 1)
  }

  return (
    <section
      ref={root}
      id="flavors"
      className="flavors"
      style={style}
      data-revealed={revealed}
      aria-labelledby="flavors-title"
      onKeyDown={onKeyDown}
    >
      <div className="flavors__backdrop" aria-hidden="true">
        <div className="flavors__seam" />
        <div className="flavors__beam" />
      </div>

      <div className="flavors__number" aria-hidden="true">
        <AnimatePresence initial={false}>
          <motion.span
            key={flavor.id}
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.03 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          >
            {flavor.id}
          </motion.span>
        </AnimatePresence>
      </div>

      <SceneBoundary>
        <Suspense fallback={<span className="loader__track flavors__loader" role="status" aria-label="Loading flavors" />}>
          {(mounted || visible) && (
            <FlavorStage step={step} onStep={onStep} running={visible && !exploring} revealed={revealed} />
          )}
        </Suspense>
      </SceneBoundary>

      <header className="flavors__header">
        <div>
          <p className="flavors__range">01 — {total}</p>
          <h2 id="flavors-title" className="flavors__title">
            Flavors
          </h2>
        </div>
        <p className="flavors__range">Cold-pressed · 330ml</p>
      </header>

      <div className="dock">
        <div aria-live="polite">
          <p className="dock__meta">
            <span>
              {flavor.id} / {total} · Cold-pressed · Zero sugar
            </span>
            {flavor.specialEdition && <span className="tag">Special Edition</span>}
          </p>
          <h3 className="dock__name">{flavor.name}</h3>
        </div>

        <div className="dock__actions">
          <button type="button" className="round" aria-label="Previous flavor" onClick={() => onStep(step - 1)}>
            <ChevronLeft aria-hidden="true" />
          </button>
          <button type="button" className="dock__cta" aria-haspopup="dialog" onClick={() => setExploring(true)}>
            Explore
            <ArrowUpRight size={20} strokeWidth={2} aria-hidden="true" />
          </button>
          <button type="button" className="round" aria-label="Next flavor" onClick={() => onStep(step + 1)}>
            <ChevronRight aria-hidden="true" />
          </button>
        </div>

        <div className="progress" role="group" aria-label="Flavors">
          {ARC_ORDER.map((flavorIndex, index) => (
            <button
              key={flavorIndex}
              type="button"
              aria-label={`${FLAVORS[flavorIndex].id} ${FLAVORS[flavorIndex].name}`}
              aria-current={index === slot}
              onClick={() => onStep(nearestStep(step, index))}
            />
          ))}
        </div>
        <p className="dock__hint">Drag to navigate</p>
      </div>

      {exploring && <ExploreView flavor={flavor} onClose={() => setExploring(false)} />}
    </section>
  )
}
