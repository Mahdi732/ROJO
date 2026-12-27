import { createElement, type ReactNode } from 'react'
import { CraftSpread } from '../components/CraftSpread'
import { Story } from '../components/Story'
import { SPREADS } from '../config/craft'
import type { PageMotion } from './pageMotion'
import { storyMotion } from './storyMotion'

interface SceneBase {
  /** Also the address: `#id`. The first scene has none. */
  id: string
  /** The navbar link this scene lights up. */
  section: string | null
  /** Read out by the step rail. */
  label: string
}

/** Drawn by the shared 3D stage, which morphs to `progress`. */
interface StageScene extends SceneBase {
  layer: 'stage'
  progress: number
}

export interface PageContext {
  /** Turns true shortly before the page can be needed: the time to load images. */
  primed: boolean
  /** Which of the page's scenes is on show, counted from 0; null while it is away. */
  act: number | null
  go: (id: string) => void
  openBag: (view: 'cart' | 'orders') => void
}

/** Plain HTML over the dark room. The 3D stage sleeps while one is showing. */
export interface PageScene extends SceneBase {
  layer: 'page'
  /** Left out, the scene is the next act of the page before it, which stays in place. */
  render?: (context: PageContext) => ReactNode
  /** Defaults to `pageMotion`. Pages with several acts need a `turn`. */
  motion?: PageMotion
  /** Centers of the two pools of light, in percent of the frame. */
  glow: [x: number, y: number][]
}

export type Scene = StageScene | PageScene

const GLOWS: PageScene['glow'][] = [
  [[80, 30], [14, 76]],
  [[88, 44], [24, 86]],
  [[16, 26], [82, 74]],
  [[70, 22], [30, 82]],
]

/**
 * Every scene of the landing page, in order. To add one, append
 * an entry here: input, navbar, step rail, address and transitions follow. Pages
 * built from the classes in `pageMotion.ts` are animated without further code.
 */
export const SCENES: Scene[] = [
  { id: 'top', section: null, label: 'Intro', layer: 'stage', progress: 0 },
  { id: 'flavors', section: 'flavors', label: 'Flavors', layer: 'stage', progress: 1 },
  ...SPREADS.map(
    (spread, index): PageScene => ({
      id: index === 0 ? 'our-craft' : `our-craft-${index + 1}`,
      section: 'our-craft',
      label: `Our Craft: ${spread.words.join(' ')}`,
      layer: 'page',
      render: ({ primed }) => createElement(CraftSpread, { spread, index, primed }),
      glow: GLOWS[index],
    }),
  ),
  {
    id: 'story',
    section: 'story',
    label: 'Story: Born from the harvest',
    layer: 'page',
    render: (context) => createElement(Story, context),
    motion: storyMotion,
    glow: [[90, 84], [58, 108]],
  },
  { id: 'story-2', section: 'story', label: 'Story: Kept quiet', layer: 'page', glow: [[50, 74], [50, 26]] },
]

/** The scene whose page is on show during this one. Differs only for later acts. */
export function findPage(index: number) {
  let slot = index
  for (let scene = SCENES[slot]; scene.layer === 'page' && !scene.render; scene = SCENES[slot]) slot--
  return slot
}

export const findScene = (id: string) => SCENES.findIndex((scene) => scene.id === id)
