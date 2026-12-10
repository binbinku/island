import { Box3, Group, Vector3, type Ray } from 'three'
import type { IslandPlayer } from './player'
import { point, type DropSave, type Point } from './saveData'
import { supplyModel } from './supplyModels'
import { isTool, items, type Item, type SurvivalInventory } from './survival'

type Pile = {item:Item; count:number; position:Vector3; model:Group; bounds:Box3}

export class GroundItems {
  readonly group=new Group()
  private readonly piles=new Set<Pile>()
  private readonly hit=new Vector3()

  constructor(saved:DropSave[] = []) {
    for (const {item,count,position} of saved) this.add(item,count,position)
  }

  private add(item:Item,count:number,position:Point) {
    const model=supplyModel(item)
    if (isTool(item) || item==='wood') model.rotation.x=Math.PI/2
    const bounds=new Box3().setFromObject(model)
    const center=bounds.getCenter(new Vector3())
    model.position.set(position.x-center.x,position.y-bounds.min.y+.012,position.z-center.z)
    bounds.translate(model.position).expandByScalar(.065)
    this.group.add(model)
    this.piles.add({item,count,position:new Vector3().copy(position),model,bounds})
  }

  spawn(item:Item,player:IslandPlayer) {
    const position=player.dropSpot(spot=>{
      for (const pile of this.piles) {
        if (pile.item!==item && pile.position.distanceToSquared(spot)<.4**2) return false
      }
      return true
    })
    this.spawnAt(item,position)
  }

  spawnAt(item:Item,position:Point) {
    for (const pile of this.piles) {
      if (pile.item===item && pile.position.distanceToSquared(position)<.05**2) {
        pile.count++
        return
      }
    }
    this.add(item,1,position)
  }

  overlaps(x:number,z:number,radius:number,base=-Infinity,top=Infinity) {
    for (const {bounds} of this.piles) {
      if (base<bounds.max.y && top>bounds.min.y && x+radius>bounds.min.x && x-radius<bounds.max.x && z+radius>bounds.min.z && z-radius<bounds.max.z) return true
    }
    return false
  }

  target(ray:Ray, maxDistance=3) {
    let nearest:Pile | undefined, distance=Math.min(3,maxDistance)
    for (const pile of this.piles) {
      if (!ray.intersectBox(pile.bounds,this.hit)) continue
      const hitDistance=ray.origin.distanceTo(this.hit)
      if (hitDistance<=distance) { nearest=pile; distance=hitDistance }
    }
    if (nearest) return {pile:nearest,distance}
  }

  pickUp(pile:Pile, inventory:SurvivalInventory) {
    if (!this.piles.has(pile)) return
    if (!inventory.receive(pile.item,'bag')) return '背包已满'
    if (--pile.count===0) {
      this.piles.delete(pile)
      this.group.remove(pile.model)
    }
    return items[pile.item].name+' +1'
  }

  snapshot():DropSave[] {
    return Array.from(this.piles,({item,count,position})=>({item,count,position:point(position)}))
  }
}
