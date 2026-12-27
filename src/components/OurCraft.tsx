import { useLayoutEffect, useRef } from 'react'
import { SPREADS, type Spread } from '../config/craft'
import { animateCraft } from './craftMotion'

const DRIFT = { tall: 5, square: 8, wide: 12 }
const SHAPES = ['tall', 'square', 'wide'] as const
const pad = (value: number) => String(value).padStart(2, '0')

/** Four editorial spreads of photos and type. Plain images and CSS, no 3D. */
export function OurCraft() {
  const root = useRef<HTMLElement>(null)

  useLayoutEffect(() => {
    if (!root.current) return
    return animateCraft(root.current)
  }, [])

  // The anchor mounts after the browser has already looked for the #hash.
  useLayoutEffect(() => {
    if (window.location.hash === '#our-craft') root.current?.scrollIntoView()
  }, [])

  return (
    <section ref={root} id="our-craft" className="craft" aria-label="Our Craft">
      <div className="craft__dusk" aria-hidden="true" />
      <div className="craft__shade" aria-hidden="true" />
      {SPREADS.map((spread, index) => (
        <SpreadView key={spread.words.join()} spread={spread} index={index} />
      ))}
    </section>
  )
}

function SpreadView({ spread, index }: { spread: Spread; index: number }) {
  return (
    <article className="spread" data-side={spread.side} data-copy={spread.copyUnder}>
      <div className="spread__glow" aria-hidden="true" />
      <div className="spread__sheet">
        <p className="spread__label">
          Our Craft · {pad(index + 1)} / {pad(SPREADS.length)}
        </p>
        <h2 className="spread__title">
          <span className="spread__word">{spread.words[0]}</span>{' '}
          <span className="spread__word">{spread.words[1]}</span>
        </h2>
        <div className="spread__plates">
          {SHAPES.map((shape) => {
            const plate = spread[shape]
            return (
              <div
                key={shape}
                className={`plate plate--${shape}`}
                data-reveal={plate.reveal ?? 'rise'}
                data-drift={plate.drift ?? DRIFT[shape]}
              >
                <div className="plate__sheet">
                  <img
                    src={`/images/craft/${plate.image}.webp`}
                    alt={plate.alt}
                    width={plate.width}
                    height={plate.height}
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                  />
                </div>
              </div>
            )
          })}
        </div>
        <p className="spread__copy">
          {spread.copy.map((line) => (
            <span key={line} className="spread__line">
              <span>{line} </span>
            </span>
          ))}
        </p>
      </div>
    </article>
  )
}
