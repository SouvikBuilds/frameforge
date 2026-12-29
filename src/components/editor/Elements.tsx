import { useEffect, useRef } from 'react'
import { trace } from '../../engine/renderer/shapes'
import { addTitle, importFiles, state, addClip } from '../../stores/editor'
import { graphicShapes, type GraphicShape } from '../../types/project'
import { Dialog } from '../ui/dialog'
import { Button } from '../ui/button'

const names: Record<GraphicShape, string> = {
  rectangle: 'Rectangle',
  ellipse: 'Circle',
  heart: 'Heart',
  star: 'Star',
  diamond: 'Diamond',
  triangle: 'Triangle',
  line: 'Line',
  arrow: 'Arrow',
}
const sizes: Partial<Record<GraphicShape, [number, number]>> = {
  rectangle: [0.6, 0.3],
  line: [0.6, 0.012],
  arrow: [0.5, 0.16],
}
const stickers = [...'🔥✨💯🚀💪🙌👏👍🎉⭐💡🎯🏆💎⚡🌟😂😍🤩😎🤔😱🥳🙏👇👉👀✅❌❓📈💰⏰🎵🌈🌞']
const quick = { enter: { type: 'zoom' as const, us: 250_000 }, exit: { type: 'fade' as const, us: 250_000 } }
function Shape({ kind }: { kind: GraphicShape }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current!.getContext('2d')!
    const [w, h] = sizes[kind] ?? [0.4, 0.4]
    const fit = 52 / Math.max(w, h)
    ctx.clearRect(0, 0, 72, 72)
    ctx.fillStyle = '#e8eaee'
    ctx.beginPath()
    trace(ctx, kind, 36, 36, w * fit, Math.max(3, h * fit))
    ctx.fill()
  }, [kind])
  return <canvas ref={ref} width={72} height={72} aria-hidden />
}
export function Elements({ close }: { close: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <Dialog title="Shapes and stickers" close={close}>
      <div className="elements">
        {graphicShapes.map((kind) => (
          <button
            key={kind}
            title={names[kind]}
            aria-label={'Add ' + names[kind].toLowerCase()}
            onClick={() => {
              const [wide, tall] = sizes[kind] ?? [0.4, 0.4]
              const { canvas } = state().history.project
              // Sizes are fractions of the height, which is too wide for a vertical video.
              const fit = Math.min(1, canvas.width / canvas.height)
              const [width, height] = [wide * fit, tall * fit]
              addTitle({
                ...quick,
                text: '',
                color: '#ff8b3d',
                graphic: { kind, width, height, assetId: null },
              })
              close()
            }}
          >
            <Shape kind={kind} />
          </button>
        ))}
      </div>
      <div className="elements stickers">
        {stickers.map((text) => (
          <button
            key={text}
            aria-label={'Add sticker ' + text}
            onClick={() => {
              addTitle({ ...quick, text, size: 0.25 })
              close()
            }}
          >
            {text}
          </button>
        ))}
      </div>
      <p className="hint">
        Emoji look a little different on each computer. Your video keeps the look you see here.
      </p>
      <input
        hidden
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
        aria-label="Choose a picture"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (!file) return
          const before = new Set(state().history.project.assets.map((a) => a.id))
          void importFiles([file]).then(() => {
            const { assets } = state().history.project
            const made =
              assets.find((a) => !before.has(a.id)) ??
              assets.find((a) => a.name === file.name && a.size === file.size)
            if (made) addClip(made)
            close()
          })
        }}
      />
      <Button size="md" variant="outline" onClick={() => input.current!.click()}>
        Add your own picture or logo
      </Button>
    </Dialog>
  )
}
