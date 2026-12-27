import gsap from 'gsap'
import { LEAVE, type PageMotion } from './pageMotion'
import { kick, setBare } from './threadSway'

/*
 * Story has two acts on one page. Act 0: three prints hang on the thread. Act 1:
 * they have dropped, the bare clips sway on, and the closing line and footer stand.
 */

/** How each print lets go. Travel in percent of its width. */
const FALLS = [
  { drift: -26, spin: -21, flip: 34, push: 34 },
  { drift: 12, spin: 15, flip: -28, push: -30 },
  { drift: 30, spin: 26, flip: 38, push: -42 },
]
const FALL = 1.25
const APART = 0.3
/** Share of its length a string keeps once nothing pulls it down. */
const RECOIL = [0.5, 0.24, 0.55]
const HIDDEN = 'inset(-20vh 100% -20vh 0%)'
const DRAWN = 'inset(-20vh 0% -20vh 0%)'
const GONE = 'inset(-20vh 0% -20vh 100%)'

const find = (root: Element, selector: string) => gsap.utils.toArray<HTMLElement>(selector, root)
const lines = (root: Element, part: string) => find(root, `${part} .line > span`)
const watermark = (act: number) => (act === 0 ? 0.045 : 0.095)
const slack = (released: number) => 1 - released * 0.075

function pose(page: HTMLElement, act: number) {
  const bare = act === 1
  gsap.set(page, { '--slack': slack(bare ? 3 : 0) })
  gsap.set(find(page, '.story__cord'), { clipPath: DRAWN })
  gsap.set(find(page, '.story__origin'), { opacity: watermark(act), scale: bare ? 1.03 : 1 })
  gsap.set(find(page, '.story__count > span'), { yPercent: bare ? -50 : 0 })
  gsap.set(find(page, '.clip, .clip__wire, .footer__line, .story__rule'), { scale: 1 })
  find(page, '.hanger').forEach((hanger, index) => {
    gsap.set(hanger, { '--pull': bare ? RECOIL[index] : 1 })
    setBare(index, bare)
  })
  gsap.set(find(page, '.print'), { x: 0, y: 0, xPercent: 0, rotation: 0, rotationY: 0, autoAlpha: bare ? 0 : 1 })
  gsap.set(find(page, '.line > span'), { yPercent: 0 })
  gsap.set(find(page, '.footer__rise, .story__hint'), { y: 0, autoAlpha: 1 })
  gsap.set(find(page, '.story__opening, .story__hint'), { autoAlpha: bare ? 0 : 1 })
  gsap.set(find(page, '.story__closing, .footer'), { autoAlpha: bare ? 1 : 0 })
}

/** Prints are brought up from below and clipped on, one after the other. */
function hang(timeline: gsap.core.Timeline, page: HTMLElement, at: number) {
  find(page, '.hanger').forEach((hanger, index) => {
    const start = at + index * 0.13
    const { spin, push } = FALLS[index]
    timeline
      .to(hanger, { '--pull': 1, duration: 1.1, ease: 'power3.out' }, start)
      .fromTo(
        find(hanger, '.print'),
        { y: () => window.innerHeight * 0.85, x: 0, xPercent: 0, rotationY: 0, rotation: spin * 0.6, autoAlpha: 0 },
        { y: 0, rotation: 0, autoAlpha: 1, duration: 1.15, ease: 'power3.out' },
        start,
      )
      .fromTo(find(hanger, '.clip--grip .clip__wire'), { scaleX: 0.5 }, { scaleX: 1, duration: 0.5, ease: 'back.out(3)' }, start + 0.62)
      // The weight arrives.
      .call(() => {
        setBare(index, false)
        kick(index, push * 0.35)
      }, undefined, start + 0.5)
  })
  timeline.to(page, { '--slack': 1, duration: 1.3, ease: 'back.out(2.4)' }, at + 0.3)
}

function drop(timeline: gsap.core.Timeline, page: HTMLElement, at: number) {
  find(page, '.hanger').forEach((hanger, index) => {
    const start = at + index * APART
    const { drift, spin, flip, push } = FALLS[index]
    const wire = find(hanger, '.clip--grip .clip__wire')
    const print = find(hanger, '.print')
    timeline
      // The clip is pinched and lets go.
      .to(wire, { scaleX: 0.45, duration: 0.13, ease: 'power2.out' }, start)
      .to(wire, { scaleX: 1, duration: 0.6, ease: 'elastic.out(1, 0.35)' }, start + 0.26)
      // Free fall: distance grows with the square of time.
      .to(print, { y: () => window.innerHeight * 1.05, duration: FALL, ease: 'power1.in' }, start + 0.13)
      .to(print, { xPercent: drift, rotation: spin, duration: FALL, ease: 'sine.in' }, start + 0.13)
      .to(print, { rotationY: flip, duration: FALL / 2, ease: 'sine.inOut', yoyo: true, repeat: 1 }, start + 0.13)
      .to(print, { autoAlpha: 0, duration: 0.35, ease: 'none' }, start + 0.13 + FALL - 0.4)
      // String and thread spring up, rid of the weight.
      .to(hanger, { '--pull': RECOIL[index], duration: 1.5, ease: 'elastic.out(1, 0.42)' }, start + 0.15)
      .to(page, { '--slack': slack(index + 1), duration: index === 2 ? 1.6 : APART, ease: index === 2 ? 'elastic.out(1.4, 0.32)' : 'power2.out' }, start + 0.15)
      .call(() => {
        setBare(index, true)
        kick(index, push)
      }, undefined, start + 0.15)
  })
}

function showOpening(timeline: gsap.core.Timeline, page: HTMLElement, at: number) {
  timeline
    .set(find(page, '.story__opening'), { autoAlpha: 1 }, at)
    .fromTo(lines(page, '.story__opening'), { yPercent: 112 }, { yPercent: 0, duration: 1, ease: 'power4.out', stagger: 0.09 }, at)
    .fromTo(find(page, '.story__rule'), { scaleX: 0 }, { scaleX: 1, duration: 0.9, ease: 'power3.inOut' }, at + 0.2)
    .fromTo(find(page, '.story__hint'), { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.7, ease: 'power2.out' }, at + 0.7)
}

function hideOpening(timeline: gsap.core.Timeline, page: HTMLElement, at: number) {
  timeline
    .to(find(page, '.story__hint'), { autoAlpha: 0, duration: 0.25 }, at)
    .to(lines(page, '.story__opening'), { yPercent: -112, duration: 0.42, ease: 'power3.in', stagger: 0.035 }, at)
    .to(find(page, '.story__rule'), { scaleX: 0, duration: 0.4, ease: 'power3.in' }, at)
    .set(find(page, '.story__opening'), { autoAlpha: 0 }, at + 0.65)
}

function showClosing(timeline: gsap.core.Timeline, page: HTMLElement, at: number) {
  timeline
    .set(find(page, '.story__closing, .footer'), { autoAlpha: 1 }, at)
    .fromTo(lines(page, '.story__closing'), { yPercent: 116 }, { yPercent: 0, duration: 1.15, ease: 'power4.out', stagger: 0.17 }, at)
    .fromTo(find(page, '.footer__line'), { scaleX: 0 }, { scaleX: 1, duration: 1.2, ease: 'power3.inOut' }, at + 0.35)
    .fromTo(
      find(page, '.footer__rise'),
      { autoAlpha: 0, y: 14 },
      { autoAlpha: 1, y: 0, duration: 0.75, ease: 'power3.out', stagger: 0.07 },
      at + 0.75,
    )
}

function hideClosing(timeline: gsap.core.Timeline, page: HTMLElement, at: number) {
  timeline
    .to(lines(page, '.story__closing'), { yPercent: 116, duration: 0.4, ease: 'power3.in', stagger: 0.04 }, at)
    .to(find(page, '.footer__rise'), { autoAlpha: 0, y: 10, duration: 0.26, ease: 'power2.in' }, at)
    .to(find(page, '.footer__line'), { scaleX: 0, duration: 0.42, ease: 'power3.in' }, at)
    .set(find(page, '.story__closing, .footer'), { autoAlpha: 0 }, at + 0.5)
}

export const storyMotion: PageMotion = {
  enter(timeline, page, at, _direction, _pressed, act) {
    pose(page, act)
    timeline
      .set(page, { autoAlpha: 1 }, at)
      // The thread is strung across the room.
      .fromTo(find(page, '.story__cord'), { clipPath: HIDDEN }, { clipPath: DRAWN, duration: 1.05, ease: 'power3.inOut' }, at)
      .fromTo(find(page, '.clip'), { scale: 0 }, { scale: 1, duration: 0.55, ease: 'back.out(2)', stagger: 0.06 }, at + 0.4)
      .fromTo(find(page, '.hanger'), { '--pull': 0 }, { '--pull': act === 1 ? (index: number) => RECOIL[index] : 0.05, duration: 0.6, ease: 'power3.out' }, at + 0.35)
      .fromTo(find(page, '.story__origin'), { opacity: 0 }, { opacity: watermark(act), duration: 1.6, ease: 'power1.out' }, at + 0.2)
      .fromTo(lines(page, '.story__label'), { yPercent: 112 }, { yPercent: 0, duration: 0.8, ease: 'power4.out' }, at + 0.25)
    if (act === 1) {
      showClosing(timeline, page, at + 0.45)
      return 1.6
    }
    showOpening(timeline, page, at + 0.3)
    hang(timeline, page, at + 0.4)
    return 1.6
  },

  leave(timeline, page, _direction, _pressed, act) {
    if (act === 1) hideClosing(timeline, page, 0)
    else {
      hideOpening(timeline, page, 0)
      timeline.to(
        find(page, '.print'),
        { y: () => window.innerHeight * 1.05, rotation: (index: number) => FALLS[index].spin, duration: LEAVE - 0.08, ease: 'power2.in', stagger: 0.03 },
        0,
      )
    }
    timeline
      .to(lines(page, '.story__label'), { yPercent: -112, duration: 0.32, ease: 'power3.in' }, 0)
      .to(find(page, '.story__origin'), { opacity: 0, duration: 0.4 }, 0)
      .to(find(page, '.clip'), { scale: 0, duration: 0.3, ease: 'power2.in' }, 0.12)
      .to(find(page, '.hanger'), { '--pull': 0, duration: 0.36, ease: 'power2.in' }, 0.06)
      .to(find(page, '.story__cord'), { clipPath: GONE, duration: LEAVE - 0.04, ease: 'power3.inOut' }, 0)
      .set(page, { autoAlpha: 0 }, LEAVE)
  },

  rest(page, shown, act) {
    pose(page, act)
    gsap.set(page, { autoAlpha: shown ? 1 : 0 })
  },

  turn(timeline, page, act) {
    timeline
      .to(find(page, '.story__count > span'), { yPercent: act === 1 ? -50 : 0, duration: 0.8, ease: 'power3.inOut' }, 0.1)
      .to(find(page, '.story__origin'), { opacity: watermark(act), scale: act === 1 ? 1.03 : 1, duration: 2.2, ease: 'sine.inOut' }, act === 1 ? 0.5 : 0)
    if (act === 1) {
      hideOpening(timeline, page, 0)
      drop(timeline, page, 0)
      showClosing(timeline, page, 1.25)
      return 2.6
    }
    hideClosing(timeline, page, 0)
    hang(timeline, page, 0.28)
    showOpening(timeline, page, 0.5)
    return 1.7
  },
}
