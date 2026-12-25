import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'

/**
 * React Three Fiber zeroes its clock whenever a paused canvas resumes, which
 * would make floating cans hop. Mount this first to keep time continuous.
 */
export function SteadyClock() {
  const time = useRef(0)
  useFrame(({ clock }, delta) => {
    time.current += Math.min(delta, 0.05)
    clock.elapsedTime = time.current
  })
  return null
}
