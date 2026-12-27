import { MotionConfig } from 'motion/react'
import { useState } from 'react'
import { BagView, type BagStart } from './components/BagView'
import { Experience } from './components/Experience'
import { Navbar } from './components/Navbar'

export default function App() {
  /** What the bag was opened with, or null while it is closed. */
  const [bag, setBag] = useState<BagStart | null>(null)
  const openBag = (view: BagStart = 'cart') => setBag(view)

  return (
    <MotionConfig reducedMotion="user">
      <Navbar onOpenBag={() => openBag()} />
      <main>
        <Experience bagOpen={bag !== null} onOpenBag={openBag} />
      </main>
      {bag && <BagView start={bag} onClose={() => setBag(null)} />}
    </MotionConfig>
  )
}
