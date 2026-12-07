import type { ReactNode } from 'react'
import { closestCenter, DndContext, type DragEndEvent } from '@dnd-kit/core'
import { rectSortingStrategy, SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { useDragSensors } from './useDragSensors'

/** One list that can be put in a new order by dragging (or keyboard: Space, arrows, Space). */
export function SortList({
  ids,
  onMove,
  children,
  wrap = false,
}: {
  ids: string[]
  onMove: (from: number, to: number) => void
  children: ReactNode
  /** Items flow in lines (chips) rather than one under another. */
  wrap?: boolean
}) {
  const sensors = useDragSensors()
  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const from = ids.indexOf(String(active.id))
    const to = ids.indexOf(String(over.id))
    if (from >= 0 && to >= 0) onMove(from, to)
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={ids} strategy={wrap ? rectSortingStrategy : verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </DndContext>
  )
}
