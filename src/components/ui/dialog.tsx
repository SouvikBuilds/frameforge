import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button } from './button'
export function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <header className="panel-head">
        <h2>{title}</h2>
        <Button title="Close" onClick={close}>
          <X />
        </Button>
      </header>
      <div className="dialog-body">{children}</div>
    </dialog>
  )
}
