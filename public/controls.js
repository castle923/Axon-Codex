import {mountConnections} from './connections.js'
import {icon} from './icons.js'
import {mountDesk,startReminders} from './desk.js'
import {mountMeeting,mountStudy} from './live.js'
import {mountReels} from './reels.js'
import {mountChat,mountGuide,mountMemory,mountResearch,saveRecord} from './panels.js'

const $=s=>document.querySelector(s)
const drawer=$('#drawer'),root=$('#panel'),toastEl=$('#toast'),prompt=$('#prompt')
const speechInput=window.SpeechRecognition||window.webkitSpeechRecognition
let status={},current=null,recognition,toastTimer,request=null,corner
function toast(text){
  const parent=drawer.open?drawer:document.body
  if(toastEl.parentElement!==parent)parent.append(toastEl)
  toastEl.hidden=false
  toastEl.textContent=text
  clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>{toastEl.hidden=true},3600)
}
function save(...data){
  try{saveRecord(...data);toast('기억 보관함에 저장했습니다.')}
  catch(e){toast('저장하지 못했습니다. 내용과 브라우저 저장 공간을 확인해 주세요.');throw e}
}
let checkedAt=0,lastReply=0
function rows(){
  const {connected,storage,video,git,github,pending,unreachable}=status
  const probe=(value,yes='LOCAL')=>pending?'…':unreachable?'?':value?yes:'OFF'
  return [
    ['codex cli',probe(connected,'AUTH'),'systems'],
    ['voice in',recognition?'LIVE':speechInput?'API':'OFF','meeting'],
    ['voice out',window.speechSynthesis?'API':'OFF','chat'],
    ['screen',navigator.mediaDevices?.getDisplayMedia?'API':'OFF','study'],
    ['web search',probe(connected,'CODEX'),'web'],
    ['memory',storage?'LOCAL':'OFF','memory'],
    ['calendar',storage?'LOCAL':'OFF','calendar'],
    ['ffmpeg',probe(video),'reels'],
    ['git',probe(git),'ops'],
    ['github cli',probe(github,'AUTH'),'systems']
  ]
}
function refreshRows(){
  const list=$('#sysList')
  list.replaceChildren()
  for(const [label,value,id] of rows()){
    const b=document.createElement('button')
    b.type='button';b.className='sys-row'
    b.style.setProperty('--lamp',({OFF:'#929ab2',LOCAL:'#86dbff',API:'#abbfff',LIVE:'#82ff9f',AUTH:'#66f8b5',CODEX:'#b4a2ff'})[value]||'#808ca4')
    b.innerHTML='<span>'+label+'</span><em><i class="led"></i>'+value+'</em>'
    b.onclick=()=>open(id)
    list.append(b)
  }
  $('#tally').textContent=rows().filter(r=>!['OFF','…','?'].includes(r[1])).length+' / 10'
  const plan=status.plan||''
  const name=status.pending?'확인 중':status.unreachable?'서버 확인':!status.connected?'로그인 확인':
    /^pro/i.test(plan)?'Codex Pro':plan?'Codex '+plan[0].toUpperCase()+plan.slice(1):'Codex'
  $('#planName').textContent=name
  $('#plan').title=status.connected?'Codex 로그인됨 · 연결 관리':'Codex 연결 관리'
  stageLamp(status.pending?'#8b94b6':status.connected?'#6ce6ad':'#f5b667')
  if(current?.id==='systems')current.cleanup?.update?.()
}
function stageLamp(color){
  document.querySelector('#stage').style.setProperty('--lamp',color)
}
async function localFetch(path,init){
  let response=await fetch(path,init)
  // A local server restart replaces its HttpOnly session. Retry only a rejected
  // request, without reloading the page or losing a user's unsaved content.
  if(response.status===403){
    const session=await fetch('/',{method:'HEAD',signal:init?.signal})
    if(session.ok)response=await fetch(path,init)
  }
  return response
}
async function check(refresh=false){
  if(status.pending)return
  status.pending=true
  refreshRows()
  try{
    const r=await localFetch('/api/status'+(refresh?'?refresh=1':''),{signal:AbortSignal.timeout(14000)})
    if(!r.ok)throw Error()
    const next=await r.json()
    if(next.plan!==status.plan||!next.connected)lastReply=0
    status=next
  }catch{status={connected:false,unreachable:true}}
  checkedAt=Date.now()
  status.pending=false
  try{localStorage.getItem('axon.notes.1');status.storage=true}catch{}
  refreshRows()
}

let galaxy,all
function state(){
  const busy=!!request
  galaxy.busy=busy
  document.body.classList.toggle('working',busy)
  $('#state').textContent=busy?'THINKING':recognition?'LISTENING':'STANDING BY'
}
async function ask(text,image,web=false,signal){
  if(request)throw Error('진행 중인 요청이 있습니다. 잠시만 기다려 주세요.')
  const ctl=request=new AbortController()
  state()
  try{
    const r=await localFetch('/api/ask',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({text,image,web}),signal:signal?AbortSignal.any([signal,ctl.signal]):ctl.signal})
    const data=await r.json()
    if(!r.ok)throw Error(data.error||'요청에 실패했습니다.')
    if(typeof data.answer!=='string'||!data.answer.trim())throw Error('Codex에서 답변을 받지 못했습니다.')
    lastReply=Date.now()
    if(current?.id==='systems')current.cleanup?.update?.()
    return data.answer
  }catch(e){
    if(e.name==='AbortError')throw Error('요청을 취소했습니다.')
    if(e instanceof TypeError)throw Error('로컬 서버와의 연결을 확인하세요.')
    throw e
  }finally{if(request===ctl)request=null;state()}
}
function release(){
  if(!current)return
  current.controller.abort()
  current.cleanup?.()
  window.speechSynthesis?.cancel()
  current=null
  root.replaceChildren()
  toastEl.hidden=true
}
function close(){
  release()
  if(drawer.open)drawer.close()
}
function open(id,options={}){
  const m=all.get(id)
  if(!m)return
  recognition?.abort()
  release()
  const controller=new AbortController()
  current={id,controller}
  const ctx={close,open,save,toast,signal:controller.signal,ask:(text,image,web)=>ask(text,image,web,controller.signal),
    pin:window.documentPictureInPicture?(source,stop)=>pinPanel(source,controller.signal,stop):null}
  drawer.style.setProperty('--accent',m.color||'#b6a4ff')
  $('#drawerIcon').innerHTML=icon(m.glyph,23)
  $('#panelTitle').textContent=m.title;$('#eyebrow').textContent=m.name
  if(!drawer.open)drawer.showModal()
  root.parentElement.scrollTop=0
  try{
    switch(id){
      case 'systems':
        current.cleanup=mountConnections(root,{...ctx,getStatus:()=>({...status,lastReply}),refresh:()=>check(true)})
        if(Date.now()-checkedAt>60000)check()
        break
      case 'chat':mountChat(root,ctx,options);break
      case 'memory':mountMemory(root,ctx);break
      case 'guide':mountGuide(root,ctx);break
      case 'meeting':current.cleanup=mountMeeting(root,ctx);break
      case 'study':current.cleanup=mountStudy(root,ctx);break
      case 'reels':current.cleanup=mountReels(root,ctx);break
      case 'web':case 'code':mountResearch(id,root,ctx);break
      default:mountDesk(id,root,ctx)
    }
  }catch(e){
    root.textContent='이 모듈을 열지 못했습니다. 브라우저의 저장소와 권한을 확인하세요.'
    console.error(e)
  }
}
function dictate(){
  if(recognition){recognition.stop();return}
  if(!speechInput)return toast('음성 입력을 지원하는 Chrome 또는 Edge를 사용해 주세요.')
  const mic=recognition=new speechInput()
  mic.lang='ko-KR'
  mic.interimResults=true
  const original=prompt.value
  mic.onstart=()=>{$('#mic').classList.add('on');refreshRows();state();toast('듣고 있습니다. 인식된 문장을 확인한 뒤 전송하세요.')}
  mic.onresult=e=>{prompt.value=original+Array.from(e.results,r=>r[0].transcript).join('')}
  mic.onerror=e=>{if(e.error!=='aborted')toast('마이크 권한과 브라우저의 음성 인식 연결을 확인하세요.')}
  mic.onend=()=>{recognition=null;$('#mic').classList.remove('on');state();refreshRows()}
  try{mic.start()}catch{mic.onend();toast('음성 입력을 시작할 수 없습니다.')}
}
// Move the active controls to a system-managed floating window. Keep the
// original listeners and stream ownership so closing the panel always stops capture.
async function pinPanel(source,signal,stop){
  if(corner&&!corner.closed){corner.close();return}
  try{
    const win=corner=await window.documentPictureInPicture.requestWindow({width:430,height:540})
    if(signal.aborted){win.close();return}
    const doc=win.document
    doc.title='AXON · '+$('#panelTitle').textContent
    for(const sheet of document.querySelectorAll('link[rel=stylesheet]')){
      const link=doc.createElement('link')
      link.rel='stylesheet'
      link.href=sheet.href
      doc.head.append(link)
    }
    doc.body.style.overflow='auto'
    const host=doc.createElement('div')
    host.id='panel'
    doc.body.append(host)
    const placeholder=document.createElement('button')
    placeholder.className='secondary'
    placeholder.textContent='모서리 창에서 본 화면으로 돌아오기'
    placeholder.onclick=()=>win.close()
    source.replaceWith(placeholder)
    host.append(source)
    const finish=()=>win.close()
    signal.addEventListener('abort',finish,{once:true})
    win.addEventListener('pagehide',()=>{
      signal.removeEventListener('abort',finish)
      if(!signal.aborted){
        stop()
        if(placeholder.isConnected)placeholder.replaceWith(source)
        toast('본 화면으로 돌아왔습니다. 마이크나 화면 공유는 필요할 때 다시 시작하세요.')
      }
    },{once:true})
  }catch{toast('모서리 창을 열 수 없습니다. Chrome 또는 Edge에서 다시 시도하세요.')}
}
async function mini(){
  if(corner&&!corner.closed){corner.close();return}
  if(!window.documentPictureInPicture)return toast('모서리 모드는 최신 데스크톱 Chrome 또는 Edge에서 사용할 수 있습니다.')
  try{
    const win=corner=await window.documentPictureInPicture.requestWindow({width:395,height:240})
    const doc=win.document
    doc.title='AXON'
    const style=doc.createElement('style')
    style.textContent='body{background:radial-gradient(ellipse at top left,#173248,#080f20);margin:0;padding:18px;font:14px/1.55 system-ui;color:#eaf6ff}b{letter-spacing:.15em;color:#a9efff}form{display:flex;gap:8px}input,button{background:#101d30;border:1px solid #427494;border-radius:8px;color:white;padding:11px;font:inherit}input{flex:1;min-width:0}button{cursor:pointer;color:#8ef5ff}p{white-space:pre-wrap;overflow-wrap:anywhere}'
    doc.head.append(style)
    doc.body.innerHTML='<b>AXON  ·  CODEX</b><p>이 창에서 바로 질문할 수 있습니다.</p><form><input maxlength="9000" aria-label="질문" placeholder="Codex에 질문하기"><button>전송</button></form>'
    const ctl=new AbortController()
    win.addEventListener('pagehide',()=>ctl.abort(),{once:true})
    const input=doc.querySelector('input'),output=doc.querySelector('p'),go=doc.querySelector('button')
    doc.querySelector('form').onsubmit=async e=>{
      e.preventDefault()
      const value=input.value.trim()
      if(!value||go.disabled)return
      output.textContent='답변 작성 중…';go.disabled=true
      try{output.textContent=await ask(value,undefined,false,ctl.signal);input.value=''}
      catch(err){output.textContent=err.message}
      finally{go.disabled=false}
    }
    input.focus()
  }catch{toast('모서리 창을 열 수 없습니다. 다른 작은 창이 열려 있는지 확인하세요.')}
}
export function init(modules,scene){
  galaxy=scene
  all=new Map(modules.map(m=>[m.id,m]))
  for(const [id,title,name,glyph] of [
    ['meeting','회의 모드','MEETING MODE','audio-lines'],['study','학습 모드','STUDY MODE','book-open'],
    ['chat','대화','AXON CHAT','messages-square'],['systems','연결 관리','CONNECTIONS','plug-2'],
    ['guide','사용법','QUICK GUIDE','command']])all.set(id,{id,title,name,glyph})
  for(const n of document.querySelectorAll('[data-open]'))n.onclick=()=>open(n.dataset.open)
  $('#close').onclick=close
  drawer.addEventListener('cancel',e=>{e.preventDefault();close()})
  drawer.addEventListener('click',e=>{
    if(e.target!==drawer)return
    const rect=drawer.getBoundingClientRect()
    if(e.clientX<rect.left||e.clientY<rect.top||e.clientX>rect.right||e.clientY>rect.bottom)close()
  })
  const commands={회의:'meeting',회의모드:'meeting',학습:'study',학습모드:'study',메모:'memory',기록:'memory',일정:'calendar',가계부:'finance',개발:'ops',검색:'web',코드:'code',초안:'inbox',릴스:'reels',사용법:'guide',도움말:'guide',대화:'chat'}
  $('#compose').onsubmit=e=>{
    e.preventDefault()
    const text=prompt.value.trim()
    if(!text)return prompt.focus()
    const key=text.toLowerCase().replace(/^\//,'').replaceAll(' ','')
    const id=Object.hasOwn(commands,key)?commands[key]:all.has(key)?key:null
    prompt.value=''
    if(id)open(id)
    else open('chat',{first:text})
  }
  $('#mic').onclick=dictate
  $('#compact').onclick=mini
  document.addEventListener('keydown',e=>{
    if(drawer.open||e.metaKey||e.altKey||e.ctrlKey||e.isComposing)return
    if(e.key==='Escape'){recognition?.abort();prompt.blur();return}
    if(!$('#cinema').hidden||e.target.matches('input,textarea,select'))return
    if($('#stage').classList.contains('sideopen'))return
    if(e.key.toLowerCase()==='c')mini()
    else if(e.key.toLowerCase()==='f')$('#expand').click()
  })
  window.addEventListener('pagehide',()=>{close();recognition?.abort();corner?.close()})
  const recheck=()=>{if(!document.hidden&&Date.now()-checkedAt>60000)check()}
  document.addEventListener('visibilitychange',recheck)
  window.addEventListener('focus',recheck)
  check()
  startReminders(toast)
  return open
}
