import { useRef, useState, type DragEvent } from 'react'
import {
  FolderOpen,
  Plus,
  LayoutGrid,
  List,
  Search,
  Upload,
  FileVideo2,
  HardDrive,
  Link2,
  Film,
  Music,
  Palette,
} from 'lucide-react'
import { Button } from '../ui/button'
import { media } from '../../engine/media/library'
import { subtitleFormats } from '../../engine/media/subtitles'
import { addClip, importFiles, useEditor, type Target } from '../../stores/editor'
import { timecode } from '../../engine/timeline'
import type { Asset } from '../../types/project'

export const clipType = 'application/x-frameforge-asset'
export function drop(e: DragEvent, assets: Asset[], target?: Target) {
  e.preventDefault()
  e.stopPropagation()
  const inside = e.dataTransfer.getData(clipType)
  if (inside) {
    const asset = assets.find((a) => a.id === inside)
    if (target && asset) addClip(asset, target)
  } else void importFiles([...e.dataTransfer.files], target)
}
export function Library() {
  const project = useEditor((s) => s.history.project)
  const input = useRef<HTMLInputElement>(null)
  const relink = useRef<Asset | undefined>(undefined)
  const [query, filter] = useState(''),
    [list, view] = useState(false),
    [over, hover] = useState(false)
  const assets = project.assets.filter((a) => a.name.toLowerCase().includes(query.trim().toLowerCase()))
  function choose(asset?: Asset) {
    relink.current = asset
    input.current!.multiple = !asset
    input.current!.click()
  }
  return (
    <section
      className={'panel library ' + (over ? 'over' : '')}
      onDrop={(e) => {
        hover(false)
        drop(e, project.assets)
      }}
      onDragOver={(e) => {
        e.preventDefault()
        hover(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) hover(false)
      }}
    >
      <header className="panel-head">
        <h2>
          <FolderOpen />
          Media <span className="count">{project.assets.length}</span>
        </h2>
        <Button variant="subtle" size="sm" onClick={() => choose()}>
          <Plus />
          Import
        </Button>
      </header>
      <input
        aria-label="Import media files"
        hidden
        type="file"
        ref={input}
        multiple
        accept={`video/mp4,video/webm,video/quicktime,.mov,.mp4,.webm,.m4v,audio/*,image/png,image/jpeg,image/webp,image/gif,image/avif,.cube,.mp3,.wav,.m4a,.aac,.ogg,.flac,${subtitleFormats}`}
        onChange={(e) => {
          void importFiles([...(e.target.files ?? [])], undefined, relink.current)
          e.target.value = ''
        }}
      />
      <div className="bin-tools flex items-center gap-1">
        <label className="search flex items-center gap-2">
          <Search />
          <input
            type="search"
            placeholder="Search media"
            aria-label="Search media"
            value={query}
            onChange={(e) => filter(e.target.value)}
          />
        </label>
        <Button title="Grid view" aria-pressed={!list} onClick={() => view(false)}>
          <LayoutGrid />
        </Button>
        <Button title="List view" aria-pressed={list} onClick={() => view(true)}>
          <List />
        </Button>
      </div>
      <div className="media-body scroll">
        {project.assets.length === 0 ? (
          <button className="drop-zone" onClick={() => choose()}>
            <span className="film-stack">
              <FileVideo2 />
              <Film />
              <i>
                <Upload />
              </i>
            </span>
            <strong>Drop media or subtitles here</strong>
            <span>
              or <b>browse files</b> to import
            </span>
            <small>MP4 · MOV · WebM · MP3 · WAV · PNG · JPG · SRT · VTT</small>
          </button>
        ) : assets.length === 0 ? (
          <p className="hint">No matching files</p>
        ) : (
          <div className={list ? 'media-list' : 'media-grid'}>
            {assets.map((a) => {
              const entry = media(a)
              return (
                <button
                  key={a.id}
                  className="asset"
                  draggable={!!entry}
                  aria-label={(entry ? 'Add to timeline · ' : 'Relink · ') + a.name}
                  title={entry ? 'Add ' + a.name + ' to timeline' : 'Relink ' + a.name}
                  onDragStart={(e) => e.dataTransfer.setData(clipType, a.id)}
                  onClick={() => (entry ? addClip(a) : choose(a))}
                >
                  <span className="poster">
                    {entry?.poster ? (
                      <img src={entry.poster} alt="" />
                    ) : a.kind === 'audio' ? (
                      <Music />
                    ) : a.kind === 'lut' ? (
                      <Palette />
                    ) : (
                      <FileVideo2 />
                    )}
                    {(a.kind === 'video' || a.kind === 'audio') && (
                      <small>{timecode(a.duration, project.canvas.fps).slice(3)}</small>
                    )}
                  </span>
                  <span className="asset-name truncate">{a.name}</span>
                  <span className="asset-add">{entry ? <Plus /> : <Link2 />}</span>
                </button>
              )
            })}
          </div>
        )}
      </div>
      <div className="panel-foot">
        <HardDrive />{' '}
        {project.assets.length ? 'Click or drag to add to timeline' : 'Media stays on this device'}
      </div>
    </section>
  )
}
