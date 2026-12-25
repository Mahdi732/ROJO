import { X } from 'lucide-react'
import { lazy, Suspense, useLayoutEffect, useRef, useState, type AnimationEvent, type CSSProperties } from 'react'
import { SPECS, type Flavor } from '../config/flavors'
import { SceneBoundary } from './SceneBoundary'

const ExploreCan = lazy(() => import('../scene/ExploreCan'))

interface Props {
  flavor: Flavor
  onClose: () => void
}

/** A native modal dialog, so focus trapping, ESC and focus return come built in. */
export function ExploreView({ flavor, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [closing, setClosing] = useState(false)
  const [requested, setRequested] = useState(false)

  // Layout effect: it must close while still in the page to hand focus back.
  useLayoutEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  const onAnimationEnd = (event: AnimationEvent) => {
    if (closing && event.target === event.currentTarget) onClose()
  }

  const glow = { '--glow-core': flavor.glow.core, '--glow-mid': flavor.glow.mid } as CSSProperties

  return (
    <dialog
      ref={dialog}
      className="explore"
      data-closing={closing}
      aria-labelledby="explore-name"
      style={glow}
      onCancel={(event) => {
        event.preventDefault()
        setClosing(true)
      }}
      onClose={() => {
        if (!dialog.current?.open) onClose()
      }}
      onAnimationEnd={onAnimationEnd}
    >
      <button type="button" className="round explore__close" aria-label="Close" onClick={() => setClosing(true)}>
        <X aria-hidden="true" />
      </button>

      <div className="explore__can">
        <SceneBoundary>
          <Suspense fallback={<span className="loader__track" role="status" aria-label="Loading can" />}>
            <ExploreCan model={flavor.model} />
          </Suspense>
        </SceneBoundary>
      </div>

      <div className="explore__info">
        <p className="dock__meta">
          <span>{flavor.id}</span>
          {flavor.specialEdition && <span className="tag">Special Edition</span>}
        </p>
        <h2 id="explore-name" className="explore__name">
          {flavor.name}
        </h2>
        <p className="explore__note">{flavor.tastingNote}</p>

        <h3 className="explore__label">Key Ingredients</h3>
        <ul className="explore__ingredients">
          {flavor.ingredients.map((ingredient) => (
            <li key={ingredient}>{ingredient}</li>
          ))}
        </ul>

        <ul className="explore__specs" aria-label="Specs">
          {SPECS.map((spec) => (
            <li key={spec}>{spec}</li>
          ))}
        </ul>

        {/* Stub: the bag itself arrives in a later phase. */}
        <button type="button" className="panel__cta explore__add" onClick={() => setRequested(true)}>
          Add to bag
        </button>
        <p className="explore__status" role="status">
          {requested && 'The bag opens soon.'}
        </p>
      </div>
    </dialog>
  )
}
