import {icon} from './icons.js'
const $=s=>document.querySelector(s)
const groups=[
  [['chat','대화','message-square-text'],['memory','기억 보관함','notebook-text'],['calendar','일정','calendar-days']],
  [['web','웹 검색','globe'],['inbox','글쓰기','square-pen'],['reels','릴스 편집','clapperboard'],['ops','개발 현황','folder-kanban'],['code','코드 분석','square-terminal'],['finance','가계부','chart-pie']]
]
const links=[['meeting','회의 모드','audio-waveform'],['study','학습 모드','book-open-text'],...groups.flat(),['systems','연결 관리','plug-2'],['guide','사용법','circle-question-mark']]
const phone=matchMedia('(max-width:740px)')
const stage=$('#stage'),side=$('#sidebar')
function sideState(open){
  stage.classList.toggle('collapsed',!open&&!phone.matches)
  stage.classList.toggle('sideopen',open&&phone.matches)
  $('#sideOpen').setAttribute('aria-expanded',String(open))
  $('#desk').inert=open&&phone.matches
  if(open&&phone.matches)$('#sideClose').focus()
}
function updateCounts(){
  try{
    const now=new Date()
    const day=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-')
    const load=key=>JSON.parse(localStorage.getItem(key)||'[]')
    const counts={
      calendar:load('axon.desk.calendar').filter(i=>i.start?.startsWith(day)).length,
      ops:load('axon.desk.ops').filter(i=>i.stage==='active').length,
      memory:load('axon.notes.1').length
    }
    for(const [id,num] of Object.entries(counts)){
      const badge=side.querySelector('[data-count="'+id+'"]')
      badge.textContent=num>99?'99+':String(num)
      badge.hidden=!num
    }
  }catch{}
}

export function setupNavigation(){
  groups.forEach((items,i)=>{
    const nav=$('#nav'+i)
    for(const [id,label,glyph] of items){
      const button=document.createElement('button')
      button.dataset.open=id
      button.title=label
      button.setAttribute('aria-label',label)
      button.innerHTML=icon(glyph)+'<span>'+label+'</span><small hidden data-count="'+id+'"></small>'
      nav.append(button)
    }
  })
  $('#sideOpen').onclick=()=>sideState(true)
  $('#sideClose').onclick=()=>{sideState(false);$('#sideOpen').focus()}
  $('#sidebarShade').onclick=()=>sideState(false)
  $('#homeLink').onclick=()=>{
    if(phone.matches)sideState(false)
    $('#prompt').focus()
  }
  side.addEventListener('click',e=>{
    if(phone.matches&&e.target.closest('[data-open]'))sideState(false)
  },true)
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&stage.classList.contains('sideopen'))$('#sideClose').click()
  })
  phone.addEventListener('change',()=>sideState(!phone.matches))
  sideState(!phone.matches)
  new MutationObserver(updateCounts).observe($('#drawer'),{attributes:true,attributeFilter:['open']})
  window.addEventListener('storage',updateCounts)
  window.addEventListener('focus',updateCounts)
  updateCounts()
}

export function setupLauncher(open){
  const launcher=$('#launcher'),palette=$('#palette'),input=$('#prompt')
  let index=0,visible=[],introduced=false
  const hide=()=>{
    if(introduced&&input.value==='/')input.value=''
    introduced=false
    palette.hidden=true
    input.setAttribute('aria-expanded','false')
    input.removeAttribute('aria-activedescendant')
    launcher.setAttribute('aria-expanded','false')
  }
  function select(row){
    if(!row)return
    if(input.value.startsWith('/'))input.value=''
    hide()
    open(row[0])
  }
  function highlight(){
    const opts=palette.querySelectorAll('button')
    for(const [i,b] of opts.entries()){
      b.setAttribute('aria-selected',String(i===index))
      if(i===index){
        input.setAttribute('aria-activedescendant',b.id)
        b.scrollIntoView({block:'nearest'})
      }
    }
  }
  function show(){
    if(!stage.classList.contains('home'))return
    const q=input.value.startsWith('/')?input.value.slice(1).toLowerCase().replace(/\s/g,''):''
    visible=links.filter(([id,label])=>id.includes(q)||label.replace(/\s/g,'').includes(q))
    palette.innerHTML='<p>'+(visible.length?'도구 선택':'일치하는 도구가 없습니다.')+'</p>'
    index=0
    for(const [id,label,glyph] of visible){
      const b=document.createElement('button')
      b.id='tool-'+id;b.type='button';b.tabIndex=-1
      b.setAttribute('role','option')
      b.innerHTML=icon(glyph,17)+label+'<small>/'+id+'</small>'
      b.onclick=()=>select([id])
      palette.append(b)
    }
    launcher.setAttribute('aria-expanded','true')
    input.setAttribute('aria-expanded','true')
    palette.hidden=false
    input.focus({preventScroll:true})
    highlight()
  }
  function startSearch(){
    if(!input.value){input.value='/';introduced=true}
    show()
  }
  launcher.onclick=()=>palette.hidden?startSearch():hide()
  $('#toolHint').onclick=startSearch
  input.oninput=()=>input.value.startsWith('/')?show():hide()
  input.addEventListener('keydown',e=>{
    if(palette.hidden||e.isComposing)return
    if(e.key==='Escape'||e.key==='Tab'){hide();e.stopPropagation();return}
    if(e.key==='Enter'){
      e.preventDefault()
      if(visible.length)select(visible[index])
      return
    }
    if(['ArrowDown','ArrowUp'].includes(e.key)&&visible.length){
      e.preventDefault()
      index=(index+(e.key==='ArrowUp'?-1:1)+visible.length)%visible.length
      highlight()
    }
  })
  document.addEventListener('pointerdown',e=>{
    if(!palette.contains(e.target)&&!launcher.contains(e.target)&&e.target!==input)hide()
  })
  document.addEventListener('keydown',e=>{
    if(e.key!=='/'||e.ctrlKey||e.altKey||e.metaKey||e.target.matches('input,textarea,select')||$('#drawer').open||!$('#cinema').hidden||stage.classList.contains('sideopen'))return
    e.preventDefault()
    if(stage.classList.contains('home'))startSearch()
    else input.focus()
  })
  return hide
}
