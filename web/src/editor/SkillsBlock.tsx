import { useEffect, useRef, useState } from 'react'
import { closestCenter, DndContext, useDroppable, type DragEndEvent } from '@dnd-kit/core'
import type { ResumePayload, SkillGroup } from '../types/resume'
import { moveInList } from './blocks'
import { ChipList } from './ChipList'
import { Editable } from './Editable'
import type { PageEditing } from './editing'
import { Gutter } from './Menu'
import { useDragSensors } from './useDragSensors'

function groupsOf(payload: ResumePayload): SkillGroup[] {
  const groups = payload.inventory.skillGroups
  if (groups && groups.length) return groups
  return [{ id: 'sg_plain', name: '', skills: payload.inventory.skills }]
}

/**
 * Read-only skills, in the look's style:
 * - line: one line, or one line per group ("Languages: Python · Go");
 * - tags: each skill in a small box;
 * - grouped: group names in a column, their skills beside them (a line without groups);
 * - grid: skills in even columns.
 */
export function SkillsText({ payload, style = 'line' }: { payload: ResumePayload; style?: SkillsStyle }) {
  const groups = groupsOf(payload).filter((g) => g.skills.length)
  const named = groups.some((g) => g.name)
  if (style === 'tags' || style === 'grid') {
    return (
      <>
        {groups.map((g) => (
          <div key={g.id} className="resume-skill-set">
            {g.name && <strong>{g.name}</strong>}
            <ul className={style === 'tags' ? 'resume-skill-tags' : 'resume-skill-grid'}>
              {g.skills.map((skill) => (
                <li key={skill}>{skill}</li>
              ))}
            </ul>
          </div>
        ))}
      </>
    )
  }
  if (style === 'grouped' && named) {
    return (
      <dl className="resume-skill-rows">
        {groups.map((g) => (
          <div key={g.id}>
            <dt>{g.name || 'Other'}</dt>
            <dd>{g.skills.join(' · ')}</dd>
          </div>
        ))}
      </dl>
    )
  }
  if (groups.length === 1 && !groups[0].name) return <p>{groups[0].skills.join(' · ')}</p>
  return (
    <>
      {groups.map((g) => (
        <p key={g.id} className="resume-skill-group">
          {g.name && <strong>{g.name}: </strong>}
          {g.skills.join(' · ')}
        </p>
      ))}
    </>
  )
}

export type SkillsStyle = 'line' | 'tags' | 'grouped' | 'grid'

function DropZone({ id, children }: { id: string; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id })
  return (
    <span ref={setNodeRef} className={`pe-skill-drop${isOver ? ' is-over' : ''}`}>
      {children}
    </span>
  )
}

/**
 * Skills on the page: chips you click to change, drag to reorder (also between
 * groups), × to remove. Groups are optional: "+ Add a group" appears on hover.
 */
export function SkillsEditor({ payload, editing }: { payload: ResumePayload; editing: PageEditing }) {
  const saved = groupsOf(payload)
  const savedKey = JSON.stringify(saved)
  const [groups, setGroups] = useState(saved)
  const lastSaved = useRef(savedKey)
  const sensors = useDragSensors()

  useEffect(() => {
    if (lastSaved.current !== savedKey) {
      lastSaved.current = savedKey
      setGroups(JSON.parse(savedKey))
    }
  }, [savedKey])

  function update(next: SkillGroup[], now = true) {
    setGroups(next)
    editing.setSkillGroups(next, now)
  }

  const grouped = groups.length > 1 || Boolean(groups[0]?.name)

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const [fromGroup, fromIndex] = String(active.id).split('::')
    const overId = String(over.id)
    const [toGroup, toIndexRaw] = overId.startsWith('group:') ? [overId.slice(6), ''] : overId.split('::')
    const next = groups.map((g) => ({ ...g, skills: [...g.skills] }))
    const src = next.find((g) => g.id === fromGroup)
    const dst = next.find((g) => g.id === toGroup)
    if (!src || !dst) return
    const from = Number(fromIndex)
    if (src === dst) {
      update(next.map((g) => (g === src ? { ...g, skills: moveInList(g.skills, from, Number(toIndexRaw)) } : g)))
      return
    }
    const [skill] = src.skills.splice(from, 1)
    const to = toIndexRaw === '' ? dst.skills.length : Number(toIndexRaw)
    dst.skills.splice(to, 0, skill)
    update(next)
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <div className="pe-skills">
        {groups.map((group, gi) => (
          <p key={group.id} className={`resume-skill-group pe-hoverable${grouped ? '' : ' is-plain'}`}>
            {grouped && (
              <Gutter
                dragLabel="Move group"
                menuLabel={`More for ${group.name || 'this group'}`}
                menu={[
                  { label: 'Move group up', disabled: gi === 0, onSelect: () => update(moveInList(groups, gi, gi - 1)) },
                  {
                    label: 'Move group down',
                    disabled: gi === groups.length - 1,
                    onSelect: () => update(moveInList(groups, gi, gi + 1)),
                  },
                  'sep',
                  {
                    label: 'Remove group…',
                    danger: true,
                    confirm: group.skills.length
                      ? `Remove “${group.name || 'this group'}” and its ${group.skills.length} skills?`
                      : 'Remove this empty group?',
                    onSelect: () => update(groups.filter((g) => g.id !== group.id)),
                  },
                ]}
              />
            )}
            {grouped && (
              <strong className="pe-group-name">
                <Editable
                  value={group.name}
                  editId={`skills/group/${group.id}`}
                  label="Group name"
                  placeholder="Group name"
                  data={{ kind: 'group' }}
                  onChange={(name) =>
                    update(
                      groups.map((g) => (g.id === group.id ? { ...g, name } : g)),
                      false
                    )
                  }
                />
                <span className="pe-colon">: </span>
              </strong>
            )}
            <DropZone id={`group:${group.id}`}>
              <ChipList
                shared
                noun="skill"
                idPrefix={group.id}
                values={group.skills}
                onChange={(skills) => update(groups.map((g) => (g.id === group.id ? { ...g, skills } : g)))}
              />
            </DropZone>
          </p>
        ))}
        <div className="pe-add-row">
        <button
          type="button"
          className="pe-add-inline"
          onClick={() =>
            update([
              ...groups,
              { id: `sg_${Math.random().toString(36).slice(2, 10)}`, name: grouped ? '' : 'More skills', skills: [] },
            ])
          }
        >
          + {grouped ? 'Add a group' : 'Group your skills'}
        </button>
        </div>
      </div>
    </DndContext>
  )
}
