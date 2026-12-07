import { items, type Item } from './survival'

export function itemSpawner(icons:()=>ReadonlyMap<Item,string>, spawn:(item:Item)=>string) {
  const dialog=document.querySelector<HTMLDialogElement>('#item-spawner')!
  const list=dialog.querySelector<HTMLUListElement>('#spawn-items')!
  const result=dialog.querySelector<HTMLOutputElement>('#item-spawn-result')!

  function show() {
    if (!list.childElementCount) {
      const images=icons()
      for (const item of Object.keys(items) as Item[]) {
        const row=document.createElement('li'), img=document.createElement('img')
        const name=document.createElement('span'), button=document.createElement('button')
        img.alt=''; img.src=images.get(item)!
        name.textContent=items[item].name
        button.type='button'; button.textContent='刷'
        button.setAttribute('aria-label','刷'+items[item].name)
        button.addEventListener('click',()=>{ result.value=spawn(item) })
        row.append(img,name,button)
        list.append(row)
      }
    }
    result.value=''
    dialog.showModal()
  }
  return {dialog,show}
}
