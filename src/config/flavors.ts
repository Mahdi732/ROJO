/**
 * Single source of truth for the flavor line-up: names, colors, copy, models.
 * Rename a flavor, edit its tasting note or retune its glow here and every
 * section follows. To change a can's artwork, overwrite its .glb in place.
 */
import { asset } from './asset'

export interface Callout {
  eyebrow: string
  title: string
  note: string
}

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
  /** Explore view: the light beam and the wall it falls on. */
  studio: { beam: string; wall: string }
  /**
   * Explore view callouts: upper left, lower left, upper right, lower right.
   * Each one names the 3D group at the same index in src/scene/arrangements.ts.
   */
  callouts: readonly [Callout, Callout, Callout, Callout]
  /** Last pill in the Explore view, after SPECS. */
  trait: string
  specialEdition?: boolean
}

/** Dollars per can, the same for every flavor. */
export const CAN_PRICE = 4

/** True of every can, listed as pills in the Explore view. */
export const SPECS = ['330ml', 'Zero Sugar', 'Cold-Pressed'] as const

/** Every flavor is served cold, so this one is shared. */
const ICE: Callout = {
  eyebrow: 'Optimal Chill',
  title: 'Ice Chilled',
  note: 'Best served chilled at 4°C for crisp refreshment',
}

export const FLAVORS: readonly Flavor[] = [
  {
    id: '01',
    name: 'Blood Citrus',
    meta: 'Cold-pressed · 330ml',
    model: asset('/models/ROJO_01.glb'),
    glow: { core: '#b80d18', mid: '#9e0b14' },
    floorTint: '#d8b9a4',
    studio: { beam: '#693a3a', wall: '#5c1920' },
    callouts: [
      { eyebrow: 'Citrus Core', title: 'Blood Orange', note: 'Rich, ruby-red flesh, cold-pressed extract' },
      { eyebrow: 'Zesty Harmony', title: 'Pink Grapefruit', note: 'Tangy, aromatic pink grapefruit zest & juice' },
      ICE,
      { eyebrow: 'Botanical Kick', title: 'Crushed Ginger', note: 'Fresh sliced ginger root, subtle spicy warmth' },
    ],
    trait: 'Organic Base',
  },
  {
    id: '02',
    name: 'Noir Berry', // TODO: temporary name, replace with the final one
    meta: 'Cold-pressed · 330ml',
    model: asset('/models/ROJO_02.glb'),
    glow: { core: '#a80a35', mid: '#86092a' },
    floorTint: '#5b2a30',
    studio: { beam: '#673743', wall: '#58182b' },
    callouts: [
      { eyebrow: 'Wild Harvest', title: 'Blackberry', note: 'Deep, juicy wild blackberries, cold-pressed extract' },
      { eyebrow: 'Herbal Freshness', title: 'Wild Mint', note: 'Cool, aromatic fresh wild mint undertone' },
      ICE,
      { eyebrow: 'Forest Berry', title: 'Blackcurrant', note: 'Tangy blackcurrant & blueberry fusion, rich antioxidants' },
    ],
    trait: 'Wild Botanicals',
  },
  {
    id: '03',
    name: 'Ruby Spice', // TODO: temporary name, replace with the final one
    meta: 'Cold-pressed · 330ml',
    model: asset('/models/ROJO_03.glb'),
    glow: { core: '#c4210f', mid: '#a0140c' },
    floorTint: '#a01c1a',
    studio: { beam: '#6c3b3e', wall: '#5e181f' },
    callouts: [
      { eyebrow: 'Ruby Nectar', title: 'Pomegranate', note: 'Tart, deep ruby pomegranate arils & cold-pressed juice' },
      { eyebrow: 'Botanical Spice', title: 'Hibiscus & Cinnamon', note: 'Floral roselle infusion with warming Ceylon cinnamon bark' },
      ICE,
      { eyebrow: 'Tart Infusion', title: 'Ruby Botanicals', note: 'Tangy wild cranberry & fresh pomegranate seed accents' },
    ],
    trait: 'Spiced Infusion',
  },
  {
    id: '04',
    name: 'Grape Fusion',
    meta: 'Cold-pressed · 330ml',
    model: asset('/models/ROJO_04.glb'),
    glow: { core: '#960c31', mid: '#740a27' },
    floorTint: '#9c8f94',
    studio: { beam: '#663b44', wall: '#58192c' },
    callouts: [
      { eyebrow: 'Vineyard Harvest', title: 'Purple Grape', note: 'Cold-pressed grape extract, rich in natural antioxidants' },
      { eyebrow: 'Botanical Essence', title: 'Grape Leaf', note: 'Subtle herbal undertone & aromatic freshness' },
      ICE,
      { eyebrow: 'Pure Velvet', title: 'Halved Grape', note: 'Natural fruit depth with zero added sugars' },
    ],
    trait: 'Limited Release',
    specialEdition: true,
  },
  {
    id: '05',
    name: 'Mango Burst',
    meta: 'Cold-pressed · 330ml',
    model: asset('/models/ROJO_05.glb'),
    glow: { core: '#c22914', mid: '#9a1911' },
    floorTint: '#7a3038',
    studio: { beam: '#77412f', wall: '#642117' },
    callouts: [
      { eyebrow: 'Tropical Gold', title: 'Scored Mango', note: 'Sun-ripened golden mango, cold-pressed nectar' },
      { eyebrow: 'Botanical Essence', title: 'Mango Leaf & Slice', note: 'Fresh mango leaf & juicy ripe mango slices' },
      ICE,
      { eyebrow: 'Natural Sweetness', title: 'Pure Pulp', note: '100% natural fruit sweetness, zero added sugar' },
    ],
    trait: 'Limited Release',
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
