import { bagSize, beltSize, items, isStorage, storageTypes, acceptsStorage, stackable, type Item } from './survival'
import { parts, grades, type Part, type Piece } from './constructionRules'
import { span } from './mapArea'

// The same schemas describe the serialized types and check untrusted browser data.
type Check<T> = (value: unknown) => value is T
type Checked<F> = F extends Check<infer T> ? T : never
const object = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const bool = (v: unknown): v is boolean => typeof v === 'boolean'
const string = (v: unknown): v is string => typeof v === 'string' && v.length > 0
const integer = (min: number, max = Number.MAX_SAFE_INTEGER): Check<number> =>
  (v): v is number => finite(v) && Number.isSafeInteger(v) && v >= min && v <= max
const range = (min: number, max: number): Check<number> =>
  (v): v is number => finite(v) && v >= min && v <= max
function fields<S extends Record<string, Check<unknown>>>(schema: S) {
  return (v: unknown): v is { [K in keyof S]: Checked<S[K]> } =>
    object(v) && Object.entries(schema).every(([key, check]) => check(v[key]))
}
function list<T>(check: Check<T>, length?: number): Check<T[]> {
  return (v): v is T[] => Array.isArray(v) && (length === undefined || v.length === length) &&
    Array.from(v).every(check)
}
function nullable<T>(check: Check<T>): Check<T | null> {
  return (v): v is T | null => v === null || check(v)
}
const vector = fields({x:finite, y:finite, z:finite})
const axis = range(-span/2,span/2)
const position = fields({x:axis, y:finite, z:axis})
export type Point = Checked<typeof vector>
export const point = ({x,y,z}: Point): Point => ({x,y,z})
const quaternion = fields({x:finite, y:finite, z:finite, w:finite})
const rotation: typeof quaternion = (v): v is Checked<typeof quaternion> =>
  quaternion(v) && Math.abs(Math.hypot(v.x,v.y,v.z,v.w)-1)<.001
const item = (v: unknown): v is Item => string(v) && Object.hasOwn(items,v)
const vital = integer(0,100)
const inventory = fields({
  slots:list(nullable(fields({item,count:integer(1)})),bagSize+beltSize), selected:integer(0,beltSize-1),
  vitals:fields({health:vital,water:vital,food:vital}), seconds:integer(0),
  remainder:range(0,1), deprivedSeconds:integer(0,1)
})
const beach = fields({x:axis, y:finite, z:axis, yaw:finite, starters:list(fields({x:axis,z:axis}))})
const player = fields({beach, position, yaw:finite, pitch:finite, distance:range(0,Infinity),
  grounded:bool, verticalSpeed:finite})
const kinds = ['tree','boulder','ore','branch','pebble','oilBarrel'] as const
const resourceKind = (v: unknown): v is typeof kinds[number] => kinds.some(kind=>kind===v)
const resource = fields({kind:resourceKind, x:axis, z:axis, remaining:integer(0,5), regrowIn:range(0,1800)})
const drop = fields({item, count:integer(1), position})
const dropList = list(drop)
const savedDrops = (v:unknown): v is Checked<typeof drop>[] | undefined => v===undefined || dropList(v)
const furnace = fields({position,yaw:finite,public:bool,metalOre:integer(0),wood:integer(0),
  metalFragments:integer(0),burning:bool,elapsed:range(0,4)})
export type FurnaceSave = Checked<typeof furnace>
const furnaceList=list(furnace)
function savedFurnaces(v:unknown): v is FurnaceSave[] | undefined {
  return v===undefined || (furnaceList(v) && v.filter(f=>f.public).length===1 &&
    v.every(f=>f.burning ? f.wood>0 && f.metalOre>0 && f.elapsed<4 : f.elapsed===0))
}
const door = fields({id:integer(0), angle:range(0,Math.PI), opening:bool})
const vehicle = fields({
  kind:(v:unknown): v is 'car'|'heli' => v==='car' || v==='heli',
  position, rotation, velocity:vector, spin:vector, parking:position, parkingYaw:finite
})
const exploration = fields({
  inventory, ride:nullable(integer(0)), flight:nullable(fields({position,yaw:finite,pitch:finite})),
  vehicleView:fields({orbit:finite,elevation:finite})
})
export type GameMode='survival'|'yard'
const mode=(v:unknown):v is GameMode|undefined=>v===undefined || v==='survival' || v==='yard'
const part=(v:unknown):v is Part=>string(v) && Object.hasOwn(parts,v)
const piece=fields({id:integer(1),kind:part,x:axis,y:finite,z:axis,yaw:finite,grade:integer(0,3),hp:integer(1),open:bool})
const pieces=list(piece)
function savedPieces(v:unknown):v is Piece[]|undefined {
  return v===undefined || (pieces(v) && new Set(v.map(p=>p.id)).size===v.length &&
    v.every(p=>p.hp<=grades[p.grade].hp && (!p.open || p.kind==='door')))
}
const container=fields({kind:isStorage,position,yaw:finite,supports:list(integer(1)),slots:list(nullable(fields({item,count:integer(1)})))})
export type ContainerSave=Checked<typeof container>
const containerList=list(container)
function savedContainers(v:unknown):v is ContainerSave[]|undefined {
  return v===undefined || (containerList(v) && v.every(c=>c.slots.length===storageTypes[c.kind].capacity &&
    (c.kind!=='cupboard' || c.supports.length>0) && new Set(c.supports).size===c.supports.length &&
    c.slots.every(s=>!s || (acceptsStorage(c.kind,s.item) && (stackable(s.item) || s.count===1)))))
}
const homestead=fields({entry:fields({x:axis,z:axis}),yaw:finite,pieces:list(integer(1)),discovered:bool,claimed:bool})
export type HomesteadSave=Checked<typeof homestead>
const homes=list(homestead)
function savedHomes(v:unknown):v is HomesteadSave[]|undefined {
  if(v===undefined)return true
  if(!homes(v))return false
  const ids=v.flatMap(h=>h.pieces)
  return v.every(h=>h.pieces.length>0) && new Set(ids).size===ids.length
}
const snapshot = fields({mode,homesteads:savedHomes,containers:savedContainers,construction:savedPieces,location:string, minutes:integer(0,1439), player, exploration,
  resources:list(resource), drops:savedDrops, furnaces:savedFurnaces, doors:list(door), vehicles:list(vehicle)})
type WorldState = Checked<typeof snapshot>
// Earlier version-1 saves omit world lists added after their creation.
type OptionalWorldField = {[K in keyof WorldState]: undefined extends WorldState[K] ? K : never}[keyof WorldState]
export type Snapshot = Omit<WorldState,OptionalWorldField> & Partial<Pick<WorldState,OptionalWorldField>>
export type PlayerSave = Snapshot['player']
export type InventorySave = Snapshot['exploration']['inventory']
export type ResourceSave = Snapshot['resources'][number]
export type DropSave = Checked<typeof drop>
export type DoorSave = Snapshot['doors'][number]
export type VehicleSave = Snapshot['vehicles'][number]
export type SaveRecord = {version:1; revision:string; savedAt:number; state:Snapshot}

export function validRecord(v: unknown): v is SaveRecord {
  if (!object(v) || v.version!==1 || !string(v.revision) || !integer(0,8640000000000000)(v.savedAt) || !snapshot(v.state)) return false
  const {ride} = v.state.exploration
  return v.state.player.beach.starters.length===(v.state.mode==='yard'?0:24) && (ride===null || ride<v.state.vehicles.length)
}
