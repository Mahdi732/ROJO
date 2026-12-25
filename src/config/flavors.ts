/**
 * Single source of truth for the flavor line-up: names, colors, copy, models.
 * Rename a flavor, edit its tasting note or retune its glow here and every
 * section follows. To change a can's artwork, overwrite its .glb in place.
 */
export interface Flavor {
  id: string
  name: string
  /** Small monospace line above the name in the hero. */
  meta: string
  model: string
  /** Studio glow behind the cans: brightest core, then its falloff. */
  glow: { core: string; mid: string }
  /** Color the can throws onto the studio floor. */
  floorTint: string
  /** Shown in the Explore view. */
  tastingNote: string
  ingredients: readonly string[]
  specialEdition?: boolean
}

/** True of every can, listed as quick specs in the Explore view. */
export const SPECS = ['330ml', 'Zero Sugar', 'Cold-Pressed'] as const

// TODO: tasting notes and ingredients below are draft copy, not the real recipes.
export const FLAVORS: readonly Flavor[] = [
  {
    id: '01',
    name: 'Blood Citrus',
    meta: 'Cold-pressed · 330ml',
    model: '/models/ROJO_01.glb',
    glow: { core: '#b80d18', mid: '#9e0b14' },
    floorTint: '#d8b9a4',
    tastingNote: 'Ripe blood orange up front, a dry grapefruit edge, and a cool herbal finish.',
    ingredients: ['Blood orange', 'Pink grapefruit', 'Lemon', 'Rosemary'],
  },
  {
    id: '02',
    name: 'Noir Berry', // TODO: temporary name, replace with the final one
    meta: 'Cold-pressed · 330ml',
    model: '/models/ROJO_02.glb',
    glow: { core: '#a80a35', mid: '#86092a' },
    floorTint: '#5b2a30',
    tastingNote: 'Dark berries with real depth, tart at the edges and softly floral to close.',
    ingredients: ['Blackberry', 'Blackcurrant', 'Blueberry', 'Hibiscus'],
  },
  {
    id: '03',
    name: 'Ruby Spice', // TODO: temporary name, replace with the final one
    meta: 'Cold-pressed · 330ml',
    model: '/models/ROJO_03.glb',
    glow: { core: '#c4210f', mid: '#a0140c' },
    floorTint: '#a01c1a',
    tastingNote: 'Sour cherry and pomegranate, warmed slowly by ginger and a trace of cinnamon.',
    ingredients: ['Pomegranate', 'Sour cherry', 'Ginger', 'Cinnamon'],
  },
  {
    id: '04',
    name: 'Grape Fusion',
    meta: 'Cold-pressed · 330ml',
    model: '/models/ROJO_04.glb',
    glow: { core: '#960c31', mid: '#740a27' },
    floorTint: '#9c8f94',
    tastingNote: 'Deep Concord grape lifted by crisp white grape, elderflower and lime.',
    ingredients: ['Concord grape', 'White grape', 'Elderflower', 'Lime'],
    specialEdition: true,
  },
  {
    id: '05',
    name: 'Mango Burst',
    meta: 'Cold-pressed · 330ml',
    model: '/models/ROJO_05.glb',
    glow: { core: '#c22914', mid: '#9a1911' },
    floorTint: '#7a3038',
    tastingNote: 'Sun-ripe mango and passion fruit, cut clean with a bright snap of yuzu.',
    ingredients: ['Alphonso mango', 'Passion fruit', 'Yuzu', 'Turmeric'],
    specialEdition: true,
  },
]

/** The hero shows the core trio only. */
export const HERO_FLAVORS = FLAVORS.slice(0, 3)

/**
 * Left-to-right order around the carousel, as indexes into FLAVORS, starting
 * at the center can. This matches docs/flavors-ref.png (05 02 [01] 03 04).
 * For a plain numeric sequence use [0, 1, 2, 3, 4].
 */
export const ARC_ORDER: readonly number[] = [0, 2, 3, 4, 1]
