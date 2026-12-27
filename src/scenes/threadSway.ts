import gsap from 'gsap'

/** Everything hanging on the thread is a damped pendulum, in degrees and seconds. */
interface Bob {
  string: HTMLElement
  print: HTMLElement
  angle: number
  speed: number
  /** Without its print a string is light: it swings faster and settles sooner. */
  bare: boolean
  /** Angle of the print, and how firmly it follows the string: 0 to 1. */
  tilt: number
  hold: number
}

const LOADED = { pull: 5.2, drag: 0.7, wind: 1.15 }
const BARE = { pull: 17, drag: 1.5, wind: 1.9 }
const LIMIT = 9

let bobs: Bob[] = []

export function setBare(index: number, bare: boolean) {
  if (bobs[index]) bobs[index].bare = bare
}

/** A sudden push, in degrees per second. */
export function kick(index: number, speed: number) {
  if (bobs[index]) bobs[index].speed += speed
}

/** Keeps the hangers of a page moving in a slow draft; a passing mouse stirs the air. */
export function sway(page: HTMLElement) {
  const own = gsap.utils
    .toArray<HTMLElement>('.hanger', page)
    .map((hanger, index): Bob => ({
      string: hanger.querySelector<HTMLElement>('.hanger__swing')!,
      print: hanger.querySelector<HTMLElement>('.hanger__load')!,
      angle: 0,
      speed: 0,
      bare: bobs[index]?.bare ?? false,
      tilt: 0,
      hold: 1,
    }))
  bobs = own

  const tick = (time: number, elapsed: number) => {
    // Cart and Orders cover the page; there is nothing to see then.
    if (document.querySelector('dialog[open]')) return
    const delta = Math.min(elapsed / 1000, 0.04)
    own.forEach((bob, index) => {
      const { pull, drag, wind } = bob.bare ? BARE : LOADED
      const draft = wind * (Math.sin(time * 0.62 + index * 1.9) * 0.7 + Math.sin(time * 1.31 + index * 3.7) * 0.3)
      bob.speed += (pull * (draft - bob.angle) - drag * bob.speed) * delta
      bob.angle = gsap.utils.clamp(-LIMIT, LIMIT, bob.angle + bob.speed * delta)
      bob.string.style.rotate = `${bob.angle.toFixed(3)}deg`
      // A print that has let go keeps its angle; a new one eases into the swing.
      bob.hold = bob.bare ? 0 : Math.min(1, bob.hold + delta * 1.8)
      bob.tilt += (bob.angle - bob.tilt) * bob.hold ** 2
      bob.print.style.rotate = `${bob.tilt.toFixed(3)}deg`
    })
  }

  const stir = ({ pointerType, movementX, clientX }: PointerEvent) => {
    if (pointerType !== 'mouse') return
    own.forEach((bob, index) => {
      const { left } = bob.string.getBoundingClientRect()
      const near = Math.max(0, 1 - Math.abs(clientX - left) / (window.innerWidth * 0.16))
      kick(index, gsap.utils.clamp(-3, 3, -movementX * 0.06) * near)
    })
  }

  gsap.ticker.add(tick)
  page.addEventListener('pointermove', stir)
  return () => {
    gsap.ticker.remove(tick)
    page.removeEventListener('pointermove', stir)
  }
}
