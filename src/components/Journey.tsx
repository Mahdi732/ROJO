import { lazy, Suspense, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { ARC_ORDER, FLAVORS, HERO_FLAVORS } from '../config/flavors'
import { nearestStep, wrap } from '../scene/orbit'
import { WORD_FADE, WORD_LIFT } from '../scene/rig'
import { finishLoading } from '../preloader'
import { goToScene } from '../scenes/director'
import { onStageProgress } from '../scenes/stageProgress'
import { ExploreView } from './ExploreView'
import { FlavorPanel } from './FlavorPanel'
import { FlavorsOverlay } from './FlavorsOverlay'
import { FlavorSwitcher } from './FlavorSwitcher'
import { Numeral } from './Numeral'
import { SceneBoundary } from './SceneBoundary'
import { SceneFallback } from './SceneFallback'

const Stage = lazy(() => import('../scene/Stage'))

const goToFlavors = () => goToScene('flavors')

interface Props {
  /** False while the stage is out of sight, which stops all 3D work. */
  awake: boolean
  bagOpen: boolean
  onOpenBag: () => void
}

/**
 * Hero and Flavors as one stage. A single 0 to 1 progress value morphs both the
 * 3D scene (via `rig`) and the interface (via the `--p` custom property).
 */
export function Journey({ awake, bagOpen, onOpenBag }: Props) {
  const viewport = useRef<HTMLDivElement>(null)
  const [heroIndex, setHeroIndex] = useState(0)
  // Carousel position. Unbounded, so it can keep turning the same way forever.
  const [step, setStep] = useState(0)
  const [atFlavors, setAtFlavors] = useState(false)
  const [exploring, setExploring] = useState(false)

  useLayoutEffect(
    () =>
      onStageProgress((progress) => {
        viewport.current?.style.setProperty('--p', progress.toFixed(4))
        setAtFlavors(progress > 0.5)
      }),
    [],
  )

  const selectHero = (index: number) => {
    setHeroIndex(index)
    // Moving on should land on the flavor that was just picked.
    setStep((current) => nearestStep(current, ARC_ORDER.indexOf(index)))
  }

  const selectStep = (next: number) => {
    setStep(next)
    // And going back should return to it, when the hero has that can.
    const index = ARC_ORDER[wrap(next)]
    if (index < HERO_FLAVORS.length) setHeroIndex(index)
  }

  const flavorIndex = ARC_ORDER[wrap(step)]
  const heroFlavor = HERO_FLAVORS[heroIndex]
  const flavor = FLAVORS[flavorIndex]

  const style = {
    '--word-lift': WORD_LIFT,
    '--word-fade': WORD_FADE,
  } as CSSProperties
  const heroGlow = { '--glow-core': heroFlavor.glow.core, '--glow-mid': heroFlavor.glow.mid } as CSSProperties
  const flavorGlow = { '--glow-core': flavor.glow.core, '--glow-mid': flavor.glow.mid } as CSSProperties

  return (
    <section className="journey" aria-label="ROJO flavors">
      <div ref={viewport} className="viewport" style={style}>
        <div className="backdrop backdrop--hero" style={heroGlow} aria-hidden="true" />
        <div className="backdrop backdrop--flavors" style={flavorGlow} aria-hidden="true" />
        <div className="grain" aria-hidden="true" />

        <h1 className="wordmark">
          {/* The 3D glass measures this element to refract the same letters. */}
          <span data-wordmark>
            ROJO
            <i data-baseline />
          </span>
        </h1>
        <Numeral id={flavor.id} />

        <SceneBoundary fallback={<SceneFallback />} onFail={finishLoading}>
          <Suspense fallback={null}>
            <Stage
              heroIndex={heroIndex}
              flavorIndex={flavorIndex}
              step={step}
              onStep={selectStep}
              running={awake && !exploring && !bagOpen}
            />
          </Suspense>
        </SceneBoundary>

        <div className="overlay overlay--hero" inert={atFlavors}>
          <FlavorPanel flavor={heroFlavor} onExplore={goToFlavors} />
          <FlavorSwitcher active={heroIndex} onSelect={selectHero} />
        </div>
        <FlavorsOverlay
          flavor={flavor}
          step={step}
          onStep={selectStep}
          onExplore={() => setExploring(true)}
          inert={!atFlavors}
        />
      </div>

      {exploring && (
        <ExploreView
          flavor={flavor}
          onClose={() => setExploring(false)}
          onOpenBag={() => {
            setExploring(false)
            onOpenBag()
          }}
        />
      )}
    </section>
  )
}
