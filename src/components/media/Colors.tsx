import { useRef, useState } from 'react'
import { ArrowLeftRight, Check, Pipette, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { palettes, paletteGroups, gradientColors, gradientId } from '../../config/palettes'
import { setLook, setTitle, type Span } from '../../engine/timeline'
import { change, explain, notify, useEditor } from '../../stores/editor'
import { player } from '../../engine/playback/player'
import { Button } from '../ui/button'
import { SliderField } from '../inspector/fields'

type Channel = 'color' | 'outlineColor' | 'boxColor'
export function Colors({ span, locked, gpu }: { span?: Span; locked: boolean; gpu: boolean }) {
  const custom = useEditor((s) => s.history.project.palettes)
  const projectId = useEditor((s) => s.history.project.id)
  const groups = [
    ...(custom?.length
      ? [{ group: 'Project', items: custom.map((p) => ({ ...p, id: gradientId(p.stops) })) }]
      : []),
    ...paletteGroups.map((group) => ({
      group,
      items: palettes.filter((p) => p.group === group).map((p) => ({ ...p, id: 'style:' + p.id })),
    })),
  ]
  const [target, setTarget] = useState<Channel>('color')
  const visit = useRef(0)
  const video = span?.kind === 'media' ? span.clip : undefined
  const title = span?.kind === 'title' && span.clip.title.graphic?.kind !== 'image' ? span.clip : undefined
  const channel = title?.title.graphic && target === 'boxColor' ? 'color' : target
  const look = video?.look
  const disabled = locked || !video || !gpu
  const select = (lut: string | null) =>
    video && change((p) => setLook(p, video.id, { lut, lutAmount: look?.lutAmount || 1 }))
  const paint = (color: string) => {
    if (!title) return
    const patch =
      channel === 'outlineColor'
        ? { outline: title.title.outline || 0.04 }
        : channel === 'boxColor'
          ? { box: title.title.box || 0.8 }
          : {}
    change((p) => setTitle(p, title.id, { ...patch, [channel]: color }))
  }
  return (
    <div className="shelf scroll">
      <div className="row justify-between">
        <h3>Color palettes</h3>
        {video && (
          <Button title="Clear color style" disabled={locked || !look?.lut} onClick={() => select(null)}>
            <RotateCcw />
          </Button>
        )}
        {title && (
          <select
            aria-label="Apply swatch to"
            disabled={locked}
            value={channel}
            onChange={(e) => setTarget(e.target.value as Channel)}
          >
            <option value="color">{title.title.graphic ? 'Fill' : 'Text'}</option>
            <option value="outlineColor">Outline</option>
            {!title.title.graphic && <option value="boxColor">Box</option>}
          </select>
        )}
      </div>
      <p className="hint">
        {locked
          ? 'Unlock this track to change colors.'
          : title
            ? 'Pick a swatch to apply its color.'
            : video
              ? gpu
                ? 'Map shadows to highlights from left to right.'
                : 'Video palettes need WebGL 2.'
              : 'Select a video, title or shape to apply colors.'}
      </p>
      {video && look?.lut && (
        <SliderField
          label="Mix"
          min={0}
          max={100}
          disabled={disabled}
          value={look.lutAmount * 100}
          begin={() => {
            visit.current = Date.now()
          }}
          change={(v) =>
            change((p) => setLook(p, video.id, { lutAmount: v / 100 }), 'palette' + video.id + visit.current)
          }
        />
      )}
      <PaletteBuilder key={projectId} current={look?.lut} />
      {groups.map(({ group, items }) => (
        <section className="palette-panel" key={group} aria-label={group + ' palettes'}>
          <h4>{group}</h4>
          {items.map(({ name, id, stops }, index) => {
            const selected = look?.lut === id
            return (
              <div className="row palette-entry" key={id + index}>
                {title ? (
                  <div className="swatch-row">
                    <span>{name}</span>
                    <div className="stripe">
                      {stops.map((color, i) => (
                        <button
                          key={i}
                          title={color}
                          aria-label={name + ' ' + color}
                          aria-pressed={title.title[channel] === color}
                          disabled={locked}
                          style={{ background: color }}
                          onClick={() => paint(color)}
                        />
                      ))}
                    </div>
                  </div>
                ) : (
                  <button
                    className="swatch-row"
                    disabled={disabled}
                    aria-pressed={selected}
                    onClick={() => select(id)}
                  >
                    <span>
                      {name}
                      {selected && <Check />}
                    </span>
                    <span className="stripe">
                      {stops.map((color, i) => (
                        <i key={i} style={{ background: color }} />
                      ))}
                    </span>
                  </button>
                )}
                {group === 'Project' && (
                  <Button
                    title={'Remove palette ' + name}
                    onClick={() =>
                      change((p) => {
                        p.palettes?.splice(index, 1)
                      })
                    }
                  >
                    <Trash2 />
                  </Button>
                )}
              </div>
            )
          })}
        </section>
      ))}
    </div>
  )
}

function PaletteBuilder({ current }: { current?: string | null }) {
  const custom = useEditor((s) => s.history.project.palettes)
  const canSample = useEditor((s) => s.timeline.total > 0)
  const [editing, edit] = useState<string[] | null>(null)
  const [name, rename] = useState('')
  function start() {
    const base = palettes.find((p) => 'style:' + p.id === current) ?? palettes[0]
    edit((current && gradientColors(current)) || [...base.stops])
    rename('')
  }
  if (!editing)
    return (
      <Button className="w-full" size="md" variant="outline" onClick={start}>
        <Plus />
        Create palette
      </Button>
    )
  const id = gradientId(editing)
  const duplicate = custom?.some((p) => gradientId(p.stops) === id)
  const full = (custom?.length ?? 0) >= 64
  const used = (v: string) => custom?.some((p) => p.name.toLowerCase() === v.toLowerCase())
  const conflict = name.trim() && used(name.trim())
  function save() {
    if (!editing || duplicate || full || conflict) return
    let n = 1
    while (used('Palette ' + n)) n++
    const palette = { name: name.trim() || 'Palette ' + n, stops: editing }
    change((p) => {
      p.palettes = [palette, ...(p.palettes ?? [])]
    })
    edit(null)
  }
  return (
    <section className="palette-panel builder" aria-label="Create palette">
      <input
        aria-label="Palette name"
        maxLength={24}
        value={name}
        onChange={(e) => rename(e.target.value)}
        placeholder="Palette name"
      />
      <div className="row justify-between">
        <Button
          size="sm"
          disabled={!canSample}
          onClick={() => {
            try {
              edit(player.sampleColors())
            } catch (error) {
              notify(explain(error))
            }
          }}
        >
          <Pipette />
          From preview
        </Button>
        <Button title="Reverse colors" onClick={() => edit([...editing].reverse())}>
          <ArrowLeftRight />
        </Button>
      </div>
      <div className="custom-stops">
        {editing.map((c, i) => (
          <input
            type="color"
            title={c}
            aria-label={'Palette color ' + (i + 1)}
            key={i}
            value={c}
            onChange={(e) => edit(editing.map((v, j) => (i === j ? e.target.value : v)))}
          />
        ))}
      </div>
      <p className="hint">
        {duplicate
          ? 'These colors are already saved.'
          : full
            ? 'Remove a project palette to save another.'
            : conflict
              ? 'Choose another name.'
              : 'Edit swatches from shadows to highlights. Save, then select the palette to use it.'}
      </p>
      <div className="row justify-between">
        <Button size="sm" onClick={() => edit(null)}>
          Cancel
        </Button>
        <Button size="sm" variant="default" disabled={!!(duplicate || full || conflict)} onClick={save}>
          Save palette
        </Button>
      </div>
    </section>
  )
}
