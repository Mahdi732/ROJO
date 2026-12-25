import { MotionConfig } from 'motion/react'
import { lazy, Suspense, useState, type CSSProperties } from 'react'
import { FLAVORS } from '../config/flavors'
import { FlavorPanel } from './FlavorPanel'
import { FlavorSwitcher } from './FlavorSwitcher'
import { Loader } from './Loader'
import { Navbar } from './Navbar'
import { SceneBoundary } from './SceneBoundary'

const Stage = lazy(() => import('../scene/Stage'))

export function Hero() {
  const [active, setActive] = useState(0)
  const flavor = FLAVORS[active]

  const glow = {
    '--glow-core': flavor.glow.core,
    '--glow-mid': flavor.glow.mid,
  } as CSSProperties

  return (
    <MotionConfig reducedMotion="user">
      <main className="hero" style={glow}>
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
            <Stage active={active} />
            <div className="veil" aria-hidden="true" />
          </Suspense>
        </SceneBoundary>

        <div className="overlay">
          <Navbar />
          <FlavorPanel
            flavor={flavor}
            onExplore={() => setActive((index) => (index + 1) % FLAVORS.length)}
          />
          <FlavorSwitcher active={active} onSelect={setActive} />
        </div>
      </main>
    </MotionConfig>
  )
}
