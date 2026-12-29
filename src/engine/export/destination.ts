import { BufferTarget, StreamTarget } from 'mediabunny'

const memoryLimit = 192 * 1024 * 1024
/** Where a new file is written: memory for a small one, browser storage for a large one. */
export async function destination(temp: string, estimate: number) {
  let handle: FileSystemFileHandle | undefined
  let stream: FileSystemWritableFileStream | undefined
  try {
    // A short export fits in the bounded buffer. For larger files write progressively.
    if (estimate > 8 * 1024 * 1024) {
      const root = await navigator.storage.getDirectory()
      handle = await root.getFileHandle(temp, { create: true })
      stream = await handle.createWritable()
    }
  } catch {
    if (estimate > memoryLimit)
      throw Error('This needs browser file storage. Free storage or reduce the duration and bitrate.')
  }
  if (handle && stream) {
    const writer = stream
    const target = new StreamTarget(
      new WritableStream({
        write: (chunk) => writer.write(chunk),
        close: () => writer.close(),
        abort: () => writer.abort(),
      }),
      { chunked: true, chunkSize: 2 ** 20 },
    )
    return { target, read: () => handle.getFile() }
  }
  // Kept as bytes, because Safari cannot reopen a worker's own Blob when the editor was opened as a file.
  const target = new BufferTarget()
  target.on('write', ({ end }) => {
    if (end > memoryLimit)
      throw Error('Memory export limit reached. Use a shorter sequence or enable local file storage.')
  })
  return { target, read: () => target.buffer! }
}
