import { useEffect, useRef, useState } from 'react'
import { Download, Trash2, Upload } from 'lucide-react'
import {
  downloadPack,
  installPack,
  installedPacks,
  readPack,
  starterPack,
  type EffectPack,
} from '../../engine/media/plugins'
import { loadEffectPacks, saveEffectPacks } from '../../storage/local'
import { explain } from '../../stores/editor'
import type { VideoEffect } from '../../types/project'
import { Button } from '../ui/button'

type Plugin = Extract<VideoEffect, { kind: 'plugin' }>
type Props = {
  render: (effect: Plugin) => React.ReactNode
  apply: (effect: Plugin) => void
  disabled: boolean
  current?: VideoEffect | null
}
const identity = (effect: Plugin) => JSON.stringify([effect.name, effect.matrix, effect.kernel])
export function Plugins({ render, apply, disabled, current }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [packs, setPacks] = useState<EffectPack[]>([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    loadEffectPacks()
      .then((raw) => {
        if (!live) return
        setPacks(installedPacks.parse(raw ?? []))
        setBusy(false)
      })
      .catch(() => {
        if (live) setError('Could not open the local plugin library.')
      })
    return () => {
      live = false
    }
  }, [])
  async function update(next: () => Promise<EffectPack[]>) {
    setError('')
    setBusy(true)
    try {
      const result = await next()
      await saveEffectPacks(result)
      setPacks(result)
    } catch (e) {
      setError(explain(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="tool-buttons">
        <input
          type="file"
          accept=".json,application/json"
          hidden
          aria-label="Import effect pack"
          ref={input}
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void update(async () => installPack(packs, await readPack(file)))
          }}
        />
        <Button size="md" disabled={busy} onClick={() => input.current?.click()}>
          <Upload />
          Import pack
        </Button>
        <Button size="md" variant="outline" onClick={() => downloadPack(starterPack)}>
          <Download />
          Free starter pack
        </Button>
      </div>
      <p className="hint">
        Download the starter pack and import its .ffpack.json file. Includes sharpening, embossing and two
        color effects.
      </p>
      {error && <p role="alert">{error}</p>}
      {packs.map((pack) => (
        <section key={pack.name} className="plugin-pack">
          <div className="row">
            <h3>{pack.name}</h3>
            <Button title={'Download ' + pack.name} onClick={() => downloadPack(pack)}>
              <Download />
            </Button>
            <Button
              title={'Uninstall ' + pack.name}
              disabled={busy}
              onClick={() => void update(async () => packs.filter((p) => p !== pack))}
            >
              <Trash2 />
            </Button>
          </div>
          <div className="preset-grid">
            {pack.effects.map((effect) => (
              <button
                key={effect.name}
                disabled={disabled}
                aria-pressed={current?.kind === 'plugin' && identity(current) === identity(effect)}
                onClick={() => apply(effect)}
              >
                {render(effect)}
                {effect.name}
              </button>
            ))}
          </div>
        </section>
      ))}
      <p className="hint">
        FrameForge packs stay in this browser. Removing a pack keeps any effects already on clips. Native
        Adobe plugins aren’t supported.
      </p>
    </>
  )
}
