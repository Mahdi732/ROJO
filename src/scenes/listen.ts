import gsap from 'gsap'
import { Observer } from 'gsap/Observer'
import { isPreloading } from '../preloader'
import { goToScene, isMoving, stepScene } from './director'
import { SCENES } from './registry'
import { WheelGate } from './wheelGate'

gsap.registerPlugin(Observer)

const SWIPE = 42
const KEYS: Record<string, 1 | -1> = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }

/** Explore and the bag are modal dialogs; under them, or the preloader, the page stays put. */
const isCovered = () => isPreloading() || document.querySelector('dialog[open]') !== null

/** Wheel, trackpad, swipe, keys and address bar all end up as scene changes. */
export function listen(target: HTMLElement, onEnd: (direction: 1 | -1) => void) {
  const gate = new WheelGate()
  let swiped = false

  const step = (direction: 1 | -1) => {
    if (!isMoving() && !stepScene(direction)) onEnd(direction)
  }

  const observer = Observer.create({
    target,
    type: 'wheel,touch',
    debounce: false,
    onWheel: ({ deltaX, deltaY, event }) => {
      if ((event as WheelEvent).ctrlKey || Math.abs(deltaX) > Math.abs(deltaY)) return
      const direction = gate.feed(deltaY, event.timeStamp, isMoving() || isCovered())
      if (direction) step(direction)
    },
    onPress: () => {
      swiped = false
    },
    onDrag: ({ x, y, startX, startY }) => {
      if (swiped || x === undefined || y === undefined || startX === undefined || startY === undefined) return
      const rise = startY - y
      // Sideways drags belong to the cans.
      if (Math.abs(rise) < SWIPE || Math.abs(rise) < Math.abs(startX - x) * 1.3) return
      swiped = true
      if (!isCovered()) step(rise > 0 ? 1 : -1)
    },
  })

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || isCovered()) return
    const onControl = event.target instanceof Element && event.target.closest('button, a, input') !== null
    if (event.key in KEYS) step(KEYS[event.key])
    else if (event.key === ' ' && !onControl) step(event.shiftKey ? -1 : 1)
    else if (event.key === 'Home') goToScene(SCENES[0].id)
    else if (event.key === 'End') goToScene(SCENES[SCENES.length - 1].id)
    else return
    event.preventDefault()
  }
  const onHash = () => goToScene(window.location.hash.slice(1) || SCENES[0].id)

  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('hashchange', onHash)
  return () => {
    observer.kill()
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('hashchange', onHash)
  }
}
