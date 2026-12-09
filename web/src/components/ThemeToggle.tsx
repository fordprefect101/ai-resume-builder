import { AnimatePresence, motion } from 'motion/react'
import { Moon, Sun } from '@phosphor-icons/react'
import { useTheme } from '../editor/useTheme'

/** Light/dark switch: the sun and moon roll past each other. Remembered in this browser. */
export function ThemeToggle({ className = 'theme-toggle' }: { className?: string }) {
  const { theme, toggle } = useTheme()
  const label = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
  return (
    <button type="button" className={className} aria-label={label} title={label} onClick={toggle}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={theme}
          style={{ display: 'grid', placeItems: 'center' }}
          initial={{ y: 14, rotate: -90, opacity: 0 }}
          animate={{ y: 0, rotate: 0, opacity: 1 }}
          exit={{ y: -14, rotate: 90, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 420, damping: 28 }}
        >
          {theme === 'dark' ? <Moon size={17} weight="bold" /> : <Sun size={17} weight="bold" />}
        </motion.span>
      </AnimatePresence>
    </button>
  )
}
