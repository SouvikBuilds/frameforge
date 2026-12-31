import { useEffect, useRef, useState } from 'react'
import { Film, RotateCcw } from 'lucide-react'
import { effectNames, filterTones, looks, nameOf, newLook, transitionNames } from '../../config/effects'
import { paintThumbnail } from '../../engine/renderer/thumbnail'
import { media } from '../../engine/media/library'
import { hasJoin, lookAt, setColor, setEffect, setLook, type MediaSpan } from '../../engine/timeline'
import { transitions, videoEffects, type Look, type VideoEffect } from '../../types/project'
import { applyTransition, change, useEditor } from '../../stores/editor'
import { useClock } from '../../hooks/useClock'
import { SliderField } from '../inspector/fields'
import { Button } from '../ui/button'
import { Plugins } from './Plugins'

type Props = { span?: MediaSpan; locked: boolean }
const tabs = ['Video', 'Transitions', 'Filters', 'Plugins'] as const
export function Effects({ span, locked, gpu }: Props & { gpu: boolean }) {
  const [tab, setTab] = useState<(typeof tabs)[number]>(gpu ? 'Video' : 'Transitions')
  return (
    <>
      <div className="shelf-tabs">
        {tabs
          .filter((t) => gpu || t === 'Transitions')
          .map((t) => (
            <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
      </div>
      <div className="shelf scroll" key={tab}>
        {locked ? (
          <p className="hint">Unlock the track to edit this clip.</p>
        ) : (
          !span && <p className="hint">Select a video clip on the timeline.</p>
        )}
        {tab === 'Transitions' ? (
          <Transitions span={span} locked={locked} />
        ) : tab === 'Filters' ? (
          <Filters span={span} locked={locked} />
        ) : (
          <VideoEffects span={span} locked={locked} plugins={tab === 'Plugins'} />
        )}
      </div>
    </>
  )
}
function Transitions({ span, locked }: Props) {
  const lane = useEditor((s) => span && s.timeline.lanes[span.trackIndex])
  const [after, setAfter] = useState<string>()
  const join = (i: number) => (lane?.type === 'video' && hasJoin(lane, i) ? lane.spans[i] : undefined)
  const beforeClip = span && join(span.index)
  const afterClip = span && join(span.index + 1)
  const target = !beforeClip || (after === span?.clip.id && afterClip) ? afterClip : beforeClip
  const active = target?.lead ? target.clip.dissolve?.kind : undefined
  return (
    <>
      <div className="row justify-between">
        <h3>Transition</h3>
        {active && target && (
          <Button
            disabled={locked}
            title="Remove transition"
            onClick={() => applyTransition(target.clip.id, null)}
          >
            <RotateCcw />
          </Button>
        )}
      </div>
      {span &&
        !locked &&
        (target ? (
          <>
            <label className="field">
              Cut
              <select
                aria-label="Transition placement"
                value={target === beforeClip ? 'before' : 'after'}
                onChange={(e) => setAfter(e.target.value === 'after' ? span.clip.id : undefined)}
              >
                {beforeClip && <option value="before">Before clip</option>}
                {afterClip && <option value="after">After clip</option>}
              </select>
            </label>
            <p className="hint">
              {active ? 'Change length in the Inspector.' : 'Up to 1 s. Clips may shorten to make room.'}
            </p>
          </>
        ) : (
          <p className="hint">Place two video clips edge to edge on the same track.</p>
        ))}
      <div className="preset-grid">
        {transitions.map((kind) => (
          <button
            key={kind}
            disabled={!target || locked}
            aria-pressed={kind === active}
            onClick={() => target && applyTransition(target.clip.id, kind)}
          >
            <span aria-hidden="true" className={'transition-art art-' + kind} />
            {transitionNames[kind]}
          </button>
        ))}
      </div>
    </>
  )
}
const neutral = newLook()
const builtins = videoEffects.map((kind) => ({ kind, strength: kind === 'mirror' ? 1 : 0.55 }))
/** Grade the source poster with the same shader as the timeline. */
function Thumbnail({
  poster,
  look = neutral,
  effect = null,
}: {
  poster?: string
  look?: Look
  effect?: VideoEffect | null
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setFailed(false)
    return paintThumbnail(canvas.current!, poster, look, effect, () => setFailed(true))
  }, [poster, look, effect])
  return (
    <>
      <canvas
        ref={canvas}
        width={160}
        height={90}
        aria-hidden="true"
        style={failed ? { display: 'none' } : undefined}
      />
      {failed && (
        <span className="no-poster">
          <Film />
        </span>
      )}
    </>
  )
}
function VideoEffects({ span, locked, plugins }: Props & { plugins: boolean }) {
  const visit = useRef(0)
  const effect = span?.clip.effect
  const put = (next: VideoEffect | null, merge?: string) =>
    span && change((p) => setEffect(p, span.clip.id, next), merge)
  return (
    <>
      <div className="row justify-between">
        <h3>
          {effect?.kind === 'plugin'
            ? effect.name
            : effect
              ? effectNames[effect.kind]
              : plugins
                ? 'Effect plugins'
                : 'Video effects'}
        </h3>
        <Button disabled={locked || !effect} title="Remove video effect" onClick={() => put(null)}>
          <RotateCcw />
        </Button>
      </div>
      {effect && (
        <SliderField
          label="Amount"
          value={100 * effect.strength}
          min={0}
          max={100}
          disabled={locked}
          begin={() => {
            visit.current = Date.now()
          }}
          change={(n) => put({ ...effect, strength: n / 100 }, 'fx' + span.clip.id + visit.current)}
        />
      )}
      {plugins ? (
        <Plugins
          render={(fx) => <Thumbnail poster={span && media(span.asset)?.poster} effect={fx} />}
          current={effect}
          disabled={locked || !span}
          apply={put}
        />
      ) : (
        <div className="preset-grid">
          {builtins.map((fx) => (
            <button
              key={fx.kind}
              disabled={!span || locked}
              aria-pressed={effect?.kind === fx.kind}
              onClick={() => put(fx)}
            >
              <Thumbnail poster={span && media(span.asset)?.poster} effect={fx} />
              {effectNames[fx.kind]}
            </button>
          ))}
        </div>
      )}
      {span && <p className="hint">Choose one effect per clip. Add a filter or palette to combine them.</p>}
    </>
  )
}
function Filters({ span, locked }: Props) {
  const { time } = useClock()
  const look = span && lookAt(span.clip, time)
  const selected = look && nameOf(looks, { ...look, lut: null, lutAmount: 1 })
  const points = span && span.clip.colors.length > 0
  const outside = points && (time < span.start || time >= span.end)
  function apply(name: string) {
    if (!span) return
    const tones = filterTones(name)
    change((p) =>
      points ? setColor(p, span.clip.id, time - span.start, tones) : setLook(p, span.clip.id, tones),
    )
  }
  return (
    <>
      <h3>Filters</h3>
      {span && (
        <p className="hint">
          {outside
            ? 'Move the playhead onto this clip.'
            : points
              ? 'Applies at the playhead.'
              : 'Fine-tune the sliders in the Inspector.'}
        </p>
      )}
      <div className="preset-grid">
        {Object.entries(looks).map(([name, preset]) => (
          <button
            key={name}
            disabled={!span || locked || outside}
            aria-pressed={selected === name}
            onClick={() => apply(name)}
          >
            <Thumbnail poster={span && media(span.asset)?.poster} look={preset} />
            {name}
          </button>
        ))}
      </div>
    </>
  )
}
