import type { InventorySave } from './saveData'

export type Supply = 'water' | 'ration' | 'bandage'
export type Vital = 'health' | 'water' | 'food'
export type Material = 'wood' | 'stone' | 'metalOre' | 'metalFragments'
export type Tool = 'stoneAxe' | 'stonePickaxe'
export type Craftable = Tool | 'furnace'
export type Item = Supply | Material | Craftable
export type Stack = { item: Item; count: number }

export const bagSize = 30
export const beltSize = 6
export const supplies = {
  water: { name: '水瓶', vital: 'water', restore: 30 },
  ration: { name: '口粮', vital: 'food', restore: 25 },
  bandage: { name: '绷带', vital: 'health', restore: 25 },
} as const
export const items = {
  ...supplies, wood: {name:'木头'}, stone: {name:'石头'}, metalOre: {name:'金属矿石'},
  stoneAxe: {name:'石斧'}, stonePickaxe: {name:'石镐'}, metalFragments:{name:'金属碎片'}, furnace:{name:'熔炉'},
} satisfies Record<Item, {name:string}>
export const recipes = {
  stoneAxe: {wood:3, stone:2, purpose:'砍伐树木，获得木头'},
  stonePickaxe: {wood:2, stone:3, purpose:'开采石矿和金属矿'},
  furnace: {wood:4, stone:8, purpose:'摆放在平地上，用木头将金属矿石烧成金属碎片'},
} as const
export const isTool = (item: Item | null): item is Tool => item === 'stoneAxe' || item === 'stonePickaxe'
export const stackable = (item:Item) => !isTool(item) && item!=='furnace'
export const vitalNames: Record<Vital, string> = { health: '健康', water: '水分', food: '饱食' }

export class SurvivalInventory {
  readonly slots: (Stack | null)[] = Array(bagSize + beltSize).fill(null)
  readonly vitals = { health: 100, water: 75, food: 75 }
  selected = 0
  private seconds = 0
  private remainder = 0
  private deprivedSeconds = 0

  constructor() { this.reset() }

  snapshot():InventorySave {
    return {slots:this.slots.map(stack=>stack && {...stack}),selected:this.selected,vitals:{...this.vitals},
      seconds:this.seconds,remainder:this.remainder,deprivedSeconds:this.deprivedSeconds}
  }

  restore(saved:InventorySave) {
    this.slots.splice(0,this.slots.length,...saved.slots.map(stack=>stack && {...stack}))
    Object.assign(this.vitals,saved.vitals)
    this.selected=saved.selected
    this.seconds=saved.seconds
    this.remainder=saved.remainder
    this.deprivedSeconds=saved.deprivedSeconds
  }

  reset() {
    this.slots.fill(null)
    this.slots[0] = { item: 'water', count: 3 }
    this.slots[1] = { item: 'ration', count: 3 }
    this.slots[2] = { item: 'bandage', count: 2 }
    this.selected = 0
    Object.assign(this.vitals, { health: 100, water: 75, food: 75 })
    this.seconds = this.remainder = this.deprivedSeconds = 0
  }

  get equipped() { return this.slots[bagSize + this.selected]?.item ?? null }

  count(item: Item) {
    return this.slots.reduce((sum,stack)=>sum+(stack?.item===item ? stack.count : 0),0)
  }

  receive(item: Item, destination: 'inventory' | 'bag' = 'inventory') {
    const limit=destination==='bag' ? bagSize : this.slots.length
    const stack=stackable(item) && this.slots.find((stack,i)=>i<limit && stack?.item===item)
    if (stack) { stack.count++; return true }
    const index=this.slots.indexOf(null)
    if (index<0 || index>=limit) return false
    this.slots[index]={item,count:1}
    return true
  }

  // Plan on a copy so a failed craft never spends materials, even in a full bag.
  private craftResult(tool: Craftable) {
    const next=this.slots.map(stack=>stack && {...stack})
    for (const material of ['wood','stone'] as const) {
      let needed: number=recipes[tool][material]
      // Empty smaller stacks first so a full inventory can use the freed slot.
      const stacks=next.flatMap((stack,i)=>stack?.item===material ? [{stack,i}] : [])
      stacks.sort((a,b)=>a.stack.count-b.stack.count)
      for (const {stack,i} of stacks) {
        if (!needed) break
        const take=Math.min(needed,stack.count)
        needed-=take
        stack.count-=take
        if (!stack.count) next[i]=null
      }
      if (needed) return '材料不足'
    }
    let destination=next.indexOf(null,bagSize)
    if (destination<0) destination=next.indexOf(null)
    if (destination<0) return '没有空格'
    next[destination]={item:tool,count:1}
    return next
  }

  craftIssue(tool: Craftable) {
    const result=this.craftResult(tool)
    return typeof result==='string' ? result : ''
  }

  craft(tool: Craftable) {
    const result=this.craftResult(tool)
    if (typeof result==='string') return result
    this.slots.splice(0,this.slots.length,...result)
    return '已制作'+items[tool].name
  }

  move(from: number, to: number) {
    const stack = this.slots[from], target = this.slots[to]
    if (!stack || target === undefined || from === to) return
    if (target?.item === stack.item && stackable(stack.item)) {
      target.count += stack.count
      this.slots[from] = null
    } else {
      this.slots[to] = stack
      this.slots[from] = target
    }
  }

  use() {
    const slot = bagSize + this.selected, stack = this.slots[slot]
    if (!stack) return
    const item=items[stack.item]
    if (!('vital' in item)) return
    const { vital, restore } = item
    const gain = Math.min(restore, 100 - this.vitals[vital])
    if (!gain) return vitalNames[vital] + '已满'
    this.vitals[vital] += gain
    if (this.vitals.water && this.vitals.food) this.deprivedSeconds = 0
    if (--stack.count === 0) this.slots[slot] = null
    return vitalNames[vital] + ' +' + gain
  }

  advance(delta: number) {
    this.remainder += delta
    let changed = false
    while (this.remainder >= 1 && this.vitals.health > 0) {
      this.remainder -= 1
      this.seconds++
      if (!this.vitals.water || !this.vitals.food) {
        if (++this.deprivedSeconds === 2) {
          this.deprivedSeconds = 0
          this.vitals.health--
          changed = true
        }
      }
      if (this.seconds % 10 === 0 && this.vitals.water) { this.vitals.water--; changed = true }
      if (this.seconds % 15 === 0 && this.vitals.food) { this.vitals.food--; changed = true }
    }
    return changed
  }
}
