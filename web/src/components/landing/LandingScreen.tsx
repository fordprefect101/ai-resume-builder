import { useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import {
  motion,
  useInView,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from 'motion/react'
import { ArrowRight, ArrowUpRight, FilePdf, Certificate, LinkSimple, Microphone, UploadSimple } from '@phosphor-icons/react'
import type { AuthUser } from '../../api/authApi'
import { AI_DATA_NOTICE } from '../AiDataNotice'
import { ThemeToggle } from '../ThemeToggle'
import '../../styles/landing.css'

type Props = {
  user: AuthUser | null
  status: string
  onLogout: () => void
  onOpenAuth: () => void
  onOpenSaved: () => void
  onVoiceStart: () => void
  onImportPdf: (file: File) => void
  importing: boolean
  authModal: ReactNode
}

const STEPS = [
  {
    n: '01',
    title: 'Bring what you have',
    text: 'Upload an old resume, talk it through, or add proof: reports, certificates, links. It all becomes facts about you.',
  },
  {
    n: '02',
    title: 'Every line is checked',
    text: 'Weak lines get rewritten from your facts. A number or claim you can’t back up is flagged before anyone reads it.',
  },
  {
    n: '03',
    title: 'A resume for every job',
    text: 'Paste a job and get a version aimed at it. Fix a date once and it’s fixed on every resume.',
  },
] as const

const EASE = [0.2, 0.8, 0.2, 1] as const
const SPRING = { stiffness: 150, damping: 24, mass: 0.6 }

function Segment({ p, index }: { p: MotionValue<number>; index: number }) {
  const at = 0.42 + index * 0.028
  const opacity = useTransform(p, [at - 0.01, at], [0.15, 1])
  return <motion.span className={index === 9 ? 'is-hot' : undefined} style={{ opacity }} />
}

/** The window leans toward the pointer a little; springs back when it leaves. */
function useTilt() {
  const rx = useSpring(0, SPRING)
  const ry = useSpring(0, SPRING)
  return {
    rx,
    ry,
    onPointerMove(event: React.PointerEvent<HTMLElement>) {
      if (event.pointerType !== 'mouse') return
      const box = event.currentTarget.getBoundingClientRect()
      ry.set(((event.clientX - box.left) / box.width - 0.5) * 5)
      rx.set(-((event.clientY - box.top) / box.height - 0.5) * 4)
    },
    onPointerLeave() {
      rx.set(0)
      ry.set(0)
    },
  }
}

function Reveal({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const reduce = useReducedMotion()
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.4 }}
      transition={{ duration: 0.7, ease: EASE, delay }}
    >
      {children}
    </motion.div>
  )
}

export function LandingScreen({
  user,
  status,
  onLogout,
  onOpenAuth,
  onOpenSaved,
  onVoiceStart,
  onImportPdf,
  importing,
  authModal,
}: Props) {
  const hasSaved = Boolean(user?.resumeSessionId)
  const fileInput = useRef<HTMLInputElement>(null)
  const story = useRef<HTMLElement>(null)
  const terminal = useRef<HTMLDivElement>(null)
  const reduce = useReducedMotion()
  const termLive = useInView(terminal, { once: true, amount: 0.5 })
  const [scrolled, setScrolled] = useState(false)

  const { scrollY } = useScroll()
  useMotionValueEvent(scrollY, 'change', (v) => setScrolled(v > 12))

  const { scrollYProgress } = useScroll({ target: story, offset: ['start start', 'end end'] })
  const smooth = useSpring(scrollYProgress, { stiffness: 220, damping: 34, mass: 0.4 })
  const finished = useMotionValue(1)
  const p = reduce ? finished : smooth
  const [step, setStep] = useState(-1)
  useMotionValueEvent(p, 'change', (v) => setStep(v < 0.16 ? -1 : v < 0.38 ? 0 : v < 0.7 ? 1 : 2))

  // 01: the facts panel slides in.
  const factsX = useTransform(p, [0.14, 0.26], [-40, 0])
  const factsOpacity = useTransform(p, [0.14, 0.24], [0, 1])
  const factHot = useTransform(p, [0.3, 0.36], [0, 1])
  // 02: a fact flies onto the page, the weak line is struck and rewritten, a made-up line falls off.
  const flyX = useTransform(p, [0.38, 0.46], [0, 1])
  const flyLeft = useTransform(flyX, (v) => `${8 + v * 40}%`)
  const flyTop = useTransform(flyX, (v) => `${30 + v * 6}%`)
  const flyOpacity = useTransform(p, [0.37, 0.4, 0.48, 0.52], [0, 1, 1, 0])
  const strike = useTransform(p, [0.46, 0.5], ['0%', '100%'])
  const weakOpacity = useTransform(p, [0.5, 0.54], [1, 0])
  const newOpacity = useTransform(p, [0.54, 0.6], [0, 1])
  const newX = useTransform(p, [0.54, 0.6], [-8, 0])
  const flag = useTransform(p, [0.58, 0.61], [0, 1])
  const fallY = useTransform(p, [0.62, 0.7], [0, 420])
  const fallRotate = useTransform(p, [0.62, 0.7], [0, 10])
  const fallOpacity = useTransform(p, [0.66, 0.7], [1, 0])
  const score = useTransform(p, [0.42, 0.7], [54, 92], { clamp: true })
  const scoreText = useTransform(score, (v) => String(Math.round(v)))
  // 03: copies fan out behind the page for other jobs.
  const fan = useTransform(p, [0.74, 0.9], [0, 1])
  const leftX = useTransform(fan, (v) => `${-v * 30}%`)
  const leftRotate = useTransform(fan, (v) => -v * 6)
  const rightX = useTransform(fan, (v) => `${v * 30}%`)
  const rightRotate = useTransform(fan, (v) => v * 6)
  const copyOpacity = useTransform(p, [0.74, 0.78], [0, 1])
  const copyScale = useTransform(p, [0.74, 0.9], [1, 0.72])
  const paperScale = useTransform(p, [0.74, 0.9], [1, 0.8])
  const [narrow] = useState(() => window.matchMedia?.('(max-width: 900px)').matches ?? false)
  const paperX = useTransform(p, [0.14, 0.26, 0.72, 0.78], [0, narrow ? 0 : 70, narrow ? 0 : 70, 0])
  const fakeGap = useTransform(p, [0.68, 0.72], [0, -24])
  const factsGone = useTransform(p, [0.72, 0.78], [1, 0])
  const factsShown = useTransform([factsOpacity, factsGone] as MotionValue<number>[], ([a, b]: number[]) => a * b)

  const tilt = useTilt()
  const ok = status.toLowerCase().includes('saved') || status.toLowerCase().includes('verified')
  const upload = () => fileInput.current?.click()

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = '' // lets the same file be chosen again
    if (file) onImportPdf(file)
  }

  const ctas = (
    <div className="ln-cta">
      {hasSaved ? (
        <button type="button" className="ln-btn ln-btn-primary" onClick={onOpenSaved}>
          Open your resume <ArrowRight size={16} weight="bold" />
        </button>
      ) : (
        <button type="button" className="ln-btn ln-btn-primary" disabled={importing} onClick={upload}>
          <UploadSimple size={16} weight="bold" />
          {importing ? 'Reading your resume…' : 'Upload your resume'}
        </button>
      )}
      <button type="button" className="ln-btn" onClick={onVoiceStart}>
        <Microphone size={16} weight="bold" />
        {hasSaved ? 'Keep building by voice' : 'Talk it through'}
      </button>
    </div>
  )

  return (
    <main className="ln">
      <header className={scrolled ? 'ln-head is-scrolled' : 'ln-head'}>
        <a className="ln-logo" href="#top">
          <span className="ln-logo-mark" aria-hidden="true" />
          Resume Builder
        </a>
        <nav className="ln-nav" aria-label="Sections">
          <a href="#how">How it works</a>
          <a href="#ai">Use with Claude</a>
        </nav>
        <div className="ln-head-right">
          <ThemeToggle className="ln-icon-btn" />
          {user ? (
            <button type="button" className="ln-link" onClick={onLogout} title={user.email}>
              Log out
            </button>
          ) : (
            <button type="button" className="ln-link" onClick={onOpenAuth}>
              Log in
            </button>
          )}
          <button
            type="button"
            className="ln-btn ln-btn-primary ln-btn-sm"
            disabled={importing}
            onClick={hasSaved ? onOpenSaved : upload}
          >
            {hasSaved ? 'Open' : 'Get started'}
          </button>
        </div>
      </header>

      <input ref={fileInput} type="file" accept="application/pdf,.pdf" aria-label="Upload your resume as a PDF" hidden onChange={handleFile} />

      <section id="top" ref={story} className={reduce ? 'ln-story is-still' : 'ln-story'}>
        <div className="ln-flow">
          <div className="ln-hero">
            <motion.span
              className="ln-eyebrow"
              initial={reduce ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: EASE }}
            >
              <span className="ln-pulse" aria-hidden="true" /> Now works with Claude and Cursor
            </motion.span>
            <motion.h1
              initial={reduce ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, ease: EASE, delay: 0.05 }}
            >
              Your work, written precisely.
            </motion.h1>
            <motion.p
              className="ln-lede"
              initial={reduce ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, ease: EASE, delay: 0.12 }}
            >
              A resume builder that only writes what you can prove. Tailor it to any job in a minute.
            </motion.p>
            <motion.div
              initial={reduce ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, ease: EASE, delay: 0.2 }}
            >
              {ctas}
            </motion.div>
            {status && <p className={ok ? 'ln-status is-ok' : 'ln-status'}>{status}</p>}
            <span className="ln-scroll-hint" aria-hidden="true">
              Scroll to see how it works
            </span>
          </div>

          <div id="how" className="ln-steps">
            {STEPS.map((s, i) => (
              <div key={s.n} className={step === i || reduce ? 'ln-step is-on' : 'ln-step'}>
                <span className="ln-step-n">{s.n}</span>
                <h2>{s.title}</h2>
                <p>{s.text}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="ln-window-wrap" onPointerMove={tilt.onPointerMove} onPointerLeave={tilt.onPointerLeave}>
          <motion.div
            className="ln-window"
            style={{ rotateX: tilt.rx, rotateY: tilt.ry, transformPerspective: 1400 }}
            initial={reduce ? false : { opacity: 0, y: 40, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.9, ease: EASE, delay: 0.15 }}
          >
            <div className="ln-window-bar">
              <span className="ln-window-doc">{step === 2 ? 'Acme · Product Marketing' : 'Main resume'}</span>
              <span className="ln-window-tabs" aria-hidden="true">
                <span className={step < 2 ? 'is-on' : undefined}>Edit</span>
                <span>Design</span>
                <span className={step === 2 ? 'is-on' : undefined}>Tailor</span>
              </span>
              <span className="ln-window-score">
                <motion.b>{scoreText}</motion.b>
                <small>/100</small>
              </span>
            </div>
            <div className="ln-window-body">
              <motion.aside className="ln-facts" style={{ x: factsX, opacity: factsShown }}>
                <span className="ln-facts-label">Your facts</span>
                <motion.span className="ln-fact-row" style={{ ['--hot' as string]: factHot }}>
                  <FilePdf size={15} /> q3-report.pdf
                </motion.span>
                <span className="ln-fact-row">
                  <Certificate size={15} /> Google Ads cert
                </span>
                <span className="ln-fact-row">
                  <LinkSimple size={15} /> lumen.health/case
                </span>
              </motion.aside>

              <div className="ln-desk">
                <motion.div className="ln-sheet ln-sheet-copy" style={{ x: leftX, rotate: leftRotate, opacity: copyOpacity, scale: copyScale }}>
                  <span>Acme · PM</span>
                </motion.div>
                <motion.div className="ln-sheet ln-sheet-copy" style={{ x: rightX, rotate: rightRotate, opacity: copyOpacity, scale: copyScale }}>
                  <span>Zeta · Growth</span>
                </motion.div>
                <motion.article className="ln-sheet ln-paper" style={{ scale: paperScale, x: paperX }}>
                  <div className="ln-paper-name">Ananya Kulkarni</div>
                  <div className="ln-paper-meta">Bengaluru · linkedin.com/in/ananya</div>
                  <hr />
                  <div className="ln-paper-sec">EXPERIENCE</div>
                  <div className="ln-paper-row">
                    <b>Product Marketing Manager</b>
                    <span>2022 — now</span>
                  </div>
                  <div className="ln-paper-org">Lumen Health</div>
                  <ul>
                    <li className="ln-swap">
                      <motion.span className="ln-weak" style={{ opacity: weakOpacity }}>
                        Responsible for handling onboarding emails.
                        <motion.i style={{ width: strike }} />
                      </motion.span>
                      <motion.span className="ln-new" style={{ opacity: newOpacity, x: newX }}>
                        Rewrote onboarding emails, lifting week-one activation from <b className="ln-mark">31% to 44%</b>.
                      </motion.span>
                    </li>
                    <li>Led a teleconsultation plan that reached 48,000 paying members in a year.</li>
                    <motion.li className="ln-fake" style={{ y: fallY, rotate: fallRotate, opacity: fallOpacity, marginBottom: fakeGap }}>
                      <motion.span className="ln-fake-ring" style={{ opacity: flag }} />
                      Grew revenue 300% in six months.
                      <motion.em style={{ opacity: flag }}>No fact backs this up</motion.em>
                    </motion.li>
                    <li>Ran 22 pricing tests with the growth team.</li>
                  </ul>
                  <div className="ln-paper-bar" style={{ width: '88%' }} />
                  <div className="ln-paper-bar" style={{ width: '70%' }} />
                  <div className="ln-meter" aria-hidden="true">
                    {Array.from({ length: 10 }, (_, i) => (
                      <Segment key={i} p={p} index={i} />
                    ))}
                  </div>
                </motion.article>
                <motion.div className="ln-fly" style={{ left: flyLeft, top: flyTop, opacity: flyOpacity }}>
                  31% → 44%
                </motion.div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      <section id="ai" className="ln-ai">
        <Reveal className="ln-ai-copy">
          <span className="ln-eyebrow">For your AI</span>
          <h2>Tell Claude. It edits the real thing.</h2>
          <p className="ln-lede">
            Connect Claude Code or Cursor with one command. It makes the resume, then runs the same fact check before it
            says it’s done. Every change shows up here and can be undone.
          </p>
        </Reveal>
        <Reveal delay={0.1}>
          <div ref={terminal} className={termLive || reduce ? 'ln-screen is-live' : 'ln-screen'}>
            <span className="ln-dim">$ claude mcp add resume-builder</span>
            <span className="ln-gap">
              <span className="ln-signal">›</span>{' '}
              <span className="ln-type" style={{ ['--n' as string]: 34 }}>
                make a resume for the acme pm job
              </span>
            </span>
            <span className="ln-later" style={{ animationDelay: '1.5s' }}>
              {'  '}create_resume · acme
            </span>
            <span className="ln-later" style={{ animationDelay: '1.9s' }}>
              {'  '}edit_resume · 3 lines reworded
            </span>
            <span className="ln-later" style={{ animationDelay: '2.3s' }}>
              {'  '}check_resume <span className="ln-signal">■</span> nothing invented
            </span>
            <span className="ln-end">
              <span className="ln-signal">›</span> <span className="ln-cur">█</span>
            </span>
          </div>
        </Reveal>
      </section>

      <section className="ln-start">
        <Reveal className="ln-start-inner">
          <h2>Start with what you have.</h2>
          <p className="ln-lede">Free to start. Nothing invented. Undo anything.</p>
          {ctas}
          <p className="ln-fine">
            {user ? '' : 'Guest work stays in this visit until you save it to an account. '}
            {AI_DATA_NOTICE}
          </p>
        </Reveal>
      </section>

      <footer className="ln-foot">
        <span>© Resume Builder · made by Parth Rana</span>
        <a href="#top">
          Back to top <ArrowUpRight size={13} />
        </a>
      </footer>
      {authModal}
    </main>
  )
}
