import './style.css'
import { saveMenu } from './saveMenu'

const device=navigator as Navigator & {userAgentData?:{mobile:boolean;platform:string}}
const mobile=device.userAgentData?.mobile || /Android|iOS/i.test(device.userAgentData?.platform ?? '') ||
  /Android|iPhone|iPad|iPod|Mobile|Tablet|Silk\//i.test(device.userAgent) ||
  (device.maxTouchPoints>1 && /MacIntel|Macintosh/.test(device.platform+' '+device.userAgent))

if (mobile) {
  const notice=document.querySelector<HTMLElement>('#unsupported-device')!
  notice.hidden=false
  document.body.replaceChildren(notice)
} else {
  desktopMenu()
}

function desktopMenu() {
  const menu=document.querySelector<HTMLElement>('#front-menu')!
  const loading=document.querySelector<HTMLElement>('#loading')!
  const text=document.querySelector<HTMLElement>('#loading-label')!
  const progress=document.querySelector<HTMLProgressElement>('#load-progress')!
  async function stage(label:string, value:number) {
    text.textContent=label
    progress.value=value
    // Let the browser paint the stage before synchronous WebGL or geometry work.
    await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))
  }
  // Show the controls on the first paint, then prepare one world for both cameras.
  menu.hidden=false
  const world = new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))
    .then(()=>import('./main')).then(module=>module.createIsland())
  world.catch(error=>console.error('岛景初始化失败',error))
  saveMenu(async(hooks,saved)=>{
    loading.hidden=false
    await stage('准备实时岛景',15)
    const {start}=await world
    const game=await start(stage,hooks,saved)
    return {snapshot:game.snapshot,begin() {
      document.body.classList.add('in-game')
      loading.hidden=true
      game.begin()
    }}
  },message=>{
    text.textContent=message
    document.querySelector<HTMLButtonElement>('#retry')!.hidden=false
  })
  document.querySelector('#retry')!.addEventListener('click',()=>location.reload())
}
