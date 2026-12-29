import type { ReadBytes } from '../decoder/input'

/**
 * Safari does not let a worker read files when the editor itself was opened as a file. The page still can, so
 * it reads the requested ranges for the worker.
 */
type Request = { call: number; id: string; start: number; end: number }
type Reply = { call: number; data: ArrayBuffer } | { call: number; error: string }

/** Page side. Close the returned port when the export ends. */
export function serveFiles(files: Record<string, File>) {
  const { port1, port2 } = new MessageChannel()
  port1.onmessage = async ({ data: { call, id, start, end } }: MessageEvent<Request>) => {
    try {
      const data = await files[id]!.slice(start, end).arrayBuffer()
      port1.postMessage({ call, data } satisfies Reply, [data])
    } catch (error) {
      port1.postMessage({ call, error: String(error) } satisfies Reply)
    }
  }
  return { page: port1, worker: port2 }
}
/** Worker side. Returns undefined when the worker can read the files itself. */
export async function relayFor(files: Record<string, File>, port: MessagePort) {
  try {
    await Promise.all(Object.values(files).map((file) => file.slice(0, 1).arrayBuffer()))
    return
  } catch {
    // Read through the page instead. A file that is really gone fails there too.
  }
  const waiting = new Map<number, { done: (data: Uint8Array) => void; fail: (error: Error) => void }>()
  let calls = 0
  port.onmessage = ({ data }: MessageEvent<Reply>) => {
    const request = waiting.get(data.call)
    waiting.delete(data.call)
    if ('data' in data) request?.done(new Uint8Array(data.data))
    else request?.fail(Error(data.error))
  }
  return (id: string): ReadBytes =>
    (start, end) =>
      new Promise((done, fail) => {
        const call = ++calls
        waiting.set(call, { done, fail })
        port.postMessage({ call, id, start, end } satisfies Request)
      })
}
