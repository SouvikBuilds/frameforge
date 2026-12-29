// Downloaded model files. Browsers have no Cache storage on file pages, so they are kept in IndexedDB.
const open = () =>
  new Promise<IDBDatabase>((done, fail) => {
    const request = indexedDB.open('frameforge-models', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('files')
    request.onsuccess = () => done(request.result)
    request.onerror = () => fail(request.error ?? Error('Model storage unavailable'))
  })
async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await open()
  try {
    return await new Promise<T>((done, fail) => {
      const transaction = db.transaction('files', mode)
      const request = action(transaction.objectStore('files'))
      transaction.oncomplete = () => done(request.result)
      transaction.onabort = () => fail(transaction.error ?? Error('Model storage failed'))
    })
  } finally {
    db.close()
  }
}
export const readModelFile = (key: string) =>
  run<ArrayBuffer | undefined>('readonly', (store) => store.get(key) as IDBRequest<ArrayBuffer | undefined>)
export const writeModelFile = (key: string, data: ArrayBuffer) =>
  run('readwrite', (store) => store.put(data, key))
export const storedModelFiles = () => run('readonly', (store) => store.getAllKeys())
export const deleteModels = () => run('readwrite', (store) => store.clear())
