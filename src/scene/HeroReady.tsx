import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { finishLoading } from '../preloader'

/** Frames to draw under the preloader first, so the slow opening ones are never seen. */
const REHEARSAL = 3

/** Sits beside the hero cans, so it mounts only once all of them have loaded. */
export function HeroReady() {
  const frames = useRef(0)
  useFrame(() => {
    if (++frames.current === REHEARSAL) finishLoading()
  })
  return null
}
