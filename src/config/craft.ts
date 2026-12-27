export type Reveal = 'rise' | 'pour' | 'settle'

type Plate = {
  image: string
  alt: string
  /** Pixel size of the file, so the page never shifts while it loads. */
  width: number
  height: number
  reveal?: Reveal
  /** Vertical travel while scrolling past, in percent of the plate's height. */
  drift?: number
}

export type Spread = {
  /** Upper and lower display words. */
  words: [string, string]
  /** Which side the upper word sits on; the lower word takes the other. */
  side: 'left' | 'right'
  /** The plate the description sits under. */
  copyUnder: 'tall' | 'square'
  copy: string[]
  tall: Plate
  square: Plate
  wide: Plate
}

export const SPREADS: Spread[] = [
  {
    words: ['Our', 'Craft'],
    side: 'left',
    copyUnder: 'square',
    copy: ['Real fruit extraction.', 'Zero added sugar.', '330 ml served cold.'],
    tall: { image: '01-can-macro', alt: 'A chilled red ROJO can beaded with water', width: 960, height: 1320 },
    square: { image: '01-blood-orange-single', alt: 'A halved blood orange', width: 960, height: 960 },
    wide: { image: '01-pomegranate-closeup', alt: 'Pomegranate seeds beside a dried hibiscus petal', width: 960, height: 762 },
  },
  {
    words: ['Raw', 'Fruit'],
    side: 'left',
    copyUnder: 'tall',
    copy: ['Picked at peak ripeness.', 'Whole fruit, never concentrate.', 'Roots, petals, and citrus oil.'],
    tall: { image: '02-pomegranate-hibiscus', alt: 'A halved pomegranate with dried hibiscus', width: 960, height: 1280 },
    square: { image: '02-blood-orange-pair', alt: 'Two blood orange halves', width: 960, height: 962 },
    wide: { image: '02-ginger-grape', alt: 'Ginger root and a halved grape', width: 960, height: 720 },
  },
  {
    words: ['Cold', 'Pressed'],
    side: 'right',
    copyUnder: 'square',
    copy: ['Pressed slow without heat.', 'Blended with pure mineral water.', 'Chilled to lock every note.'],
    tall: { image: '03-juice-pour', alt: 'Red juice pouring', width: 960, height: 1280, reveal: 'pour' },
    square: { image: '03-mango-grapefruit', alt: 'Scored mango with a grapefruit wedge', width: 960, height: 960 },
    wide: { image: '03-ice-cubes', alt: 'Three clear ice cubes', width: 960, height: 720 },
  },
  {
    words: ['Sealed', 'Chilled'],
    side: 'left',
    copyUnder: 'square',
    copy: ['Zero added sugar or heat.', 'Filled cold in matte aluminum.', 'Locked tight to keep the snap.'],
    // Fizz rises faster than everything around it.
    tall: { image: '04-ruby-bubbles', alt: 'Bubbles rising through ruby juice', width: 960, height: 1280, drift: 11 },
    square: { image: '04-can-lid', alt: 'The lid of an aluminum can', width: 960, height: 960, reveal: 'settle' },
    wide: { image: '04-can-wall', alt: 'Cold droplets on a red can', width: 960, height: 720 },
  },
]
