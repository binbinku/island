import { Furnace, furnaceSlots, smeltSeconds } from './furnaces'
import { bagSize, beltSize, craftMaterials, isStorage, items, recipes, storageTypes, vitalNames, SurvivalInventory, type Item, type Craftable, type Vital } from './survival'
import { transferStorage, type StorageWorld, type Container } from './storage'
import { grades } from './constructionRules'
import { inventoryPreview } from './inventoryPreview'
import './survivalHud.css'

const glyphs: Record<Vital,string> = {
  health: 'M8.5 3h5v5.5H19v5h-5.5V19h-5v-5.5H3v-5h5.5z',
  water: 'M11 2c-1.2 2.6-6.7 8.2-6.7 12a6.7 6.7 0 0 0 13.4 0c0-3.8-5.5-9.4-6.7-12z',
  food: 'M13 1.8c2.1 2.2 1.9 4.3.1 6.2-1.9-2-2-4.1-.1-6.2zM7 5.5c3.1.2 4.9 2.1 5.2 5.3C9 10.7 7.4 8.8 7 5.5zm10.6 2.2c-.5 3.1-2.3 4.8-5.5 5 .3-3.1 2.2-4.9 5.5-5zm-12.5 3c3.4.1 5.5 1.9 6 5.2-3.2-.1-5.4-2-6-5.2zm10.8 2.2c-.5 3.3-2.6 5-5.9 5.1.6-3.3 2.5-4.9 5.9-5.1zM8.2 20.8l3.1-5.5 1.1.7-3 5.4z',
}

export function inventoryHud(state: SurvivalInventory, equip: (item: Item | null)=>void,
  tickFurnaces:()=>void, stow:(furnace:Furnace)=>boolean, storage:StorageWorld, yard:boolean, stowBox:(box:Container)=>void) {
  const dialog=document.querySelector<HTMLDialogElement>('#backpack')!
  const hud=document.querySelector<HTMLElement>('#survival-hud')!
  const home=document.querySelector<HTMLElement>('#hud-home')!
  const bag=document.querySelector<HTMLElement>('#bag-slots')!
  const belt=document.querySelector<HTMLElement>('#quick-slots')!
  const capacity=document.querySelector<HTMLElement>('#bag-capacity')!
  const canvas=document.querySelector<HTMLCanvasElement>('#avatar-preview')!
  const tabs=[...dialog.querySelectorAll<HTMLButtonElement>('[role=tab]')]
  const panel=dialog.querySelector<HTMLElement>('#bag-panel')!
  const detail=dialog.querySelector<HTMLElement>('#craft-detail')!
  const sidebar=dialog.querySelector<HTMLElement>('#craft-page')!
  const furnacePage=dialog.querySelector<HTMLElement>('#furnace-page')!
  const furnaceGrid=furnacePage.querySelector<HTMLElement>('#furnace-slots')!
  const progress=furnacePage.querySelector<HTMLProgressElement>('#smelt-progress')!
  const furnaceStatus=furnacePage.querySelector<HTMLOutputElement>('#furnace-status')!
  const toggle=furnacePage.querySelector<HTMLButtonElement>('#furnace-toggle')!
  const collect=furnacePage.querySelector<HTMLButtonElement>('#furnace-stow')!
  const furnaceStart=bagSize+beltSize
  const storageStart=furnaceStart+furnaceSlots.length
  const storagePage=dialog.querySelector<HTMLElement>('#storage-page')!
  const storageGrid=storagePage.querySelector<HTMLElement>('#storage-slots')!
  const storageTitle=storagePage.querySelector<HTMLElement>('#storage-title')!
  const storageCapacity=storagePage.querySelector<HTMLElement>('#storage-capacity')!
  const territory=storagePage.querySelector<HTMLElement>('#storage-territory')!
  const feedback=storagePage.querySelector<HTMLOutputElement>('#storage-feedback')!
  const pack=storagePage.querySelector<HTMLButtonElement>('#storage-stow')!
  let container:Container|undefined
  const claim=storagePage.querySelector<HTMLButtonElement>('#storage-claim')!
  claim.onclick=()=>{
    if(container && storage.claim(container)){feedback.value='基地已认领，可以使用图纸扩建';refresh()}
  }
  pack.onclick=()=>{if(container)stowBox(container)}
  let furnace:Furnace|undefined
  const recipeList=sidebar.querySelector<HTMLElement>('#recipes')!
  const craftResult=detail.querySelector<HTMLElement>('#craft-result')!
  const craftButton=detail.querySelector<HTMLButtonElement>('#craft-item')!
  const title=detail.querySelector<HTMLElement>('#recipe-name')!
  const purpose=detail.querySelector<HTMLElement>('#recipe-purpose')!
  const recipeIcon=detail.querySelector<HTMLImageElement>('#recipe-icon')!
  let selectedRecipe:Craftable='stoneAxe', craftMessage=''
  const costs=craftMaterials.map(material=>{
    const label=document.createElement('span')
    detail.querySelector('.ingredients')!.append(label)
    return {material,label}
  })
  const cards=(Object.keys(recipes) as Craftable[]).map(tool=>{
    const button=document.createElement('button'),img=document.createElement('img')
    button.type='button'; button.className='recipe-choice'; img.alt=''
    button.append(img,document.createTextNode(items[tool].name))
    button.addEventListener('click',()=>{
      selectedRecipe=tool; craftMessage=''; refresh()
    })
    recipeList.append(button)
    return {tool,button,img}
  })
  craftButton.addEventListener('click',()=>{
    cancelDrag(); picked=undefined
    craftMessage=state.craft(selectedRecipe,yard && isStorage(selectedRecipe))
    refresh()
  })
  const vitals=document.querySelector<HTMLElement>('#vitals')!
  const bars=(Object.keys(vitalNames) as Vital[]).map(vital=>{
    const row=document.createElement('div')
    row.className='vital '+vital
    row.innerHTML='<svg aria-hidden="true" viewBox="0 0 22 22"><path d="'+glyphs[vital]+'"/></svg>'+
      '<span>'+vitalNames[vital]+'</span><strong></strong><progress max="100" aria-label="'+vitalNames[vital]+'"></progress>'
    vitals.append(row)
    return {vital,number:row.querySelector('strong')!,bar:row.querySelector('progress')!}
  })
  const slots=Array.from({length:storageStart+Math.max(...Object.values(storageTypes).map(s=>s.capacity))},(_,index)=>{
    const button=document.createElement('button')
    button.type='button'
    button.className='item-slot'
    button.dataset.slot=String(index)
    button.tabIndex=-1
    if (index>=bagSize && index<furnaceStart) {
      const key=document.createElement('span')
      key.className='slot-key'; key.textContent=String(index-bagSize+1)
      button.append(key)
    }
    const img=document.createElement('img'), name=document.createElement('span'), count=document.createElement('span')
    img.alt=''; img.draggable=false; img.hidden=true
    name.className='slot-name'; count.className='slot-count'
    button.append(img,name,count)
    const grid=index>=storageStart ? storageGrid : index>=furnaceStart ? furnaceGrid : index<bagSize ? bag : belt
    grid.append(button)
    return {button,img,name,count}
  })
  let preview: ReturnType<typeof inventoryPreview> | undefined
  function getPreview() { return preview ??= inventoryPreview(canvas) }
  let picked: number | undefined
  let shownCounts=[-1,-1,-1], shownBurning=false
  function contents(index:number) {
    if (index<furnaceStart) return state.slots[index]
    if (index>=storageStart) return container?.state.slots[index-storageStart]
    const item=furnaceSlots[index-furnaceStart]
    const count=furnace?.state[item] ?? 0
    return count ? {item,count} : null
  }
  function refreshFurnace(progressOnly=false) {
    if (!furnace || furnacePage.hidden) return
    const s=furnace.state
    progress.value=s.elapsed
    const status=s.burning ? '烧制中 · '+Math.ceil(smeltSeconds-s.elapsed)+' 秒' :
      !s.metalOre ? '等待金属矿石' : !s.wood ? '等待木头' : '可以点火'
    if (furnaceStatus.value!==status) furnaceStatus.value=status
    if (progressOnly && s.burning===shownBurning && furnaceSlots.every((k,i)=>shownCounts[i]===s[k])) return
    shownCounts=furnaceSlots.map(k=>s[k]);shownBurning=s.burning
    toggle.textContent=s.burning?'熄火':'点火'
    toggle.disabled=!s.burning && (!s.wood || !s.metalOre)
    collect.hidden=s.public
    const full=!state.slots.slice(0,bagSize).includes(null)
    collect.disabled=s.burning || furnaceSlots.some(k=>s[k]>0) || full
    collect.title=full?'背包已满':collect.disabled?'熄火并清空炉膛后可收起':'收回背包'
    for(const [i,kind] of furnaceSlots.entries()) {
      const {button,img,name,count}=slots[furnaceStart+i], amount=s[kind]
      const title=items[kind].name
      name.textContent=title
      count.textContent='×'+amount
      const icon=preview?.icons.get(kind)
      img.hidden=!icon
      if(icon && img.getAttribute('src')!==icon) img.src=icon
      button.classList.toggle('filled',amount>0)
      button.classList.toggle('picked',picked===furnaceStart+i)
      button.setAttribute('aria-label','炉内'+title+' ×'+amount)
      button.title=kind==='metalFragments'?'取出金属碎片':'放入或取回'+title
      button.tabIndex=0
    }
  }
  toggle.onclick=()=>{tickFurnaces();furnace?.toggle();refreshFurnace()}
  collect.onclick=()=>{if(furnace && stow(furnace)) return;refreshFurnace()}
  function refresh(forcePreview=false) {
    for (const {vital,number,bar} of bars) {
      const value=state.vitals[vital]
      if (bar.value!==value || !number.textContent) {
        bar.value=value
        number.textContent=value+' / 100'
      }
    }
    let occupied=0
    slots.forEach(({button,img,name,count},index)=>{
      const inStorage=index>=storageStart,quick=index>=bagSize && index<furnaceStart
      if(inStorage){
        button.hidden=!container || index-storageStart>=container.state.slots.length
        if(button.hidden)return
      }else if(index>=furnaceStart)return
      const stack=contents(index)
      const label=inStorage?'容器格 '+(index-storageStart+1):quick?'快捷栏 '+(index-bagSize+1):'背包格 '+(index+1)
      const itemName=stack ? items[stack.item].name : ''
      button.setAttribute('aria-label',label+'，'+(stack ? itemName+' ×'+stack.count : '空'))
      button.title=stack ? itemName : label
      button.classList.toggle('equipped',quick && index-bagSize===state.selected)
      if (quick) button.setAttribute('aria-pressed',String(index-bagSize===state.selected))
      button.classList.toggle('picked',index===picked)
      button.classList.toggle('filled',!!stack)
      button.tabIndex=dialog.open ? 0 : -1
      const icon=stack && preview?.icons.get(stack.item)
      img.hidden=!icon
      if (icon && img.getAttribute('src')!==icon) img.src=icon
      name.textContent=itemName
      count.textContent=stack ? '×'+stack.count : ''
      if (index<bagSize && stack) occupied++
    })
    capacity.textContent=occupied+' / '+bagSize
    capacity.setAttribute('aria-label','已用 '+occupied+' 格，共 '+bagSize+' 格')
    if (dialog.open && !detail.hidden) {
      const free=yard && isStorage(selectedRecipe)
      const recipe=recipes[selectedRecipe], issue=state.craftIssue(selectedRecipe,free)
      title.textContent=items[selectedRecipe].name
      purpose.textContent=recipe.purpose
      craftButton.disabled=!!issue
      craftButton.textContent=free?'免费领取':'制作'
      craftButton.setAttribute('aria-label',craftButton.textContent+items[selectedRecipe].name)
      craftResult.textContent=craftMessage || issue
      craftButton.title=issue
      for (const {material,label} of costs) {
        const owned=state.count(material), needed=recipe[material] ?? 0
        label.hidden=free || !needed
        label.textContent=items[material].name+' '+owned+' / '+needed
        label.classList.toggle('missing',owned<needed)
        label.title='持有 '+owned+'，需要 '+needed
      }
      for (const {tool,button,img} of cards) {
        button.setAttribute('aria-pressed',String(tool===selectedRecipe))
        const icon=preview?.icons.get(tool)
        if (icon && img.getAttribute('src')!==icon) img.src=icon
        if (icon && tool===selectedRecipe && recipeIcon.getAttribute('src')!==icon) recipeIcon.src=icon
      }
    }
    refreshFurnace()
    if(container && !storagePage.hidden){
      const {kind,slots}=container.state,used=slots.filter(Boolean).length
      storageTitle.textContent=items[kind].name
      storageCapacity.textContent=used+' / '+slots.length
      const unclaimed=!!storage.unclaimed(container)
      claim.hidden=kind!=='cupboard' || !unclaimed
      pack.hidden=unclaimed
      territory.hidden=kind!=='cupboard'
      if(!territory.hidden){
        const {total,counts}=storage.territory(container)
        territory.textContent=(unclaimed?'无主基地':'我的领地')+' · '+total+' 个构件\n'+grades.map((g,i)=>g.name+' '+counts[i]).join('　')
      }
      pack.disabled=used>0 || occupied===bagSize
      pack.textContent='收起'+items[kind].name
      pack.title=used?'清空后可收起':occupied===bagSize?'背包已满':'收回背包'
      if(!feedback.value)feedback.value=unclaimed
        ? kind==='cupboard'?'认领后可扩建、升级和拆改':'可以取走箱中物资'
        : pack.disabled?pack.title:kind==='cupboard'?'可存入木头、石头和金属碎片':''
    }
    equip(state.equipped)
    if (dialog.open) preview?.render(state.equipped,forcePreview)
  }
  function select(index: number) {
    state.selected=index
    picked=undefined
    refresh()
  }
  function move(source:number,destination:number) {
    if(container && !storagePage.hidden){
      const logical=(i:number)=>i>=storageStart?i-furnaceSlots.length:i
      feedback.value=transferStorage(container.state,state,logical(source),logical(destination))
      return
    }
    if (source<furnaceStart && destination<furnaceStart) {state.move(source,destination);return}
    if (!furnace || furnacePage.hidden || (source>=furnaceStart && destination>=furnaceStart)) return
    tickFurnaces()
    const deposit=source<furnaceStart
    furnace.transfer(state,deposit?source:destination,furnaceSlots[(deposit?destination:source)-furnaceStart],deposit)
  }
  function activate(index: number) {
    if (picked!==undefined) {
      move(picked,index)
      picked=undefined
    } else {
      if (index>=bagSize && index<furnaceStart) state.selected=index-bagSize
      if (contents(index)) picked=index
    }
    refresh()
  }

  let drag: {id:number; source:number; x:number; y:number; ghost?:HTMLElement; target?:HTMLElement} | undefined
  function slotAt(target: EventTarget | null) {
    return target instanceof Element ? target.closest<HTMLButtonElement>('.item-slot') : null
  }
  function cancelDrag() {
    if (!drag) return
    drag.ghost?.remove()
    drag.target?.classList.remove('drop-target')
    slots[drag.source].button.classList.remove('drag-source')
    drag=undefined
  }
  function page(index:number) {
    cancelDrag(); picked=undefined; craftMessage=''
    tickFurnaces()
    furnacePage.hidden=!furnace || index!==0
    storagePage.hidden=!container || index!==0
    dialog.classList.toggle('storing',!storagePage.hidden)
    dialog.classList.toggle('crafting',index===1)
    detail.hidden=sidebar.hidden=index!==1
    panel.setAttribute('aria-labelledby',tabs[index].id)
    tabs.forEach((tab,i)=>{
      tab.setAttribute('aria-selected',String(i===index))
      tab.tabIndex=i===index ? 0 : -1
    })
    refresh()
  }
  tabs.forEach((tab,i)=>{
    tab.addEventListener('click',()=>page(i))
    tab.addEventListener('keydown',e=>{
      if (e.key==='ArrowRight' || e.key==='ArrowLeft') {
        e.preventDefault();page(1-i);tabs[1-i].focus()
      } else if (e.key==='ArrowDown') {
        e.preventDefault()
        if (i===0) slots[0].button.focus()
        else cards.find(card=>card.tool===selectedRecipe)?.button.focus()
      }
    })
  })
  recipeList.addEventListener('keydown',e=>{
    const i=cards.findIndex(card=>card.button===e.target)
    if (e.key==='ArrowLeft') {
      e.preventDefault()
      if (craftButton.disabled) slots[0].button.focus()
      else craftButton.focus()
    } else if (e.key==='ArrowUp' || e.key==='ArrowDown') {
      e.preventDefault()
      const next=cards[i+(e.key==='ArrowUp' ? -1 : 1)]
      if (next) {next.button.focus();next.button.click()}
      else tabs[1].focus()
    }
  })
  craftButton.addEventListener('keydown',e=>{
    if (e.key==='ArrowDown') {e.preventDefault();slots[0].button.focus()}
    if (e.key==='ArrowRight') {e.preventDefault();cards.find(c=>c.tool===selectedRecipe)?.button.focus()}
    if (e.key==='ArrowUp') {e.preventDefault();tabs[1].focus()}
  })
  dialog.addEventListener('pointerdown',e=>{
    const button=slotAt(e.target)
    if (!button || e.button!==0 || drag) return
    drag={id:e.pointerId,source:Number(button.dataset.slot),x:e.clientX,y:e.clientY}
    button.setPointerCapture(e.pointerId)
  })
  dialog.addEventListener('pointermove',e=>{
    if (!drag || drag.id!==e.pointerId || !contents(drag.source)) return
    if (!drag.ghost) {
      if (Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5) return
      const source=slots[drag.source].button
      drag.ghost=document.createElement('div')
      drag.ghost.className='drag-ghost'
      drag.ghost.append(slots[drag.source].img.cloneNode())
      dialog.append(drag.ghost)
      source.classList.add('drag-source')
      picked=undefined
      refresh()
    }
    drag.ghost.style.transform='translate('+e.clientX+'px,'+e.clientY+'px)'
    const target=slotAt(document.elementFromPoint(e.clientX,e.clientY))
    drag.target?.classList.remove('drop-target')
    drag.target=target ?? undefined
    target?.classList.add('drop-target')
  })
  dialog.addEventListener('pointerup',e=>{
    if (!drag || drag.id!==e.pointerId) return
    const {source,ghost}=drag
    const target=slotAt(document.elementFromPoint(e.clientX,e.clientY))
    cancelDrag()
    if (!target) return
    const destination=Number(target.dataset.slot)
    if (ghost) {move(source,destination);refresh()}
    else if (source===destination) activate(source)
  })
  dialog.addEventListener('pointercancel',cancelDrag)
  dialog.addEventListener('lostpointercapture',cancelDrag)
  dialog.addEventListener('click',e=>{
    const button=slotAt(e.target)
    if (button && e.detail===0) activate(Number(button.dataset.slot))
  })
  dialog.addEventListener('keydown',e=>{
    const button=slotAt(e.target)
    if (!button || !e.key.startsWith('Arrow')) return
    const offsets: Record<string,number>={ArrowLeft:-1,ArrowRight:1,ArrowUp:-6,ArrowDown:6}
    const index=Number(button.dataset.slot)
    if (!storagePage.hidden) {
      if(index<bagSize && index%6===5 && e.key==='ArrowRight'){
        slots[storageStart+Math.min(Math.floor(index/6)*6,container!.state.slots.length-6)].button.focus();e.preventDefault();return
      }
      if(index>=storageStart && (index-storageStart)%6===0 && e.key==='ArrowLeft'){
        slots[Math.min(Math.floor((index-storageStart)/6)*6+5,bagSize-1)].button.focus();e.preventDefault();return
      }
    }
    if (!furnacePage.hidden) {
      if(index>=furnaceStart && e.key==='ArrowLeft'){slots[5].button.focus();e.preventDefault();return}
      if(index<furnaceStart && index%6===5 && e.key==='ArrowRight'){slots[furnaceStart].button.focus();e.preventDefault();return}
      if(index>=furnaceStart && (e.key==='ArrowUp' || e.key==='ArrowDown')){
        const neighbor=index===storageStart-1 && e.key==='ArrowDown'?undefined:slots[index+(e.key==='ArrowUp'?-1:1)]
        const action=!toggle.disabled?toggle:!collect.hidden && !collect.disabled?collect:tabs[0]
        const next=index===furnaceStart && e.key==='ArrowUp'?tabs[0]:neighbor?.button ?? action
        next.focus()
        e.preventDefault();return
      }
    }
    const next=slots[index+offsets[e.key]]?.button
    if (next && !next.closest('[hidden]')) next.focus()
    else if (e.key==='ArrowUp') tabs[detail.hidden?0:1].focus()
    e.preventDefault()
  })
  for (const button of [toggle,collect]) button.addEventListener('keydown',e=>{
    if (e.key==='ArrowUp') (button===collect && !toggle.disabled?toggle:slots[furnaceStart+2].button).focus()
    else if (e.key==='ArrowDown' && !collect.hidden && !collect.disabled) collect.focus()
    else return
    e.preventDefault()
  })
  const resize=new ResizeObserver(()=>{if (dialog.open) preview?.render(state.equipped)})
  resize.observe(canvas)
  refresh()
  return {
    dialog,refresh,select,refreshFurnace,
    get furnaceOpen(){return dialog.open && !furnacePage.hidden},
    itemIcons:()=>getPreview().icons,
    show(station?:Furnace,box?:Container) {
      furnace=station
      container=box;feedback.value=''
      if(box)storage.setOpen(box,true)
      furnacePage.querySelector('h3')!.textContent=station?.state.public?'公共熔炉':'熔炉'
      dialog.append(hud)
      dialog.showModal()
      getPreview()
      page(0)
      refresh(true)
      tabs[0].focus({preventScroll:true})
    },
    close() {
      cancelDrag(); picked=undefined
      dialog.close()
      furnace=undefined;furnacePage.hidden=true
      if(container)storage.setOpen(container,false)
      container=undefined;storagePage.hidden=true;dialog.classList.remove('storing')
      home.append(hud)
      refresh()
    },
  }
}
