import { bagSize, beltSize, items, type Item } from './survival'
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
const beach = fields({x:axis, y:finite, z:axis, yaw:finite, starters:list(fields({x:axis,z:axis}),24)})
const player = fields({beach, position, yaw:finite, pitch:finite, distance:range(0,Infinity),
  grounded:bool, verticalSpeed:finite})
const kinds = ['tree','boulder','ore','branch','pebble'] as const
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
const snapshot = fields({location:string, minutes:integer(0,1439), player, exploration,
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
  return ride===null || ride<v.state.vehicles.length
}
