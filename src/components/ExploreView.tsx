import { ArrowLeft, Minus, Plus, X } from 'lucide-react'
import { lazy, Suspense, useLayoutEffect, useRef, useState, type AnimationEvent } from 'react'
import { FLAVORS, SPECS, type Flavor } from '../config/flavors'
import { addCans } from '../store/cart'
import { BagCount } from './BagCount'
import { SceneBoundary } from './SceneBoundary'
import { SceneFallback } from './SceneFallback'

const ExploreCan = lazy(() => import('../scene/ExploreCan'))

const TOTAL = String(FLAVORS.length).padStart(2, '0')
const MAX_QUANTITY = 12

interface Props {
  flavor: Flavor
  onClose: () => void
  onOpenBag: () => void
}

/** A native modal dialog, so focus trapping, ESC and focus return come built in. */
export function ExploreView({ flavor, onClose, onOpenBag }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const leaders = useRef<SVGSVGElement>(null)
  const [closing, setClosing] = useState(false)
  const [added, setAdded] = useState(false)
  const [quantity, setQuantity] = useState(1)

  // Layout effect: it must close while still in the page to hand focus back.
  useLayoutEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  const onAnimationEnd = (event: AnimationEvent) => {
    if (closing && event.target === event.currentTarget) onClose()
  }

  return (
    <dialog
      ref={dialog}
      className="explore"
      data-closing={closing}
      aria-labelledby="explore-name"
      onCancel={(event) => {
        event.preventDefault()
        setClosing(true)
      }}
      onClose={() => {
        if (!dialog.current?.open) onClose()
      }}
      onAnimationEnd={onAnimationEnd}
    >
      <button type="button" className="explore__back" onClick={() => setClosing(true)}>
        <ArrowLeft size={20} strokeWidth={1.75} aria-hidden="true" />
        Back
      </button>
      <button type="button" className="round explore__close" aria-label="Close" onClick={() => setClosing(true)}>
        <X size={20} strokeWidth={1.75} aria-hidden="true" />
      </button>

      <div className="explore__can">
        <SceneBoundary fallback={<SceneFallback />}>
          <Suspense fallback={<span className="loader__track" role="status" aria-label="Loading can" />}>
            <ExploreCan flavor={flavor} closing={closing} leaders={leaders} />
          </Suspense>
        </SceneBoundary>
        {/* Drawn by the 3D scene, which knows where each ingredient is. */}
        <svg ref={leaders} className="explore__leaders" aria-hidden="true">
          {flavor.callouts.map(({ title }) => (
            <g key={title}>
              <polyline />
              <g>
                <circle r="9" />
                <circle r="4" />
              </g>
            </g>
          ))}
        </svg>
      </div>

      <div className="explore__heading">
        <p className="explore__meta">
          {flavor.id} / {TOTAL} · {flavor.specialEdition ? 'Special Edition' : 'Cold-Pressed'}
        </p>
        <h2 id="explore-name" className="explore__name">
          {flavor.name}
        </h2>
      </div>

      <ol className="explore__callouts" aria-label="What is inside">
        {flavor.callouts.map(({ eyebrow, title, note }, index) => (
          <li key={title} className="callout">
            <p className="callout__eyebrow">
              0{index + 1} · {eyebrow}
            </p>
            <h3 className="callout__title">{title}</h3>
            <p className="callout__note">{note}</p>
          </li>
        ))}
      </ol>

      <div className="explore__traits">
        <ul aria-label="Specs">
          {[...SPECS, flavor.trait].map((spec) => (
            <li key={spec}>{spec}</li>
          ))}
        </ul>
        <p>Drag to inspect 360°</p>
      </div>

      <div className="explore__actions">
        <button
          type="button"
          className="dock__cta explore__add"
          onClick={() => {
            addCans(flavor.id, quantity)
            setAdded(true)
          }}
        >
          Add to bag
        </button>
        <div className="quantity" role="group" aria-label="Quantity">
          <button
            type="button"
            aria-label="Remove one"
            disabled={quantity === 1}
            onClick={() => setQuantity(quantity - 1)}
          >
            <Minus size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <output>{quantity}</output>
          <button
            type="button"
            aria-label="Add one"
            disabled={quantity === MAX_QUANTITY}
            onClick={() => setQuantity(quantity + 1)}
          >
            <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        <p className="explore__status" role="status">
          {added && (
            <button type="button" onClick={onOpenBag}>
              Bag <BagCount />
            </button>
          )}
        </p>
      </div>
    </dialog>
  )
}
