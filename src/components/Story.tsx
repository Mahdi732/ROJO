import { useEffect, useRef } from 'react'
import { asset } from '../config/asset'
import { PRINTS, STORY } from '../config/story'
import type { PageContext } from '../scenes/registry'
import { sway } from '../scenes/threadSway'
import { Footer } from './Footer'

/** Prints on a thread; one scene later they have fallen and the page closes. */
export function Story({ primed, act, go, openBag }: PageContext) {
  const root = useRef<HTMLDivElement>(null)
  const shown = act !== null

  useEffect(() => {
    if (!shown || !root.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    return sway(root.current)
  }, [shown])

  return (
    <div ref={root} className="story">
      <p className="story__origin" aria-hidden="true">
        Origin
      </p>

      <svg className="story__cord" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="brass" x1="0" x2="1">
            <stop offset="0" stopColor="#5b4322" />
            <stop offset="0.28" stopColor="#c9a566" />
            <stop offset="0.45" stopColor="#8f6d39" />
            <stop offset="0.8" stopColor="#6e5128" />
            <stop offset="1" stopColor="#3b2a14" />
          </linearGradient>
        </defs>
        {/* A sagging line: the CSS works out the same curve to place the clips. */}
        {['shade', 'core', 'twist'].map((layer) => (
          <path key={layer} className={`cord cord--${layer}`} d="M0 0 Q50 200 100 0" />
        ))}
      </svg>

      {PRINTS.map(({ image, alt, width, height }, index) => (
        <div key={image} className="hanger" data-slot={index}>
          <Clip />
          {/* Apart from the string, so a print that has let go falls on its own. */}
          <div className="hanger__load">
            <div className="print" inert={act === 1}>
              <div className="print__paper">
                <img
                  src={primed ? asset(`/images/story/${image}.webp`) : undefined}
                  alt={alt}
                  width={width}
                  height={height}
                  decoding="async"
                  draggable={false}
                />
              </div>
            </div>
          </div>
          <div className="hanger__swing">
            <span className="hanger__twine" />
            <div className="hanger__end">
              <Clip grip />
            </div>
          </div>
        </div>
      ))}

      <p className="story__label" aria-label={`Story, ${act === 1 ? 2 : 1} of 2`}>
        <span className="line" aria-hidden="true">
          <span>
            Story ·{' '}
            <span className="story__count">
              <span>
                01
                <br />
                02
              </span>
            </span>{' '}
            / 02
          </span>
        </span>
      </p>

      <div className="story__opening" inert={act === 1}>
        <h2 className="story__title">
          {STORY.opening.title.map((line, index) => (
            <span key={line} className="line">
              <span>{index === 1 ? <em>{line}</em> : `${line} `}</span>
            </span>
          ))}
        </h2>
        <span className="story__rule" />
        {STORY.opening.copy.map((paragraph) => (
          <p key={paragraph[0]} className="story__copy">
            {paragraph.map((line) => (
              <span key={line} className="line">
                <span>{line} </span>
              </span>
            ))}
          </p>
        ))}
      </div>
      <button type="button" className="story__hint" inert={act === 1} onClick={() => go('story-2')}>
        [ Scroll to unravel · 01 / 02 ]
      </button>

      <p className="story__closing" inert={act !== 1}>
        {STORY.closing.map((line, index) => (
          <span key={line} className="line">
            <span>{index === 2 ? <em>{line}</em> : `${line} `}</span>
          </span>
        ))}
      </p>
      <Footer inert={act !== 1} go={go} openBag={openBag} />
    </div>
  )
}

/** A brass binder clip: on the thread, or gripping a print. */
function Clip({ grip = false }: { grip?: boolean }) {
  return (
    <svg className={grip ? 'clip clip--grip' : 'clip'} viewBox="0 0 40 58" aria-hidden="true">
      <path
        className="clip__wire"
        d="M14 36 L17 19 C17.6 14 12 13 12 8 C12 3.6 15.6 2 20 2 C24.4 2 28 3.6 28 8 C28 13 22.4 14 23 19 L26 36"
      />
      <path d="M5 33 Q20 30.5 35 33 L38 55 Q20 57.5 2 55 Z" fill="url(#brass)" />
      <path d="M5 33 Q20 30.5 35 33 L35.3 35 Q20 32.6 4.7 35 Z" fill="#e6c88c" opacity="0.65" />
      <path d="M2.4 52 Q20 54.4 37.6 52 L38 55 Q20 57.5 2 55 Z" fill="#1d1208" opacity="0.5" />
    </svg>
  )
}
