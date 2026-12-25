import { ArrowUpRight } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import type { Flavor } from '../config/flavors'

interface Props {
  flavor: Flavor
  onExplore: () => void
}

export function FlavorPanel({ flavor, onExplore }: Props) {
  return (
    <div className="panel">
      <div className="panel__copy" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={flavor.id}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            <p className="panel__meta">{flavor.meta}</p>
            <h2 className="panel__name">{flavor.name}</h2>
          </motion.div>
        </AnimatePresence>
      </div>
      <button type="button" className="panel__cta" onClick={onExplore}>
        Explore flavors
        <ArrowUpRight size={22} strokeWidth={2} aria-hidden="true" />
      </button>
    </div>
  )
}
