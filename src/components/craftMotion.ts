import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

const HIDDEN_BELOW = 'inset(100% 0% 0% 0%)'
const HIDDEN_ABOVE = 'inset(0% 0% 100% 0%)'
const SHOWN = 'inset(0% 0% 0% 0%)'

/** Runs the section's scroll motion. Returns its cleanup, which also restores every style. */
export function animateCraft(root: HTMLElement) {
  const context = gsap.context(() => {
    const all = (selector: string, within: Element = root) => gsap.utils.toArray<HTMLElement>(selector, within)

    // Only a fade, so it also runs with reduced motion: the pinned stage sinks into the dark.
    gsap.fromTo(
      '.craft__dusk',
      { opacity: 0 },
      { opacity: 1, ease: 'none', scrollTrigger: { trigger: root, start: 'top bottom', end: 'top 35%', scrub: true } },
    )

    const media = gsap.matchMedia()
    media.add(
      { moving: '(prefers-reduced-motion: no-preference)', wide: '(min-width: 1024px)' },
      ({ conditions }) => {
        if (!conditions?.moving) return
        let alive = true
        const reach = conditions.wide ? 1 : 0.5

        for (const spread of all('.spread')) {
          const pass = { trigger: spread, start: 'top bottom', end: 'bottom top', scrub: 0.8 }
          const heading = spread.dataset.side === 'right' ? -1 : 1

          // Everything crosses its resting place when the spread fills the screen.
          all('.spread__word', spread).forEach((word, index) => {
            const from = (index === 0 ? -6 : 6) * heading * reach
            gsap.fromTo(word, { xPercent: from }, { xPercent: -from, ease: 'none', scrollTrigger: pass })
          })
          gsap.fromTo(all('.spread__glow', spread), { yPercent: 12 }, { yPercent: -12, ease: 'none', scrollTrigger: pass })

          for (const plate of all('.plate', spread)) {
            const drift = Number(plate.dataset.drift) * reach
            gsap.fromTo(plate, { yPercent: drift }, { yPercent: -drift, ease: 'none', scrollTrigger: pass })

            const sheet = plate.firstElementChild
            const image = plate.querySelector('img')
            const reveal = gsap.timeline({ paused: true })
            if (plate.dataset.reveal === 'settle') {
              reveal
                .from(sheet, { opacity: 0, duration: 0.7, ease: 'power2.out' })
                .from(image, { scale: 1.07, duration: 1.8, ease: 'power3.out' }, 0)
            } else {
              const hidden = plate.dataset.reveal === 'pour' ? HIDDEN_ABOVE : HIDDEN_BELOW
              reveal.fromTo(sheet, { clipPath: hidden }, { clipPath: SHOWN, duration: 1.15, ease: 'power4.inOut' })
            }
            // Photos load lazily; after a quick jump the wipe waits for its own.
            const play = () => {
              if (alive) reveal.play()
            }
            ScrollTrigger.create({
              trigger: plate,
              start: 'top 86%',
              once: true,
              onEnter: () => void image?.decode().then(play, play),
            })
          }

          gsap.from(all('.spread__line > span', spread), {
            yPercent: 110,
            duration: 0.9,
            ease: 'power4.out',
            stagger: 0.08,
            scrollTrigger: { trigger: spread.querySelector('.spread__copy'), start: 'top 96%', once: true },
          })
        }

        return () => {
          alive = false
        }
      },
    )
  }, root)
  return () => context.revert()
}
