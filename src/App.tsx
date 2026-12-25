import { MotionConfig } from 'motion/react'
import { Journey } from './components/Journey'
import { Navbar } from './components/Navbar'

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <Navbar />
      <main>
        <Journey />
      </main>
    </MotionConfig>
  )
}
