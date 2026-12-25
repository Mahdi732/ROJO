import { AnimatePresence, motion } from 'motion/react'

/** The giant flavor number behind the active can. */
export function Numeral({ id }: { id: string }) {
  return (
    <div className="numeral" aria-hidden="true">
      <AnimatePresence initial={false}>
        <motion.span
          key={id}
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 1.03 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        >
          {id}
        </motion.span>
      </AnimatePresence>
    </div>
  )
}
