import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Warning } from '@phosphor-icons/react'

/**
 * A short message near the bottom of the screen that slides in and fades away by itself.
 * Errors stay until the next message, so they are not missed.
 */
export function Toast({ message, error = false }: { message: string; error?: boolean }) {
  const [hidden, setHidden] = useState<string | null>(null)

  useEffect(() => {
    if (!message || error) return
    const timer = window.setTimeout(() => setHidden(message), 4200)
    return () => window.clearTimeout(timer)
  }, [message, error])

  const show = Boolean(message) && hidden !== message
  return (
    <div className="pe-toast-slot" role="status" aria-live="polite">
      <AnimatePresence>
        {show && (
          <motion.div
            key={message}
            className={error ? 'pe-toast is-error' : 'pe-toast'}
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98, transition: { duration: 0.18 } }}
            transition={{ type: 'spring', stiffness: 520, damping: 34 }}
            onClick={() => setHidden(message)}
          >
            {error && <Warning size={15} weight="bold" />}
            {message}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
