import { MotionConfig } from 'motion/react'
import { useEffect, useState } from 'react'
import { Flavors } from './components/Flavors'
import { Hero } from './components/Hero'
import { ARC_ORDER, HERO_FLAVORS } from './config/flavors'
import { nearestStep } from './scene/orbit'

const scrollToFlavors = () => document.getElementById('flavors')?.scrollIntoView()

export default function App() {
  const [heroIndex, setHeroIndex] = useState(0)
  // Carousel position. Unbounded, so it can keep turning the same way forever.
  const [step, setStep] = useState(0)

  // The sections mount after the browser has already looked for the #hash.
  useEffect(() => {
    if (window.location.hash === '#flavors') scrollToFlavors()
  }, [])

  const selectHero = (index: number) => {
    setHeroIndex(index)
    // Scrolling on should land on the flavor that was just picked.
    setStep((current) => nearestStep(current, ARC_ORDER.indexOf(index)))
  }

  return (
    <MotionConfig reducedMotion="user">
      <main>
        <Hero active={heroIndex} onSelect={selectHero} onExplore={scrollToFlavors} />
        <Flavors step={step} onStep={setStep} seam={HERO_FLAVORS[heroIndex]} />
      </main>
    </MotionConfig>
  )
}
