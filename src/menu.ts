import './style.css'

const menu=document.querySelector<HTMLElement>('#front-menu')!
const loading=document.querySelector<HTMLElement>('#loading')!
const text=document.querySelector<HTMLElement>('#loading-label')!
const progress=document.querySelector<HTMLProgressElement>('#load-progress')!
const button=document.querySelector<HTMLButtonElement>('#start-game')!
async function stage(label:string, value:number) {
  text.textContent=label
  progress.value=value
  // Let the browser paint the stage before synchronous WebGL or geometry work.
  await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))
}
// Show the controls on the first paint, then prepare one world for both cameras.
const world = new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))
  .then(()=>import('./main')).then(module=>module.createIsland())
world.catch(error=>console.error('岛景初始化失败',error))
button.addEventListener('click',async()=>{
  if(button.disabled)return
  button.disabled=true;menu.hidden=true;loading.hidden=false
  try {
    await stage('准备实时岛景',15)
    const {start}=await world
    await start(stage)
    document.body.classList.add('in-game')
    loading.hidden=true
  } catch(error) {
    console.error(error)
    text.textContent='载入失败，请检查 WebGL 2 和硬件加速设置后重试。'
    document.querySelector<HTMLButtonElement>('#retry')!.hidden=false
  }
})
document.querySelector('#retry')!.addEventListener('click',()=>location.reload())
