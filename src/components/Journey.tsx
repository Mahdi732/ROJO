import { useInView, useMotionValueEvent, useReducedMotion, useScroll, useSpring } from 'motion/react'
import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties } from 'react'
import { ARC_ORDER, FLAVORS, HERO_FLAVORS } from '../config/flavors'
import { nearestStep, wrap } from '../scene/orbit'
import { rig, WORD_FADE, WORD_LIFT } from '../scene/rig'
import { ExploreView } from './ExploreView'
import { FlavorPanel } from './FlavorPanel'
import { FlavorsOverlay } from './FlavorsOverlay'
import { FlavorSwitcher } from './FlavorSwitcher'
import { Loader } from './Loader'
import { Numeral } from './Numeral'
import { SceneBoundary } from './SceneBoundary'

const Stage = lazy(() => import('../scene/Stage'))

const scrollToFlavors = () => document.getElementById('flavors')?.scrollIntoView()

/**
 * Hero and Flavors as one pinned stage. Scrolling through the tall container
 * drives a single 0 to 1 progress value that both the 3D scene (via `rig`)
 * and the interface (via the `--p` custom property) read.
 */
export function Journey({ bagOpen, onOpenBag }: { bagOpen: boolean; onOpenBag: () => void }) {
  const root = useRef<HTMLElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const [heroIndex, setHeroIndex] = useState(0)
  // Carousel position. Unbounded, so it can keep turning the same way forever.
  const [step, setStep] = useState(0)
  const [atFlavors, setAtFlavors] = useState(false)
  const [exploring, setExploring] = useState(false)
  // The margin keeps the stage asleep when its last pixel row only touches the screen.
  const inView = useInView(root, { initial: true, margin: '-2px 0px' })

  const still = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: root, offset: ['start start', 'end end'] })
  const eased = useSpring(scrollYProgress, { stiffness: 170, damping: 30, mass: 0.6 })

  const apply = (value: number) => {
    const progress = Math.min(1, Math.max(0, value))
    rig.progress = progress
    viewport.current?.style.setProperty('--p', progress.toFixed(4))
    setAtFlavors(progress > 0.5)
  }
  useMotionValueEvent(eased, 'change', (value) => {
    if (!still) apply(value)
  })
  useMotionValueEvent(scrollYProgress, 'change', (value) => {
    if (still) apply(value)
  })

  // The anchor mounts after the browser has already looked for the #hash.
  useEffect(() => {
    if (window.location.hash === '#flavors') scrollToFlavors()
  }, [])

  const selectHero = (index: number) => {
    setHeroIndex(index)
    // Scrolling on should land on the flavor that was just picked.
    setStep((current) => nearestStep(current, ARC_ORDER.indexOf(index)))
  }

  const selectStep = (next: number) => {
    setStep(next)
    // And scrolling back should return to it, when the hero has that can.
    const index = ARC_ORDER[wrap(next)]
    if (index < HERO_FLAVORS.length) setHeroIndex(index)
  }

  const flavorIndex = ARC_ORDER[wrap(step)]
  const heroFlavor = HERO_FLAVORS[heroIndex]
  const flavor = FLAVORS[flavorIndex]

  const style = {
    '--p': 0,
    '--word-lift': WORD_LIFT,
    '--word-fade': WORD_FADE,
  } as CSSProperties
  const heroGlow = { '--glow-core': heroFlavor.glow.core, '--glow-mid': heroFlavor.glow.mid } as CSSProperties
  const flavorGlow = { '--glow-core': flavor.glow.core, '--glow-mid': flavor.glow.mid } as CSSProperties

  return (
    <section ref={root} className="journey" aria-label="ROJO flavors">
      <div id="top" className="journey__stop" />
      <div id="flavors" className="journey__stop journey__stop--end" />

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

        <SceneBoundary>
          <Suspense fallback={<Loader />}>
            <Stage
              heroIndex={heroIndex}
              flavorIndex={flavorIndex}
              step={step}
              onStep={selectStep}
              running={inView && !exploring && !bagOpen}
            />
            <div className="veil" aria-hidden="true" />
          </Suspense>
        </SceneBoundary>

        <div className="overlay overlay--hero" inert={atFlavors}>
          <FlavorPanel flavor={heroFlavor} onExplore={scrollToFlavors} />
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
