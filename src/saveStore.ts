import { validRecord, type SaveRecord, type Snapshot } from './saveData'

export const slots = ['main','1','2','3','4'] as const
export type Slot = typeof slots[number] | 'yard'
export const slotName = (slot:Slot) => slot==='yard' ? '建造测试场' : slot==='main' ? '主存档' : '槽位 '+slot
export type SlotEntry = {revision:string|null; record?:SaveRecord; issue?:string}
let connection: Promise<IDBDatabase> | undefined

function database() {
  if (!connection) {
    connection = new Promise<IDBDatabase>((resolve,reject)=>{
      const request = indexedDB.open('motu-island-saves',1)
      let blocked=false
      request.onupgradeneeded = () => request.result.createObjectStore('slots')
      request.onerror = () => reject(request.error)
      request.onblocked = () => {blocked=true;reject(new Error('请关闭其他打开游戏的标签页，再重试。'))}
      request.onsuccess = () => {
        const db=request.result
        if (blocked) {db.close();return}
        db.onclose=()=>{connection=undefined}
        db.onversionchange=()=>{db.close();connection=undefined}
        resolve(db)
      }
    }).catch(error=>{connection=undefined;throw error})
  }
  return connection
}

function revision(value:unknown) {
  if (value===undefined) return null
  if (typeof value==='object' && value!==null && 'revision' in value && typeof value.revision==='string') return value.revision
  return 'unversioned'
}

export async function readSlots() {
  const db=await database()
  const tx=db.transaction('slots','readonly')
  const entries=new Map<Slot,SlotEntry>()
  for (const slot of [...slots,'yard'] as const) {
    const req=tx.objectStore('slots').get(slot)
    req.onsuccess=()=>{
      const value:unknown=req.result
      const entry:SlotEntry={revision:revision(value)}
      if (validRecord(value) && (value.state.mode==='yard')===(slot==='yard')) entry.record=value
      else if (value!==undefined) entry.issue='存档损坏或版本不兼容'
      entries.set(slot,entry)
    }
  }
  await completed(tx)
  return entries
}

function completed(tx:IDBTransaction) {
  return new Promise<void>((resolve,reject)=>{
    tx.oncomplete=()=>resolve()
    tx.onabort=()=>reject(tx.error ?? new Error('存档事务已中止。'))
  })
}

// Compare and write in one transaction so an old tab cannot silently replace a newer save.
export async function writeSlot(slot:Slot, expected:string|null, state:Snapshot) {
  const record:SaveRecord={version:1,savedAt:Date.now(),revision:crypto.getRandomValues(new Uint32Array(4)).join('-'),state}
  if ((state.mode==='yard')!==(slot==='yard') || !validRecord(record)) throw new Error('当前进度无法保存，原存档已保留。')
  const db=await database()
  const tx=db.transaction('slots','readwrite')
  const store=tx.objectStore('slots'), req=store.get(slot)
  let conflict=false
  req.onsuccess=()=>{
    conflict=revision(req.result)!==expected
    if (!conflict) store.put(record,slot)
  }
  await completed(tx)
  if (conflict && slot==='yard') throw new Error('测试场已在其他标签页更新，请刷新页面后重新进入建造模式。')
  if (conflict) throw new Error(slotName(slot)+'已在另一处更新，请重新读取或保存到其他槽位。')
  return record.revision
}

export function saveError(error:unknown) {
  if (error instanceof DOMException && error.name==='QuotaExceededError') return '浏览器存储空间不足，原存档已保留。'
  if (error instanceof Error && /[\u3400-\u9fff]/.test(error.message)) return error.message
  return '无法访问浏览器存档，请检查此网站的存储权限后重试。'
}
