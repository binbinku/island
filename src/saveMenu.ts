import type { GameMode, Snapshot } from './saveData'
import type { SaveHooks } from './exploration'
import { readSlots, saveError, slotName, slots, writeSlot, type Slot, type SlotEntry } from './saveStore'

type Game = {snapshot:()=>Snapshot; begin:()=>void; resetYard?:()=>void}
type Start = (hooks:SaveHooks, state?:Snapshot, mode?:GameMode)=>Promise<Game>
type PendingLoad = {slot:Slot; revision:string; mainRevision:string|null}
const element = <T extends HTMLElement=HTMLElement>(id:string)=>document.querySelector<T>('#'+id)!
const dateFormat=new Intl.DateTimeFormat('zh-CN',{dateStyle:'medium',timeStyle:'medium'})

function confirmAction(title:string,message:string) {
  const dialog=element<HTMLDialogElement>('save-confirm')
  element('confirm-title').textContent=title
  element('confirm-message').textContent=message
  dialog.showModal()
  return new Promise<boolean>(resolve=>{
    const finish=(accept:boolean)=>{dialog.close();resolve(accept)}
    dialog.querySelector('form')!.onsubmit=e=>{
      e.preventDefault()
      finish((e.submitter as HTMLButtonElement)?.value==='accept')
    }
    dialog.oncancel=e=>{e.preventDefault();finish(false)}
  })
}

export function saveMenu(start:Start, failed:(message:string)=>void) {
  const picker=element<HTMLDialogElement>('save-picker'), pause=element<HTMLDialogElement>('pause-menu')
  const front=element('front-menu'), frontStatus=element('front-status'), pauseStatus=element('pause-save-status')
  const fresh=element<HTMLButtonElement>('start-game'), resume=element<HTMLButtonElement>('continue-game')
  const slotList=element('save-slots'), pickerStatus=element('picker-status')
  const toast=element('game-save-status')
  let game:Game|undefined, mainRevision:string|null|undefined, playSeconds=0
  let leaving=false, starting=false, picking=false, pickerGeneration=0
  let activeMode:GameMode='survival'
  let writes=Promise.resolve()

  function status(message:string) {
    pauseStatus.textContent=message
    toast.textContent=message
    toast.hidden=!message || pause.open
  }
  // Capture at the point of the save, then commit main writes in capture order.
  function saveMain(confirmed?:SlotEntry) {
    const state=game!.snapshot()
    const next=writes.then(async()=>{
      const expected=confirmed ? confirmed.revision : mainRevision
      if (expected===undefined) throw new Error('请先在保存菜单中选择主存档。')
      mainRevision=await writeSlot(activeMode==='yard'?'yard':'main',expected,state)
    })
    writes=next.catch(()=>{})
    return next
  }
  function checkpoint() {
    if (!game || leaving || mainRevision===undefined) return
    saveMain().then(()=>status(''),error=>status(saveError(error)))
  }
  const hooks:SaveHooks={checkpoint,played(seconds) {
    playSeconds+=seconds
    if (playSeconds>=30) {playSeconds%=30;checkpoint()}
  }}
  window.addEventListener('pagehide',checkpoint)

  async function launch(expected:string|null|undefined, state?:Snapshot, promote=true, mode:GameMode='survival') {
    starting=true
    if (picker.open) picker.close()
    front.hidden=true
    try {
      activeMode=mode
      const next=await start(hooks,state,mode)
      // Only publish a new main after the world, physics and first frame all restored.
      const migrated=mode==='survival' && state && !state.homesteads
      if ((promote || migrated) && expected!==undefined) expected=await writeSlot(mode==='yard'?'yard':'main',expected,next.snapshot())
      mainRevision=expected
      game=next
      next.begin()
      starting=false
      if (expected===undefined) status('浏览器存储暂不可用，本次游戏尚未保存。')
    } catch(error) {
      game=undefined
      console.error('载入海岛失败',error)
      const message=error instanceof DOMException ? saveError(error) : error instanceof Error ? error.message : ''
      failed('载入失败。'+message)
    }
  }

  async function load(slot:Slot, entries:Map<Slot,SlotEntry>, ownsMain=false) {
    const entry=entries.get(slot)!, main=entries.get('main')!
    if (!entry.record) throw new Error(entry.issue ?? '这个槽位还没有存档。')
    if (slot!=='main' && main.revision!==null &&
        !await confirmAction('读取'+slotName(slot),'读取成功后，这份进度将替换主存档。手动槽位将保留。')) return
    if (!game) {await launch(main.revision,entry.record.state,slot!=='main');return}
    // Each page owns one Three.js scene and one physics world. Pass only the
    // selection across reload; never use an intermediate write to the main slot.
    leaving=true
    await writes
    // A background checkpoint may have advanced our own main while the picker was open.
    const expectedMain=ownsMain ? mainRevision ?? main.revision : main.revision
    const pending:PendingLoad={slot,revision:slot==='main' ? expectedMain! : entry.record.revision,mainRevision:expectedMain}
    try {
      history.replaceState({...history.state,motuLoad:pending},'')
      location.reload()
    } catch(error) {leaving=false;throw error}
  }

  async function pick(mode:'save'|'load') {
    if (activeMode==='yard' || picker.open || starting || leaving) return
    const generation=++pickerGeneration
    element('save-title').textContent=mode==='save'?'保存游戏':'读取存档'
    slotList.replaceChildren()
    pickerStatus.textContent='正在读取槽位…'
    picker.showModal()
    try {
      await writes
      const entries=await readSlots()
      const ownsMain=entries.get('main')!.revision===mainRevision
      if (!picker.open || generation!==pickerGeneration) return
      pickerStatus.textContent=''
      for (const slot of slots) {
        const entry=entries.get(slot)!
        const button=document.createElement('button'), title=document.createElement('strong'), detail=document.createElement('small')
        button.type='button';button.className='save-slot';button.dataset.slot=slot
        title.textContent=slotName(slot)
        detail.textContent=entry.record ? entry.record.state.location+' · '+dateFormat.format(entry.record.savedAt) : entry.issue ?? '空槽位'
        button.disabled=mode==='load' && !entry.record
        button.append(title,detail);slotList.append(button)
        button.onclick=async()=>{
          if (picking || leaving) return
          picking=true
          try {
            if (mode==='load') {await load(slot,entries,ownsMain);return}
            if (entry.revision!==null && (slot!=='main' || !ownsMain) &&
                !await confirmAction('覆盖'+slotName(slot),'保存后，当前进度将替换这个位置的旧存档。')) return
            if (slot==='main') await saveMain(ownsMain ? undefined : entry)
            else await writeSlot(slot,entry.revision,game!.snapshot())
            picker.close()
            status('已保存到'+slotName(slot)+'。')
          } catch(error) {pickerStatus.textContent=saveError(error)}
          finally {picking=false}
        }
      }
    } catch(error) {pickerStatus.textContent=saveError(error)}
  }
  element('close-saves').onclick=()=>{if(!picking && !leaving)picker.close()}
  picker.addEventListener('cancel',e=>{if(picking || leaving)e.preventDefault()})
  element('front-load').onclick=()=>pick('load')
  element('game-load').onclick=()=>pick('load')
  element('game-save').onclick=()=>pick('save')
  element('back-menu').onclick=async()=>{
    if (leaving || !game) return
    leaving=true
    try {
      if (mainRevision!==undefined) {
        pause.inert=true
        await saveMain()
      }
      else if (!await confirmAction('返回主菜单','当前进度尚未保存。确定离开吗？')) {leaving=false;return}
      location.reload()
    } catch(error) {pause.inert=false;leaving=false;status(saveError(error))}
  }

  element('start-yard').onclick=async()=>{
    if (starting) return
    starting=true
    let entry:SlotEntry|undefined
    try {entry=(await readSlots()).get('yard')} catch(error) {frontStatus.textContent=saveError(error)}
    if(entry?.issue && !await confirmAction('重置测试存档',entry.issue+'。是否重新创建建造测试场？')){
      starting=false;frontStatus.textContent=entry.issue;return
    }
    await launch(entry?.revision,entry?.record?.state,!entry?.record,'yard')
  }
  element('reset-yard').onclick=async()=>{
    if (activeMode!=='yard' || !game?.resetYard || leaving || picking) return
    picking=true
    try {
      if(!await confirmAction('清空测试场','删除测试场里的所有构件，并回到起点？'))return
      game.resetYard()
      if(mainRevision!==undefined)await saveMain()
      status('测试场已清空。')
    } catch(error){status(saveError(error))}
    finally {picking=false}
  }
  fresh.onclick=async()=>{
    if (starting) return
    starting=true
    let main:SlotEntry|undefined
    try {main=(await readSlots()).get('main')} catch(error) {frontStatus.textContent=saveError(error)}
    if (main && main.revision!==null && !await confirmAction('开始新游戏','新局将替换主存档。需要保留旧进度时，可先继续游戏并存入手动槽位。')) {
      starting=false;return
    }
    await launch(main?.revision)
  }
  resume.onclick=async()=>{
    if (starting) return
    starting=true
    try {await load('main',await readSlots())}
    catch(error) {starting=false;frontStatus.textContent=saveError(error)}
  }

  async function initialize() {
    const pending:PendingLoad|undefined=history.state?.motuLoad
    if (pending) history.replaceState({...history.state,motuLoad:null},'')
    front.inert=true
    try {
      const entries=await readSlots(), main=entries.get('main')!
      resume.hidden=!main.record
      fresh.className=main.record?'menu-action':'primary-action'
      frontStatus.textContent=main.issue ?? ''
      if (pending) {
        const entry=entries.get(pending.slot)
        if (!entry?.record || entry.revision!==pending.revision || main.revision!==pending.mainRevision)
          throw new Error('存档已更改，请重新选择要读取的槽位。')
        await launch(main.revision,entry.record.state,pending.slot!=='main')
      }
    } catch(error) {frontStatus.textContent=saveError(error)}
    finally {front.inert=false}
    if (!front.hidden) (resume.hidden?fresh:resume).focus({preventScroll:true})
  }
  void initialize()
}
