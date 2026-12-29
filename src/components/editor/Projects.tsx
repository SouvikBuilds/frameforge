import { useState, useEffect, useRef } from 'react'
import { FolderOpen, Trash2, FileUp } from 'lucide-react'
import { newProject, type Project } from '../../types/project'
import { deleteProject, listProjects } from '../../storage/local'
import { switchProject, importProject, useEditor, explain } from '../../stores/editor'
import { Dialog } from '../ui/dialog'
import { Button } from '../ui/button'

type Props = { close: () => void }
export function Projects({ close }: Props) {
  const [projects, display] = useState<Project[]>([]),
    [error, fail] = useState('')
  const [confirm, ask] = useState<string | null>(null)
  const id = useEditor((s) => s.history.project.id)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    void listProjects()
      .then(({ projects, unreadable }) => {
        display(projects)
        if (unreadable)
          fail(unreadable + ' saved project(s) cannot be read by this version. They were left unchanged.')
      })
      .catch((e) => fail(explain(e)))
  }, [])
  return (
    <Dialog title="Open project" close={close}>
      <Button size="md" variant="outline" onClick={() => input.current?.click()}>
        <FileUp />
        Open project JSON
      </Button>
      <input
        ref={input}
        type="file"
        accept=".json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) {
            void importProject(file)
            close()
          }
        }}
      />
      <h3>Saved in this browser</h3>
      {projects.length === 0 && <p className="hint">No local projects yet.</p>}
      {projects.map((p) => (
        <div className="row project-entry" key={p.id}>
          <button
            className="row min-w-0 grow"
            disabled={id === p.id}
            onClick={() => {
              void switchProject(p)
              close()
            }}
          >
            <FolderOpen />
            <span className="truncate">
              {p.name}
              {p.id === id ? ' (open)' : ''}
            </span>
          </button>
          {p.id !== id &&
            (confirm !== p.id ? (
              <Button title={'Delete ' + p.name} onClick={() => ask(p.id)}>
                <Trash2 />
              </Button>
            ) : (
              <Button
                size="sm"
                className="danger"
                onClick={() => {
                  void deleteProject(p.id)
                    .then(() => display(projects.filter((item) => item.id !== p.id)))
                    .catch((e) => fail(explain(e)))
                }}
              >
                Delete project &amp; unused media
              </Button>
            ))}
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
    </Dialog>
  )
}
export function Create({ close }: Props) {
  const [name, setName] = useState('Untitled project')
  return (
    <Dialog title="New project" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim()) {
            void switchProject(newProject(name.trim()))
            close()
          }
        }}
      >
        <label>
          Project name
          <input
            autoFocus
            onFocus={(e) => e.target.select()}
            value={name}
            maxLength={100}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div className="actions">
          <Button size="md" onClick={close}>
            Cancel
          </Button>
          <Button size="md" type="submit" variant="default" disabled={!name.trim()}>
            Create project
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
