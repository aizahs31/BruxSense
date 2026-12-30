import { Capacitor } from '@capacitor/core'
import type { Batch } from './signal.ts'

export interface Session {
  id: string
  title: string
  source: 'Demo' | 'ESP32 simulation' | 'GPIO 32'
  start: number
  count: number
  interrupted: boolean
}

const database = new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open('signal-studio-v1', 1)
  req.onupgradeneeded = () => {
    req.result.createObjectStore('sessions', {keyPath:'id'})
    req.result.createObjectStore('chunks')
  }
  req.onsuccess = () => resolve(req.result)
  req.onerror = () => reject(req.error)
})

function complete(transaction: IDBTransaction) {
  return new Promise<void>((resolve,reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
}
const chunkRange = (id:string) => IDBKeyRange.bound([id,0],[id,Number.MAX_SAFE_INTEGER])

export async function listSessions(): Promise<Session[]> {
  const tx = (await database).transaction('sessions')
  const req = tx.objectStore('sessions').getAll()
  await complete(tx)
  return req.result.sort((a,b)=> b.start - a.start)
}

export async function readSession(id:string):Promise<Batch[]> {
  const tx = (await database).transaction('chunks')
  const req = tx.objectStore('chunks').getAll(chunkRange(id))
  await complete(tx)
  return req.result.flat()
}

export async function erase(session:Session) {
  const tx = (await database).transaction(['sessions','chunks'],'readwrite')
  tx.objectStore('sessions').delete(session.id)
  tx.objectStore('chunks').delete(chunkRange(session.id))
  await complete(tx)
}

// Metadata and its new samples commit together, so even a force-closed
// recording can be recovered up to the last checkpoint.
export async function save(session:Session, batches:Batch[] = []) {
  const tx = (await database).transaction(['sessions','chunks'],'readwrite')
  tx.objectStore('sessions').put(session)
  if (batches.length) tx.objectStore('chunks').put(batches,[session.id,session.count-batches.length])
  await complete(tx)
}

export async function exportCSV(name:string, parts:Iterable<string>) {
  if (!Capacitor.isNativePlatform()) {
    const link = document.createElement('a')
    link.download = name
    link.href = URL.createObjectURL(new Blob(Array.from(parts), { type:'text/csv;charset=utf-8' }))
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
    return
  }
  const [{Filesystem,Directory,Encoding},{Share}] = await Promise.all([
    import('@capacitor/filesystem'), import('@capacitor/share')
  ])
  const path = 'exports/' + name
  const directory = Directory.Cache
  const encoding = Encoding.UTF8
  // Send bounded chunks over the native bridge, even for 600,000 samples.
  let data='', uri=''
  async function flush() {
    if (!uri) uri=(await Filesystem.writeFile({path,directory,encoding,recursive:true,data})).uri
    else await Filesystem.appendFile({path,directory,encoding,data})
    data=''
  }
  for (const part of parts) {
    data+=part
    if (data.length >= 256*1024) await flush()
  }
  if (data) await flush()
  await Share.share({files:[uri], title:name, dialogTitle:'Save or share CSV'})
}

export async function clearExportCache() {
  if (!Capacitor.isNativePlatform()) return
  const {Filesystem, Directory} = await import('@capacitor/filesystem')
  await Filesystem.rmdir({path:'exports', directory:Directory.Cache, recursive:true}).catch(()=>{})
}
