import { useRef, useState } from 'react'
import { Check, RotateCcw } from 'lucide-react'
import { palettes } from '../../config/palettes'
import { setLook, setTitle, type Span } from '../../engine/timeline'
import { change } from '../../stores/editor'
import { Button } from '../ui/button'
import { SliderField } from '../inspector/fields'

type Channel = 'color' | 'outlineColor' | 'boxColor'
export function Colors({ span, locked, gpu }: { span?: Span; locked: boolean; gpu: boolean }) {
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
      {(['Warm', 'Cool', 'Graphic'] as const).map((group) => (
        <section className="palette-panel" key={group} aria-label={group + ' palettes'}>
          <h4>{group}</h4>
          {palettes
            .filter((p) => p.group === group)
            .map(({ name, id, stops }) => {
              const selected = look?.lut === 'style:' + id
              return title ? (
                <div key={id} className="swatch-row">
                  <span>{name}</span>
                  <div className="stripe">
                    {stops.map((color) => (
                      <button
                        key={color}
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
                  key={id}
                  className="swatch-row"
                  disabled={disabled}
                  aria-pressed={selected}
                  onClick={() => select('style:' + id)}
                >
                  <span>
                    {name}
                    {selected && <Check />}
                  </span>
                  <span className="stripe">
                    {stops.map((color) => (
                      <i key={color} style={{ background: color }} />
                    ))}
                  </span>
                </button>
              )
            })}
        </section>
      ))}
    </div>
  )
}
