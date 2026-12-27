import gsap from 'gsap'

/*
 * Motion for HTML pages. It animates whichever of these a page contains:
 *   .word > .letter     giant type, letter by letter from behind its own edge
 *   .plate > .plate__sheet > img, with data-reveal on the plate
 *   .line > span        small copy, line by line
 */

type Direction = 1 | -1

/** How a page moves. `act` is the step on show, for pages that span several scenes. */
export interface PageMotion {
  /** Returns the seconds, counted from `at`, until the page is ready to move on. */
  enter: (timeline: gsap.core.Timeline, page: HTMLElement, at: number, direction: Direction, pressed: boolean, act: number) => number
  /** Has to be out of sight by `LEAVE`. */
  leave: (timeline: gsap.core.Timeline, page: HTMLElement, direction: Direction, pressed: boolean, act: number) => void
  /** Finished, or away, without motion. */
  rest: (page: HTMLElement, shown: boolean, act: number) => void
  /** From one act to another without leaving the page. Returns its length in seconds. */
  turn?: (timeline: gsap.core.Timeline, page: HTMLElement, act: number) => number
}

const SHOWN = 'inset(0% 0% 0% 0%)'
const FROM_BELOW = 'inset(100% 0% 0% 0%)'
const FROM_ABOVE = 'inset(0% 0% 100% 0%)'
/** Percent of its height a letter travels to clear the mask. */
const CLEAR = 114

/** How long a page takes to leave; nothing of the next one shows before that. */
export const LEAVE = 0.52
/** From the start of an entrance until the page is complete enough to move on. */
const SETTLE = 1.15

const find = (page: Element, selector: string) => gsap.utils.toArray<HTMLElement>(selector, page)

/** Words squeezed out of the press part from the middle; otherwise they roll with the scroll. */
const wordSide = (index: number, direction: Direction, pressed: boolean) =>
  pressed ? (index % 2 === 0 ? 1 : -1) : direction

function enterPage(timeline: gsap.core.Timeline, page: HTMLElement, at: number, direction: Direction, pressed: boolean) {
  timeline.set(page, { autoAlpha: 1 }, at)

  find(page, '.word').forEach((word, index) => {
    timeline.fromTo(
      find(word, '.letter'),
      { yPercent: CLEAR * wordSide(index, direction, pressed) },
      {
        yPercent: 0,
        duration: 0.95,
        ease: 'power4.out',
        stagger: { each: 0.03, from: index % 2 === 0 ? 'start' : 'end' },
      },
      at + index * 0.06,
    )
  })

  find(page, '.plate').forEach((plate, index) => {
    const start = at + 0.06 + index * 0.1
    const { reveal } = plate.dataset
    const sheet = find(plate, '.plate__sheet')
    const image = find(plate, 'img')
    const from = reveal === 'pour' || (reveal !== 'fizz' && direction < 0) ? FROM_ABOVE : FROM_BELOW

    timeline
      .fromTo(plate, { yPercent: direction * (10 + index * 8) }, { yPercent: 0, duration: 1.5, ease: 'power3.out' }, start)
      .fromTo(
        sheet,
        { clipPath: from },
        { clipPath: SHOWN, duration: reveal === 'pour' ? 1.25 : 0.95, ease: reveal === 'pour' ? 'power2.inOut' : 'power4.inOut' },
        start,
      )

    // The photo settles inside its frame, always larger than the frame until it rests.
    if (reveal === 'twist') {
      timeline.fromTo(image, { scale: 1.4, rotation: -16 }, { scale: 1, rotation: 0, duration: 1.7, ease: 'power3.out' }, start)
    } else if (reveal === 'fizz') {
      timeline.fromTo(image, { scale: 1.34, yPercent: 15 }, { scale: 1, yPercent: 0, duration: 2.4, ease: 'power2.out' }, start)
    } else {
      timeline.fromTo(image, { scale: 1.26 }, { scale: 1, duration: 1.7, ease: 'power3.out' }, start)
    }
  })

  timeline.fromTo(
    find(page, '.line > span'),
    { yPercent: 112 * direction },
    { yPercent: 0, duration: 0.8, ease: 'power4.out', stagger: 0.08 },
    at + 0.3,
  )
  return SETTLE
}

function leavePage(timeline: gsap.core.Timeline, page: HTMLElement, direction: Direction, pressed: boolean) {
  find(page, '.word').forEach((word, index) => {
    timeline.to(
      find(word, '.letter'),
      {
        yPercent: pressed ? CLEAR * wordSide(index, direction, true) : -CLEAR * direction,
        duration: 0.38,
        ease: 'power3.in',
        stagger: { each: 0.016, from: index % 2 === 0 ? 'start' : 'end' },
      },
      0,
    )
  })
  find(page, '.plate').forEach((plate, index) => {
    const start = index * 0.03
    timeline
      .to(plate, { yPercent: -direction * (8 + index * 6), duration: 0.45, ease: 'power2.in' }, start)
      .to(
        find(plate, '.plate__sheet'),
        { clipPath: direction > 0 ? FROM_ABOVE : FROM_BELOW, duration: 0.44, ease: 'power3.inOut' },
        start,
      )
  })
  timeline
    .to(find(page, '.line > span'), { yPercent: -112 * direction, duration: 0.32, ease: 'power3.in', stagger: 0.03 }, 0)
    .set(page, { autoAlpha: 0 }, LEAVE)
}

function restPage(page: HTMLElement, shown: boolean) {
  gsap.set(find(page, '.letter, .plate, .line > span'), { yPercent: 0 })
  gsap.set(find(page, '.plate__sheet'), { clipPath: SHOWN })
  gsap.set(find(page, '.plate img'), { scale: 1, rotation: 0, yPercent: 0 })
  gsap.set(page, { autoAlpha: shown ? 1 : 0 })
}

/** The motion of any page that does not bring its own. */
export const pageMotion: PageMotion = { enter: enterPage, leave: leavePage, rest: restPage }
