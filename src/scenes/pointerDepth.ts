import gsap from 'gsap'

/** Travel in pixels at the screen edge: photos float in front of the type. */
const PLATES = [14, 22, 32]
const WORD = -9

/** Layers of the page on show lean gently away from the mouse. */
export function followPointer(frame: HTMLElement, getPage: () => HTMLElement | undefined) {
  const movers = new Map<HTMLElement, ((x: number, y: number) => void)[]>()

  const build = (page: HTMLElement) => {
    const follow = (depth: number) => (element: HTMLElement) => {
      const x = gsap.quickTo(element, 'x', { duration: 1.1, ease: 'power3.out' })
      const y = gsap.quickTo(element, 'y', { duration: 1.1, ease: 'power3.out' })
      return (px: number, py: number) => {
        x(-px * depth)
        y(-py * depth)
      }
    }
    const list = [
      ...gsap.utils.toArray<HTMLElement>('.plate', page).map((plate, index) => follow(PLATES[index % PLATES.length])(plate)),
      // Type only slides sideways, so it never dips under the navbar.
      ...gsap.utils.toArray<HTMLElement>('.word', page).map((word) => {
        const x = gsap.quickTo(word, 'x', { duration: 1.4, ease: 'power3.out' })
        return (px: number) => void x(-px * WORD)
      }),
    ]
    movers.set(page, list)
    return list
  }

  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return
    const page = getPage()
    if (!page) return
    const px = (event.clientX / window.innerWidth) * 2 - 1
    const py = (event.clientY / window.innerHeight) * 2 - 1
    for (const mover of movers.get(page) ?? build(page)) mover(px, py)
  }
  frame.addEventListener('pointermove', onMove)
  return () => frame.removeEventListener('pointermove', onMove)
}
