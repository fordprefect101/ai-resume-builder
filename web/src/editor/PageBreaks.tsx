import { useLayoutEffect, useState, type RefObject } from 'react'
import { marginOf, measurePages, type Design } from './design'

/**
 * Dashed lines across the page where the PDF will start a new page, and the page
 * count for the Design tab. Measured again whenever the page changes size.
 */
export function PageBreaks({
  stageRef,
  design,
  version,
  onCount,
}: {
  stageRef: RefObject<HTMLElement | null>
  design: Design
  /** Changes whenever the content does (the payload version or a design preview). */
  version: string
  onCount: (pages: number) => void
}) {
  const [lines, setLines] = useState<Array<{ top: number; left: number; width: number; page: number }>>([])

  useLayoutEffect(() => {
    const stage = stageRef.current
    const paper = stage?.querySelector<HTMLElement>('.resume-paper')
    if (!stage || !paper) return
    const run = () => {
      const { count, breaks } = measurePages(paper, design)
      const margin = marginOf(design)
      setLines(
        breaks.map((y, i) => ({
          top: paper.offsetTop + margin + y,
          left: paper.offsetLeft,
          width: paper.offsetWidth,
          page: i + 2,
        }))
      )
      onCount(count)
    }
    run()
    const observer = new ResizeObserver(run)
    observer.observe(paper)
    return () => observer.disconnect()
  }, [stageRef, design, version, onCount])

  return (
    <>
      {lines.map((line) => (
        <div
          key={line.page}
          className="pe-page-break"
          style={{ top: line.top, left: line.left, width: line.width }}
          aria-hidden="true"
        >
          <span>Page {line.page}</span>
        </div>
      ))}
    </>
  )
}
