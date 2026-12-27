import gsap from 'gsap'
import type { Move } from './director'
import { enterPage, LEAVE, leavePage, restPage, SETTLE } from './pageMotion'
import { SCENES, type PageScene } from './registry'
import { getStageProgress, setStageProgress } from './stageProgress'

/** The press: how long the jaws take to meet, and to part again. */
const CLOSE = 0.72
const PART = 1.05

export interface Cast {
  stage: HTMLElement
  /** The dark room all pages stand in, with its lights. */
  room: HTMLElement
  glows: HTMLElement[]
  jaws: HTMLElement[]
  seam: HTMLElement
  /** By scene index; undefined for stage scenes. */
  pages: (HTMLElement | undefined)[]
}

/**
 * Owns the one timeline that is ever running. Three kinds of move:
 *  - stage to stage: the 3D scene morphs, nothing else;
 *  - page to page: the old page clears fully, then the next one builds;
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
    pages.forEach((page, slot) => page && restPage(page, slot === index))
  }

  /** `onAsleep` fires as soon as the 3D stage can no longer be seen. */
  play({ from, to }: Move, still: boolean, onAsleep: () => void, onSettled: () => void) {
    this.finish()
    const { stage, room, pages } = this.cast
    const origin = SCENES[from]
    const target = SCENES[to]
    const direction = to > from ? 1 : -1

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
      leavePage(timeline, pages[from]!, direction, false)
      this.moveGlows(target, 1.7, timeline)
      enterPage(timeline, pages[to]!, LEAVE, direction, false)
      timeline.call(onSettled, undefined, LEAVE + SETTLE)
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
      enterPage(timeline, pages[to]!, CLOSE + 0.08, direction, true)
      timeline.call(onSettled, undefined, CLOSE + SETTLE)
      return
    }

    if (origin.layer === 'page') {
      // The stage is out of sight, so it can take its new pose right away.
      setStageProgress(target.progress)
      leavePage(timeline, pages[from]!, direction, true)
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
