import { useEffect, useMemo, useState } from 'react'
import { loadQuotes, searchQuotes, topicsOf, type Quote } from '../../engine/media/quotes'
import { addQuote, explain } from '../../stores/editor'
import { Dialog } from '../ui/dialog'
import { Button } from '../ui/button'

const page = 50
export function Quotes({ close }: { close: () => void }) {
  const [quotes, setQuotes] = useState<Quote[] | null>(null)
  const [error, fail] = useState('')
  const [text, search] = useState('')
  const [topic, pick] = useState('')
  const [shown, show] = useState(page)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let current = true
    loadQuotes().then(
      (list) => current && setQuotes(list),
      (e: unknown) => current && fail(explain(e)),
    )
    return () => {
      current = false
    }
  }, [attempt])
  const topics = useMemo(() => topicsOf(quotes ?? []), [quotes])
  const found = useMemo(() => searchQuotes(quotes ?? [], text, topic), [quotes, text, topic])
  return (
    <Dialog title="Add a quote" close={close}>
      {error && (
        <>
          <p role="alert">{error}</p>
          <Button
            size="md"
            variant="outline"
            onClick={() => {
              fail('')
              retry(attempt + 1)
            }}
          >
            Try again
          </Button>
        </>
      )}
      {!quotes && !error && <p className="hint">Downloading quotes…</p>}
      {quotes && (
        <>
          <div className="row quote-filter">
            <input
              aria-label="Search quotes"
              placeholder="Search words or author"
              value={text}
              onChange={(e) => {
                search(e.target.value)
                show(page)
              }}
            />
            <select
              aria-label="Topic"
              value={topic}
              onChange={(e) => {
                pick(e.target.value)
                show(page)
              }}
            >
              <option value="">All topics</option>
              {topics.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </div>
          <div className="quotes">
            {found.slice(0, shown).map((q) => (
              <button
                key={q.content}
                onClick={() => {
                  addQuote(q)
                  close()
                }}
              >
                {q.content}
                <small>{q.author}</small>
              </button>
            ))}
            {!found.length && <p className="hint">No quotes found.</p>}
            {found.length > shown && (
              <Button size="md" variant="outline" onClick={() => show(shown + page)}>
                Show more
              </Button>
            )}
          </div>
        </>
      )}
      <small>
        From the Quotable collection, downloaded from GitHub. Your video and project stay on this computer.
        Check who said a quote before you publish it.
      </small>
    </Dialog>
  )
}
