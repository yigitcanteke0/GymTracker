/**
 * IndexedDB üstünde iki depo: `kv` (verinin son hali) ve `queue` (gönderilmeyi
 * bekleyen değişiklikler). İşlemler sırayla çalışır; IndexedDB kapalıysa
 * uygulama yalnızca bellekle devam eder.
 */
let opening: Promise<IDBDatabase | null> | null = null
let chain: Promise<unknown> = Promise.resolve()

function open(): Promise<IDBDatabase | null> {
  return (opening ??= new Promise(resolve => {
    try {
      const req = indexedDB.open('gymtracker', 1)
      req.onupgradeneeded = () => {
        req.result.createObjectStore('kv')
        req.result.createObjectStore('queue', { keyPath: 'key' })
      }
      req.onsuccess = () => {
        // iOS arka planda bağlantıyı kapatabilir; sonraki işlem yeniden açar
        req.result.onclose = () => (opening = null)
        resolve(req.result)
      }
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  }))
}

type Work<T> = (kv: IDBObjectStore, queue: IDBObjectStore) => IDBRequest<T> | void

export function tx<T = void>(mode: IDBTransactionMode, work: Work<T>): Promise<T | undefined> {
  const run = async (retry = true): Promise<T | undefined> => {
    const db = await open()
    if (!db) return undefined
    try {
      return await new Promise<T | undefined>((resolve, reject) => {
        const t = db.transaction(['kv', 'queue'], mode)
        const req = work(t.objectStore('kv'), t.objectStore('queue'))
        t.oncomplete = () => resolve(req ? req.result : undefined)
        t.onabort = t.onerror = () => reject(t.error)
      })
    } catch (err) {
      opening = null
      if (retry) return run(false)
      console.error('Yerel kayıt başarısız', err)
      return undefined
    }
  }
  const next = chain.then(() => run())
  chain = next
  return next
}
