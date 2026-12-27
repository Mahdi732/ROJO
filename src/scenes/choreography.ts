import gsap from 'gsap'
import type { Move } from './director'
import { LEAVE, pageMotion } from './pageMotion'
import { findPage, SCENES, type PageScene } from './registry'
import { getStageProgress, setStageProgress } from './stageProgress'

/** The press: how long the jaws take to meet, and to part again. */
const CLOSE = 0.72
const PART = 1.05

const motionOf = (slot: number) => {
  const scene = SCENES[slot]
  return (scene.layer === 'page' && scene.motion) || pageMotion
}

export interface Cast {
  stage: HTMLElement
  /** The dark room all pages stand in, with its lights. */
  room: HTMLElement
  glows: HTMLElement[]
  jaws: HTMLElement[]
  seam: HTMLElement
  /** By scene index, at the first scene of each page. */
  pages: (HTMLElement | undefined)[]
}

/**
 * Owns the one timeline that is ever running. Four kinds of move:
 *  - stage to stage: the 3D scene morphs, nothing else;
 *  - page to page: the old page clears fully, then the next one builds;
 *  - act to act: the page stays, and changes by its own `turn`;
 *  - between the two worlds: a cold press closes, and opens on the other side.
 */
export class Choreography {
  private readonly cast: Cast
  private timeline: gsap.core.Timeline | null = null

  constructor(cast: Cast) {
    this.cast = cast
  }

  /** Stands a scene up at once. */
  rest(index: number) {
    this.finish()
    const { stage, room, jaws, seam, pages } = this.cast
    const scene = SCENES[index]
    if (scene.layer === 'stage') setStageProgress(scene.progress)
    else this.moveGlows(scene, 0)
    gsap.set(stage, { autoAlpha: scene.layer === 'stage' ? 1 : 0 })
    gsap.set(room, { autoAlpha: scene.layer === 'page' ? 1 : 0, y: 0 })
    gsap.set([jaws, seam], { autoAlpha: 0 })
    const shown = findPage(index)
    pages.forEach((page, slot) => {
      if (page) motionOf(slot).rest(page, slot === shown, slot === shown ? index - shown : 0)
    })
  }

  /** `onAsleep` fires as soon as the 3D stage can no longer be seen. */
  play({ from, to }: Move, still: boolean, onAsleep: () => void, onSettled: () => void) {
    this.finish()
    const { stage, room, pages } = this.cast
    const origin = SCENES[from]
    const target = SCENES[to]
    const direction = to > from ? 1 : -1
    const oldSlot = findPage(from)
    const newSlot = findPage(to)

    if (still) {
      this.rest(to)
      const arriving = target.layer === 'stage' ? stage : room
      this.timeline = gsap.timeline({ onComplete: onSettled }).fromTo(arriving, { opacity: 0 }, { opacity: 1, duration: 0.25 })
      if (target.layer === 'page') onAsleep()
      return
    }

    const timeline = gsap.timeline()
    this.timeline = timeline

    if (target.layer === 'stage' && origin.layer === 'stage') {
      const value = { progress: getStageProgress() }
      timeline.to(value, {
        progress: target.progress,
        duration: 1.5,
        ease: 'sine.inOut',
        onUpdate: () => setStageProgress(value.progress),
      })
      timeline.call(onSettled, undefined, 1.45)
      return
    }

    if (target.layer === 'page' && origin.layer === 'page') {
      const { turn } = motionOf(newSlot)
      if (oldSlot === newSlot && turn) {
        this.moveGlows(target, 2.2, timeline)
        timeline.call(onSettled, undefined, turn(timeline, pages[newSlot]!, to - newSlot))
        return
      }
      motionOf(oldSlot).leave(timeline, pages[oldSlot]!, direction, false, from - oldSlot)
      this.moveGlows(target, 1.7, timeline)
      const settled = motionOf(newSlot).enter(timeline, pages[newSlot]!, LEAVE, direction, false, to - newSlot)
      timeline.call(onSettled, undefined, LEAVE + settled)
      return
    }

    if (target.layer === 'page') {
      this.closePress(timeline)
      timeline
        .set(stage, { autoAlpha: 0 }, CLOSE)
        .set(room, { autoAlpha: 1, y: 0 }, CLOSE)
        .set(this.cast.jaws, { autoAlpha: 0 }, CLOSE)
        .call(onAsleep, undefined, CLOSE)
        .fromTo(this.cast.glows, { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, duration: 1.8, ease: 'power2.out' }, CLOSE)
      this.moveGlows(target, 0)
      const settled = motionOf(newSlot).enter(timeline, pages[newSlot]!, CLOSE + 0.08, direction, true, to - newSlot)
      timeline.call(onSettled, undefined, CLOSE + settled)
      return
    }

    if (origin.layer === 'page') {
      // The stage is out of sight, so it can take its new pose right away.
      setStageProgress(target.progress)
      motionOf(oldSlot).leave(timeline, pages[oldSlot]!, direction, true, from - oldSlot)
      timeline.to(this.cast.glows, { opacity: 0, scale: 0.5, duration: LEAVE, ease: 'power2.in' }, 0)
      this.partPress(timeline, LEAVE)
      timeline
        .set(stage, { autoAlpha: 1 }, LEAVE)
        .set(room, { autoAlpha: 0 }, LEAVE)
        .set(this.cast.glows, { opacity: 1, scale: 1 })
      timeline.call(onSettled, undefined, LEAVE + 0.1 + PART * 0.85)
    }
  }

  /** There is nothing further this way: the page gives a little and springs back. */
  nudge(index: number, direction: 1 | -1) {
    if (this.timeline?.isActive() || SCENES[index].layer !== 'page') return
    this.timeline = gsap
      .timeline()
      .to(this.cast.room, { y: -direction * 22, duration: 0.16, ease: 'power2.out' })
      .to(this.cast.room, { y: 0, duration: 0.7, ease: 'elastic.out(1, 0.45)' })
  }

  /** The lights are placed in pixels, so a new window size needs them placed again. */
  resize(index: number) {
    const scene = SCENES[index]
    if (scene.layer === 'page' && !this.timeline?.isActive()) this.moveGlows(scene, 0)
  }

  dispose() {
    this.timeline?.kill()
    this.timeline = null
  }

  private finish() {
    // Only the long tails of the easing are left by now, so this cannot be seen.
    this.timeline?.progress(1).kill()
    this.timeline = null
  }

  private closePress(timeline: gsap.core.Timeline) {
    const { jaws, seam } = this.cast
    timeline
      .set(jaws, { autoAlpha: 1 }, 0)
      .fromTo(jaws[0], { yPercent: -125 }, { yPercent: 0, duration: CLOSE, ease: 'power3.in' }, 0)
      .fromTo(jaws[1], { yPercent: 125 }, { yPercent: 0, duration: CLOSE, ease: 'power3.in' }, 0)
      // Contact: juice flashes along the seam, then is squeezed flat.
      .set(seam, { autoAlpha: 1, scaleY: 1 }, CLOSE - 0.04)
      .fromTo(seam, { scaleX: 0.04 }, { scaleX: 1, duration: 0.42, ease: 'expo.out' }, CLOSE - 0.04)
      .to(seam, { scaleY: 0, opacity: 0, duration: 0.5, ease: 'power2.in' }, CLOSE + 0.16)
      .set(seam, { autoAlpha: 0 })
  }

  private partPress(timeline: gsap.core.Timeline, at: number) {
    const { jaws, seam } = this.cast
    timeline
      .set(seam, { autoAlpha: 1, scaleY: 1 }, at - 0.16)
      .fromTo(seam, { scaleX: 0 }, { scaleX: 1, duration: 0.3, ease: 'power3.out' }, at - 0.16)
      .to(seam, { opacity: 0, scaleY: 5, duration: 0.4, ease: 'power2.out' }, at + 0.16)
      .set(jaws, { autoAlpha: 1, yPercent: 0 }, at)
      .to(jaws[0], { yPercent: -125, duration: PART, ease: 'power3.inOut' }, at + 0.1)
      .to(jaws[1], { yPercent: 125, duration: PART, ease: 'power3.inOut' }, at + 0.1)
      .set([jaws, seam], { autoAlpha: 0 })
  }

  /** The lights of the room travel with the story instead of cutting. */
  private moveGlows({ glow }: PageScene, duration: number, timeline?: gsap.core.Timeline) {
    this.cast.glows.forEach((element, index) => {
      const [x, y] = glow[index % glow.length]
      const place = { x: `${x}vw`, y: `${y}vh` }
      if (timeline) timeline.to(element, { ...place, duration, ease: 'power2.inOut' }, 0)
      else gsap.set(element, place)
    })
  }
}
