import { MotionConfig } from 'motion/react'
import { useState } from 'react'
import { BagView } from './components/BagView'
import { Experience } from './components/Experience'
import { Navbar } from './components/Navbar'

export default function App() {
  const [bagOpen, setBagOpen] = useState(false)
  const openBag = () => setBagOpen(true)

  return (
    <MotionConfig reducedMotion="user">
      <Navbar onOpenBag={openBag} />
      <main>
        <Experience bagOpen={bagOpen} onOpenBag={openBag} />
      </main>
      {bagOpen && <BagView onClose={() => setBagOpen(false)} />}
    </MotionConfig>
  )
}
