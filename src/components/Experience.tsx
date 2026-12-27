import { useLayoutEffect, useEffect, useRef, useState } from 'react'
import { finishLoading } from '../preloader'
import { Choreography } from '../scenes/choreography'
import { getSceneIndex, goToScene, setPerformer, useSceneIndex } from '../scenes/director'
import { listen } from '../scenes/listen'
import { followPointer } from '../scenes/pointerDepth'
import { findPage, SCENES } from '../scenes/registry'
import type { BagStart } from './BagView'
import { Journey } from './Journey'
import { StepRail } from './StepRail'

const prefersStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
/** Longest a move waits for photos that are not here yet. */
const PATIENCE = 700

/**
 * The whole landing page: one fixed frame. Scenes swap inside it, the document
 * itself never scrolls. What the scenes are is up to `scenes/registry.ts`.
 */
export function Experience({ bagOpen, onOpenBag }: { bagOpen: boolean; onOpenBag: (view?: BagStart) => void }) {
  const index = useSceneIndex()
  const current = findPage(index)
  const onStage = SCENES[index].layer === 'stage'
  /** The 3D stage renders while it can be seen, including during a move. */
  const [awake, setAwake] = useState(onStage)
  const [primed, setPrimed] = useState(!onStage)

  const frame = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const room = useRef<HTMLDivElement>(null)

  // Opened on a page without 3D: there are no cans to wait for.
  useEffect(() => {
    if (SCENES[getSceneIndex()].layer === 'page') void document.fonts.ready.then(finishLoading)
  }, [])

  // Photos wait until the hero has had the network to itself.
  useEffect(() => {
    if (primed) return
    const timer = setTimeout(() => setPrimed(true), index > 0 ? 0 : 3500)
    return () => clearTimeout(timer)
  }, [primed, index])

  useLayoutEffect(() => {
    if (!frame.current || !stage.current || !room.current) return
    const all = (selector: string) => [...frame.current!.querySelectorAll<HTMLElement>(selector)]
    const pages: (HTMLElement | undefined)[] = SCENES.map(() => undefined)
    for (const page of all('.page')) pages[Number(page.dataset.scene)] = page

    const show = new Choreography({
      stage: stage.current,
      room: room.current,
      glows: all('.room__glow'),
      jaws: all('.press__jaw'),
      seam: all('.press__seam')[0],
      pages,
    })
    show.rest(getSceneIndex())

    let latest = 0
    setPerformer((move, settle) => {
      const ticket = ++latest
      const toStage = SCENES[move.to].layer === 'stage'
      if (toStage) setAwake(true)
      else setPrimed(true)
      if (move.instant) {
        show.rest(move.to)
        setAwake(toStage)
        return
      }
      const play = () => {
        if (ticket === latest) show.play(move, prefersStill(), () => setAwake(false), settle)
      }
      const page = pages[findPage(move.to)]
      if (page) void loaded(page).then(play)
      else play()
    })

    const unlisten = listen(frame.current, (direction) => {
      if (!prefersStill()) show.nudge(getSceneIndex(), direction)
    })
    const unfollow = prefersStill() ? null : followPointer(frame.current, () => pages[findPage(getSceneIndex())])

    const onResize = () => show.resize(getSceneIndex())
    window.addEventListener('resize', onResize)

    return () => {
      window.removeEventListener('resize', onResize)
      latest = -1
      setPerformer(null)
      unlisten()
      unfollow?.()
      show.dispose()
    }
  }, [])

  return (
    <div ref={frame} className="frame">
      <div ref={stage} className="frame__layer" inert={!onStage}>
        <Journey awake={awake} bagOpen={bagOpen} onOpenBag={() => onOpenBag()} />
      </div>

      <div ref={room} className="frame__layer room">
        <div className="room__glow" aria-hidden="true" />
        <div className="room__glow" aria-hidden="true" />
        {SCENES.map(
          (scene, slot) =>
            scene.layer === 'page' &&
            scene.render && (
              <section
                key={scene.id}
                className="page"
                data-scene={slot}
                aria-label={scene.label}
                inert={slot !== current}
              >
                {scene.render({ primed, act: slot === current ? index - slot : null, go: goToScene, openBag: onOpenBag })}
              </section>
            ),
        )}
      </div>

      <div className="press" aria-hidden="true">
        <div className="press__jaw press__jaw--top" />
        <div className="press__jaw press__jaw--bottom" />
        <div className="press__seam" />
      </div>

      <StepRail />
    </div>
  )
}

/** Resolves once the page's photos can be painted, or patience runs out. */
async function loaded(page: HTMLElement) {
  // React sets the sources in the same tick this is called; wait for that first.
  await new Promise((resolve) => setTimeout(resolve))
  const photos = [...page.querySelectorAll('img')].map((image) => image.decode().catch(() => undefined))
  await Promise.race([Promise.all(photos), new Promise((resolve) => setTimeout(resolve, PATIENCE))])
}
