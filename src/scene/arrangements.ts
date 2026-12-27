import { asset } from '../config/asset'

/**
 * Where every ingredient model floats in the Explore view. One world unit is a
 * tenth of the composition's height with the can at the origin, so positions
 * can be read straight off the sheets in docs/explore/.
 */
export interface Item {
  file: string
  /** Offset from the group's own position. */
  at?: [x: number, y: number, z: number]
  /** Longest side, in units. */
  size: number
  /** Tilt, yaw and roll in radians, applied after `lying`. */
  turn?: [tilt: number, yaw: number, roll: number]
  /** The model was exported lying on its back: stand it up to face the camera. */
  lying?: boolean
}

export interface Cluster {
  at: [x: number, y: number, z: number]
  /** Where the callout's leader line lands, in composition units. */
  dot: [x: number, y: number]
  items: readonly Item[]
}

export interface Arrangement {
  /** Same order as the flavor's `callouts`. */
  clusters: readonly [Cluster, Cluster, Cluster, Cluster]
  /** Colors the left and right groups leave in the floor's reflection. */
  sheen: readonly [string, string]
  /** Strength of the cool side strips, for cans as dark as the room. */
  rim?: number
}

const ROOT = '/models/ingredients/'
const ICE = asset(`${ROOT}00_Shared/Ice_Cube.glb`)
const model = (folder: string) => (name: string) => asset(`${ROOT}${folder}/${name}.glb`)

const citrus = model('01_Blood_Citrus')
const berry = model('02_Noir_Berry')
const ruby = model('03_Ruby_Spice')
const grape = model('04_Grape_Fusion')
const mango = model('05_Mango_Burst')

const iceAlone: Cluster = { at: [2.77, 1.2, 0], dot: [3.08, 1.64], items: [{ file: ICE, size: 1.12, turn: [0.5, 0.55, -0.3] }] }
/** The second cube, half behind whatever shares its corner. */
const iceBehind: Item = { file: ICE, at: [-0.4, 0.38, -0.4], size: 1.1, turn: [0.45, -0.5, 0.2] }

const ARIL = ruby('Pomegranate_Aril')

export const ARRANGEMENTS: Record<string, Arrangement> = {
  '01': {
    sheen: ['#8a3a20', '#8a6420'],
    clusters: [
      { at: [-2.8, 1.35, 0], dot: [-3.45, 2], items: [{ file: citrus('Blood_Orange_Half'), size: 2.1, turn: [-0.32, 0.5, 0.2], lying: true }] },
      {
        at: [-3.1, -1.8, 0],
        dot: [-3.55, -1.45],
        items: [
          { file: citrus('Grapefruit_Peel'), at: [-0.5, 0.32, -0.3], size: 1.85, turn: [-1.45, 0.2, 0.75] },
          { file: citrus('Pink_Grapefruit_Wedge'), at: [0.42, -0.2, 0.3], size: 1.8, turn: [-0.3, 0.15, 0.62], lying: true },
        ],
      },
      iceAlone,
      {
        at: [2.9, -2.25, 0],
        dot: [3.2, -2.3],
        items: [iceBehind, { file: citrus('Ginger_Slice'), at: [0.1, -0.38, 0.5], size: 1.5, turn: [-0.2, -0.3, -0.1], lying: true }],
      },
    ],
  },
  '02': {
    sheen: ['#46602a', '#3a4068'],
    rim: 1,
    clusters: [
      { at: [-2.75, 1.35, 0], dot: [-2.85, 1.72], items: [{ file: berry('Blackberry_Cluster'), size: 2.65, turn: [0.5, 0.1, 0.1] }] },
      { at: [-2.9, -1.75, 0], dot: [-3.5, -1.36], items: [{ file: berry('Mint_Sprig'), size: 2.1, turn: [-0.2, 0.2, 0.35], lying: true }] },
      iceAlone,
      { at: [2.75, -2.05, 0], dot: [3.1, -1.78], items: [{ file: berry('Blackcurrant_Bunch'), size: 2.05, turn: [0.55, 0.15, -0.1] }] },
    ],
  },
  '03': {
    sheen: ['#7a2418', '#80202a'],
    clusters: [
      { at: [-2.75, 1.45, 0], dot: [-3.45, 2], items: [{ file: ruby('Pomegranate_Half'), size: 2.45, turn: [-0.25, 0.42, 0.15], lying: true }] },
      {
        at: [-3.05, -1.85, 0],
        dot: [-3.5, -1.36],
        items: [
          { file: ruby('Hibiscus_Flower'), at: [0.12, 0.4, 0.45], size: 2.5, turn: [-0.08, 0.12, 0.2], lying: true },
          { file: ruby('Cinnamon_Stick'), at: [-0.05, -0.55, -0.35], size: 2.45, turn: [0.3, 0.25, -0.46] },
          { file: ruby('Cinnamon_Stick'), at: [0.05, -0.62, -0.62], size: 2.35, turn: [0.3, -0.2, 0.36] },
        ],
      },
      iceAlone,
      {
        at: [2.65, -2, 0],
        dot: [2.84, -1.62],
        items: [
          { file: ARIL, at: [0.02, 0.62, 0], size: 0.36, turn: [0.3, 0, 0.5] },
          { file: ARIL, at: [-0.42, 0.45, 0.1], size: 0.37, turn: [0.2, 0.8, -0.9] },
          { file: ARIL, at: [0.05, 0.32, 0.3], size: 0.4, turn: [0.6, 0.4, -1.1] },
          { file: ARIL, at: [-0.44, 0.13, 0.25], size: 0.36, turn: [0.1, 1.2, 0.3] },
          { file: ARIL, at: [0.42, 0.14, 0.1], size: 0.38, turn: [0.4, 0.2, -0.7] },
          { file: ARIL, at: [-0.88, 0.02, 0], size: 0.38, turn: [0.5, 0.1, 0.35] },
          { file: ARIL, at: [-0.04, -0.03, 0.35], size: 0.4, turn: [0.2, 0.5, 0.6] },
          { file: ARIL, at: [-0.4, -0.18, 0.2], size: 0.36, turn: [0.7, 0, -0.3] },
          { file: ARIL, at: [-0.24, -0.4, 0.1], size: 0.37, turn: [0.1, 0.9, -0.8] },
          { file: ARIL, at: [-0.66, -0.66, 0.2], size: 0.39, turn: [0.3, 0.3, 1] },
          { file: ruby('Cranberry'), at: [0.52, -0.62, 0.2], size: 0.92, turn: [0.75, 0, -0.45] },
        ],
      },
    ],
  },
  '04': {
    sheen: ['#46602a', '#6a4a50'],
    clusters: [
      { at: [-2.75, 1.4, 0], dot: [-3, 1.85], items: [{ file: grape('Grape_Bunch'), size: 3.15, turn: [0.2, -0.2, 1.05], lying: true }] },
      { at: [-3, -1.75, 0], dot: [-3.5, -1.36], items: [{ file: grape('Grape_Leaf'), size: 2.15, turn: [-0.2, 0.2, -0.1], lying: true }] },
      iceAlone,
      {
        at: [2.9, -2.25, 0],
        dot: [3.25, -2.3],
        items: [
          iceBehind,
          { file: grape('Grape_Half_Longitudinal'), at: [0.27, -0.32, 0.5], size: 1.3, turn: [-0.05, -0.25, -0.35], lying: true },
          { file: grape('Purple_Grape'), at: [-0.48, -0.72, 0.4], size: 0.6, turn: [0.3, 0.4, 0.3] },
        ],
      },
    ],
  },
  '05': {
    sheen: ['#5a5a1e', '#9a6418'],
    clusters: [
      { at: [-2.75, 1.33, 0], dot: [-3.12, 1.68], items: [{ file: mango('Scored_Mango'), size: 2.5, turn: [-0.4, 0.15, 0.5], lying: true }] },
      {
        at: [-3.1, -1.75, 0],
        dot: [-3.55, -1.4],
        items: [
          { file: mango('Mango_Leaf'), at: [-0.4, 0.22, 0], size: 2.6, turn: [-0.05, 0.12, 1.12], lying: true },
          { file: mango('Mango_Slice'), at: [0.62, -0.2, 0.3], size: 2, turn: [0.95, 0, 0.98] },
        ],
      },
      iceAlone,
      {
        at: [2.9, -2.25, 0],
        dot: [3.25, -2.35],
        items: [iceBehind, { file: mango('Mango_Cube'), at: [0.24, -0.38, 0.5], size: 0.78, turn: [0.5, 0.5, -0.2] }],
      },
    ],
  },
}

/** Floating water around the can and ingredients: x, y, z, radius. */
export const DROPLETS = [
  [-2.2, 0.12, 0.4, 0.08],
  [-2.48, 0.3, 0.4, 0.045],
  [3.2, 0.36, 0.4, 0.055],
  [3.38, 0.24, 0.4, 0.032],
  [1.93, -1.02, 0.5, 0.085],
  [2.17, -0.84, 0.4, 0.034],
  [3.72, -1.9, 0.4, 0.07],
  [3.88, -1.7, 0.3, 0.036],
  [-1.62, 2.72, -0.3, 0.05],
  [-1.95, 3.1, -0.6, 0.032],
  [1.7, 2.62, 0.2, 0.06],
  [2.05, 3.05, -0.5, 0.036],
  [1.62, 1.95, 0.9, 0.036],
  [-1.6, -0.35, 0.9, 0.05],
  [-1.72, -2.6, 0.7, 0.06],
  [-1.5, -2.9, 0.4, 0.034],
  [1.58, -2.95, 0.6, 0.045],
  [1.72, 0.2, 0.9, 0.048],
  [-3.95, 0.32, -0.4, 0.05],
  [-4.05, -0.3, -0.2, 0.034],
  [-3.4, -3.05, 0.2, 0.042],
  [4.1, 0.95, -0.4, 0.045],
  [2.35, 2.15, 0.3, 0.04],
  [-3.7, 2.75, -0.5, 0.04],
] as const

/** Label end of each callout line: [outer end, elbow, height]. */
export const LEADERS = [
  [-4.69, -4.12, 2.54],
  [-4.69, -4.12, -0.85],
  [4.34, 3.76, 2.45],
  [4.34, 3.76, -0.92],
] as const

/**
 * Size of one unit in pixels, mirroring the `--u` rules in index.css. The
 * stacked layout also sits lower, clear of the Back and Close buttons.
 */
export function getExploreLayout(width: number, height: number) {
  const stacked = window.matchMedia('(max-width: 959px), (max-height: 559px)').matches
  return stacked
    ? { stacked, unit: Math.min(height / 9.2, width / 8.9), drop: 0.55 }
    : { stacked, unit: Math.min(height / 10, width / 17.2), drop: 0 }
}
