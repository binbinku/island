import { buildCost, parts, type Part } from './constructionRules'
import type { ConstructionWorld } from './construction'
const shapes:Record<Part,string>={foundation:'▣',triangle:'▲',wall:'▥',frame:'Π',door:'▯',floor:'◇',wedge:'△',stairs:'◩'}
const actions={upgrade:'升级',repair:'修复',remove:'拆除'} as const
export function buildWheel(world:ConstructionWorld,closed:()=>void){
  const dialog=document.querySelector<HTMLDialogElement>('#build-wheel')!
  const title=dialog.querySelector('h2')!, choices=dialog.querySelector<HTMLElement>('.build-options')!
  const close=()=>{dialog.close();closed()}
  dialog.querySelector('button')!.onclick=close
  dialog.oncancel=e=>{e.preventDefault();close()}
  function show(hammer:boolean){
    choices.replaceChildren()
    title.textContent=hammer?'建筑锤':'建筑图纸'
    const entries=Object.entries(hammer?actions:parts)
    entries.forEach(([key,name],i)=>{
      const b=document.createElement('button'),mark=document.createElement('strong'),label=document.createElement('span')
      const angle=2*Math.PI*i/entries.length
      b.style.left=(50+35*Math.sin(angle))+'%';b.style.top=(50-36*Math.cos(angle))+'%'
      b.type='button';b.dataset.choice=key
      b.setAttribute('aria-pressed',String(key===(hammer?world.action:world.kind)))
      mark.textContent=hammer?['↑','＋','×'][i]:shapes[key as Part]
      label.textContent=name;b.append(mark,label)
      if(!hammer){const cost=document.createElement('small');cost.textContent=world.price(buildCost(key as Part));b.append(cost)}
      b.onclick=()=>{if(hammer)world.action=key as keyof typeof actions;else {world.kind=key as Part;world.rotation=0}close()}
      choices.append(b)
    })
    dialog.showModal()
    choices.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({preventScroll:true})
  }
  return {dialog,show,close}
}
