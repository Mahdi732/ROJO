import { useInView } from 'motion/react'
import { lazy, Suspense, useRef, type CSSProperties } from 'react'
import { HERO_FLAVORS } from '../config/flavors'
import { FlavorPanel } from './FlavorPanel'
import { FlavorSwitcher } from './FlavorSwitcher'
import { Loader } from './Loader'
import { Navbar } from './Navbar'
import { SceneBoundary } from './SceneBoundary'

const Stage = lazy(() => import('../scene/Stage'))

interface Props {
  active: number
  onSelect: (index: number) => void
  onExplore: () => void
}

export function Hero({ active, onSelect, onExplore }: Props) {
  const root = useRef<HTMLElement>(null)
  // Stop rendering once the next section owns most of the screen.
  const running = useInView(root, { amount: 0.45, initial: true })
  const flavor = HERO_FLAVORS[active]

  const glow = {
    '--glow-core': flavor.glow.core,
    '--glow-mid': flavor.glow.mid,
  } as CSSProperties

  return (
    <section ref={root} className="hero" style={glow}>
      <div className="hero__backdrop" aria-hidden="true" />

      <h1 className="wordmark">
        {/* The 3D glass measures this element to refract the same letters. */}
        <span data-wordmark>
          ROJO
          <i data-baseline />
        </span>
      </h1>

      <SceneBoundary>
        <Suspense fallback={<Loader />}>
          <Stage active={active} running={running} />
          <div className="veil" aria-hidden="true" />
        </Suspense>
      </SceneBoundary>

      <div className="overlay">
        <Navbar />
        <FlavorPanel flavor={flavor} onExplore={onExplore} />
        <FlavorSwitcher active={active} onSelect={onSelect} />
      </div>
    </section>
  )
}
