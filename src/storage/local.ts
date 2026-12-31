import { readProject, schemaVersion, versionOf, type Project } from '../types/project'

type Store = 'projects' | 'files' | 'settings' | 'posters'
let database: Promise<IDBDatabase> | undefined
function connect() {
  return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('frameforge-local', 1)
    request.onupgradeneeded = () => {
      for (const store of ['projects', 'files', 'settings', 'posters'])
        request.result.createObjectStore(store)
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  }))
}
async function read<T>(store: Store, key: string) {
  const db = await connect()
  return new Promise<T | undefined>((resolve, reject) => {
    const req = db.transaction(store).objectStore(store).get(key)
    req.onsuccess = () => resolve(req.result as T | undefined)
    req.onerror = () => reject(req.error)
  })
}
async function write(stores: Store[], action: (tx: IDBTransaction) => void) {
  const db = await connect()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(stores, 'readwrite')
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error ?? Error('Local write failed'))
    action(tx)
  })
}
async function rawProjects() {
  const db = await connect()
  return new Promise<unknown[]>((resolve, reject) => {
    const req = db.transaction('projects').objectStore('projects').getAll()
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
// One damaged or newer record must not hide the other projects.
export async function listProjects() {
  const projects: Project[] = []
  let unreadable = 0
  for (const raw of await rawProjects()) {
    try {
      projects.push(readProject(raw))
    } catch {
      unreadable++
    }
  }
  return { projects: projects.sort((a, b) => b.modified - a.modified), unreadable }
}
export async function lastProject() {
  const id = await read<string>('settings', 'last')
  const value = id && (await read<unknown>('projects', id))
  return value ? readProject(value) : null
}
const backupKey = (id: string, version = schemaVersion) => 'before-schema-' + version + ':' + id
const outdated = (value: unknown) => {
  try {
    return versionOf(value) < schemaVersion
  } catch {
    return false
  }
}
// The first save after a migration keeps the original record. Both writes share one transaction.
export const saveProject = (p: Project) =>
  write(['projects', 'settings'], (tx) => {
    const projects = tx.objectStore('projects'),
      settings = tx.objectStore('settings')
    const previous = projects.get(p.id)
    previous.onsuccess = () => {
      if (outdated(previous.result)) settings.put(previous.result, backupKey(p.id))
      projects.put(p, p.id)
      settings.put(p.id, 'last')
    }
  })
/** Storage key of the light copy of a file. */
export const lightKey = (key: string) => key + '-light'
async function mediaDir() {
  const root = await navigator.storage.getDirectory()
  return root.getDirectoryHandle('frameforge-media', { create: true })
}
export async function saveMedia(key: string, file: File, poster: Blob) {
  try {
    const dir = await mediaDir()
    const handle = await dir.getFileHandle(key, { create: true })
    const target = await handle.createWritable()
    await file.stream().pipeTo(target)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'QuotaExceededError') throw error
    await write(['files'], (tx) => {
      tx.objectStore('files').put(file, key)
    })
  }
  await write(['posters'], (tx) => {
    tx.objectStore('posters').put(poster, key)
  })
}
export async function removeMedia(key: string) {
  await write(['files', 'posters'], (tx) => {
    tx.objectStore('files').delete(key)
    tx.objectStore('posters').delete(key)
  })
  const dir = await mediaDir().catch(() => null)
  await dir?.removeEntry(key).catch(() => undefined)
}
export async function getMedia(key: string) {
  let file = await read<File>('files', key)
  if (!file) {
    try {
      file = await (await (await mediaDir()).getFileHandle(key)).getFile()
    } catch {
      return null
    }
  }
  return { file, poster: await read<Blob>('posters', key) }
}
// Reads media references without validation, so an unreadable project still protects its files.
function storageIds(value: unknown) {
  const assets = (value as { assets?: { storageId?: unknown }[] } | undefined)?.assets
  return Array.isArray(assets)
    ? assets.map((a) => a?.storageId).filter((key): key is string => typeof key === 'string')
    : []
}
export async function deleteProject(id: string) {
  const projects = await rawProjects()
  const idOf = (value: unknown) => (value as { id?: unknown } | undefined)?.id
  const retained = new Set(projects.filter((p) => idOf(p) !== id).flatMap(storageIds))
  const unused = projects
    .filter((p) => idOf(p) === id)
    .flatMap(storageIds)
    .filter((key) => !retained.has(key))
    .flatMap((key) => [key, lightKey(key)])
  await write(['projects', 'files', 'posters', 'settings'], (tx) => {
    tx.objectStore('projects').delete(id)
    // Backups exist since schema 2.
    for (let v = 2; v <= schemaVersion; v++) tx.objectStore('settings').delete(backupKey(id, v))
    for (const key of unused) {
      tx.objectStore('files').delete(key)
      tx.objectStore('posters').delete(key)
    }
  })
  const dir = await mediaDir().catch(() => null)
  for (const key of unused) await dir?.removeEntry(key).catch(() => undefined)
}

const outputPrefix = 'frameforge-output-'
const dayMs = 86_400_000
/** Exports write to a temporary file. After a day it can only be left over from a closed or crashed tab. */
export const isStaleOutput = (name: string, modified: number, now: number) =>
  name.startsWith(outputPrefix) && now - modified > dayMs
export const outputName = (id: string) => outputPrefix + id
export async function removeOutput(name: string) {
  const root = await navigator.storage?.getDirectory?.().catch(() => null)
  await root?.removeEntry(name).catch(() => undefined)
}
export async function removeStaleOutputs() {
  const root = await navigator.storage.getDirectory()
  for await (const [name, handle] of root.entries()) {
    if (handle.kind !== 'file' || !name.startsWith(outputPrefix)) continue
    const { lastModified } = await (handle as FileSystemFileHandle).getFile()
    if (isStaleOutput(name, lastModified, Date.now())) await root.removeEntry(name)
  }
}

/** The shelf is local to this browser. Applied effects also live inside clips. */
export const loadEffectPacks = () => read<unknown>('settings', 'effect-packs')
export const saveEffectPacks = (packs: import('../engine/media/plugins').EffectPack[]) =>
  write(['settings'], (tx) => {
    tx.objectStore('settings').put(packs, 'effect-packs')
  })
