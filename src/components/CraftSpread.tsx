import { useLayoutEffect, useRef } from 'react'
import { asset } from '../config/asset'
import { SPREADS, type Spread } from '../config/craft'

const SHAPES = ['tall', 'square', 'wide'] as const
const pad = (value: number) => String(value).padStart(2, '0')

/** One editorial spread of photos and type. Plain images and CSS, no 3D. */
export function CraftSpread({ spread, index, primed }: { spread: Spread; index: number; primed: boolean }) {
  return (
    <article className="spread" data-side={spread.side} data-copy={spread.copyUnder}>
      <div className="spread__sheet">
        <p className="spread__label line">
          <span>
            Our Craft · {pad(index + 1)} / {pad(SPREADS.length)}
          </span>
        </p>
        <h2 className="spread__title" aria-label={spread.words.join(' ')}>
          {spread.words.map((word) => (
            <Word key={word} text={word} />
          ))}
        </h2>
        <div className="spread__plates">
          <div className="spread__grid">
            {SHAPES.map((shape) => {
              const plate = spread[shape]
              return (
                <div key={shape} className={`plate plate--${shape}`} data-reveal={plate.reveal}>
                  <div className="plate__sheet">
                    <img
                      src={primed ? asset(`/images/craft/${plate.image}.webp`) : undefined}
                      alt={plate.alt}
                      width={plate.width}
                      height={plate.height}
                      decoding="async"
                      draggable={false}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </div>
        <p className="spread__copy">
          {spread.copy.map((line) => (
            <span key={line} className="line">
              <span>{line} </span>
            </span>
          ))}
        </p>
      </div>
    </article>
  )
}

/** Letters move one by one, but keep the spacing the font gives the whole word. */
function Word({ text }: { text: string }) {
  const root = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    let gone = false
    void document.fonts.ready.then(() => {
      const word = root.current
      if (gone || !word) return
      const letters = [...word.children] as HTMLElement[]
      const size = parseFloat(getComputedStyle(word).fontSize)
      const measure = () => letters.map((letter) => letter.offsetLeft)
      letters.forEach((letter) => (letter.style.marginLeft = ''))
      const loose = measure()
      word.dataset.kerned = 'true'
      const kerned = measure()
      delete word.dataset.kerned
      letters.forEach((letter, index) => {
        if (index === 0) return
        const shift = kerned[index] - kerned[index - 1] - (loose[index] - loose[index - 1])
        letter.style.marginLeft = `${shift / size}em`
      })
    })
    return () => {
      gone = true
    }
  }, [text])

  return (
    <span ref={root} className="word" aria-hidden="true">
      {[...text].map((letter, index) => (
        <span key={index} className="letter">
          {letter}
        </span>
      ))}
    </span>
  )
}
