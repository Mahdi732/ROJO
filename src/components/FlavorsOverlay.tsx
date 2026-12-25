import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react'
import type { KeyboardEvent } from 'react'
import { ARC_ORDER, FLAVORS, type Flavor } from '../config/flavors'
import { nearestStep, wrap } from '../scene/orbit'

const TOTAL = String(FLAVORS.length).padStart(2, '0')

interface Props {
  flavor: Flavor
  step: number
  onStep: (step: number) => void
  onExplore: () => void
  inert: boolean
}

/** Header and bottom dock of the flavor carousel. */
export function FlavorsOverlay({ flavor, step, onStep, onExplore, inert }: Props) {
  const slot = wrap(step)

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowLeft') onStep(step - 1)
    if (event.key === 'ArrowRight') onStep(step + 1)
  }

  return (
    <div className="overlay overlay--flavors" inert={inert} onKeyDown={onKeyDown}>
      <header className="flavors__header">
        <div>
          <p className="flavors__range">01 — {TOTAL}</p>
          <h2 className="flavors__title">Flavors</h2>
        </div>
        <p className="flavors__range">Cold-pressed · 330ml</p>
      </header>

      <div className="dock">
        <div aria-live="polite">
          <p className="dock__meta">
            <span>
              {flavor.id} / {TOTAL} · Cold-pressed · Zero sugar
            </span>
            {flavor.specialEdition && <span className="tag">Special Edition</span>}
          </p>
          <h3 className="dock__name">{flavor.name}</h3>
        </div>

        <div className="dock__actions">
          <button type="button" className="round" aria-label="Previous flavor" onClick={() => onStep(step - 1)}>
            <ChevronLeft aria-hidden="true" />
          </button>
          <button type="button" className="dock__cta" aria-haspopup="dialog" onClick={onExplore}>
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
    </div>
  )
}
