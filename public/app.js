import {icon} from './icons.js'
import {createGalaxy} from './galaxy.js'
import {createAura} from './aura.js'
import {modules} from './modules.js'
import {init} from './controls.js'
import {setupNavigation,setupLauncher} from './navigation.js'

const $=s=>document.querySelector(s)
for(const n of document.querySelectorAll('[data-icon]')){
  n.innerHTML=icon(n.dataset.icon,n.id==='go'?22:n.id==='mic'?20:n.tagName==='I'?16:18)
  if(n.title)n.setAttribute('aria-label',n.title)
}
for(const m of modules){
  const n=m.el=document.createElement('button')
  n.className='module';n.dataset.open=m.id;n.style.setProperty('--accent',m.color)
  n.innerHTML=icon(m.glyph,21)+'<span><strong>'+m.name+'</strong><small>'+m.caption+'</small></span>'
  $('#nodes').append(n)
}
$('#wave').innerHTML=[3,7,12,6,10,5,3].map((h,i)=>'<b style="height:'+h+'px;animation-delay:-'+i*.29+'s"></b>').join('')
setupNavigation()
const stage=$('#stage'), dock=$('.dock')
let home=true,paused=matchMedia('(prefers-reduced-motion: reduce)').matches
const aura=createAura($('#aura'))
const galaxy=createGalaxy($('#universe'),modules)
const launch=init(modules,{set busy(value){aura.busy=galaxy.busy=value}})
const hidePalette=setupLauncher(launch)
const dateFormat=new Intl.DateTimeFormat('ko-KR',{month:'long',day:'numeric',weekday:'long'})
function time(){
  const now=new Date()
  $('#clock').innerHTML=home?'<small>'+dateFormat.format(now)+'</small>'+now.toTimeString().slice(0,5):
    now.toTimeString().slice(0,8)+'<small>'+now.toLocaleDateString('en-GB',{weekday:'short',day:'2-digit',month:'short'}).replace(',','').toUpperCase()+'</small>'
}
time();setInterval(time,1000)
function syncAnimation(){
  aura.pause(paused||!home)
  galaxy.pause(paused||home)
  const p=$('#pause')
  p.innerHTML=icon(paused?'play':'pause')
  p.title=paused?'애니메이션 재생':'애니메이션 일시 정지'
  p.setAttribute('aria-label',p.title)
  document.body.classList.toggle('hold',paused)
}
function setLayout(value){
  hidePalette()
  home=value
  stage.classList.toggle('home',home)
  $(home?'#homeDock':'#spaceDock').append(dock)
  const label=home?'은하 보기':'대시보드로 돌아가기'
  const view=$('#view')
  view.innerHTML=icon(home?'orbit':'layout-grid',17)+'<span>'+label+'</span>'
  view.setAttribute('aria-label',label);view.title=label
  time();syncAnimation()
}
syncAnimation()
$('#pause').onclick=()=>{paused=!paused;syncAnimation()}
$('#view').onclick=()=>setLayout(!home)
$('#miniHint').onclick=()=>$('#compact').click()
$('#expand').onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
  catch{launch('guide')}
}
document.onfullscreenchange=()=>{$('#expand').innerHTML=icon(document.fullscreenElement?'minimize':'maximize')}
let timer,prior
function show(on){
  clearTimeout(timer)
  if(on){
    prior={home,paused}
    paused=false;setLayout(false)
  }else if(prior){
    paused=prior.paused;setLayout(prior.home)
    prior=null
  }
  stage.inert=on
  $('#cinema').hidden=!on
  document.body.classList.toggle('screening',on)
  if(on){
    $('#endShow').focus({preventScroll:true})
    timer=setTimeout(()=>show(false),9540)
  }else $(home?'#playPreview':'#show').focus({preventScroll:true})
}
$('#playPreview').onclick=$('#show').onclick=()=>show(true)
$('#endShow').onclick=()=>show(false)
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#cinema').hidden)show(false)})

