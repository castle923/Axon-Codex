import {icon} from './icons.js'

// Only display plan identifiers we recognize, never raw account or error data.
const planName = /^(pro(?:_?lite|_?(?:5|10|20)x)?|plus|team|enterprise|business|free|go|edu)$/i
export function describeAccount(status) {
  if (status.unreachable) return {
    badge:'연결 끊김', tone:'warn', title:'로컬 서버에 연결할 수 없습니다',
    help:'Start.cmd 실행 창을 확인하고 연결을 다시 확인하세요. 서버를 재시작했다면 작성 중인 내용을 복사한 뒤 페이지를 새로고침하세요.'
  }
  if (status.pending || status.connected == null) return {
    badge:'확인 중', tone:'muted', title:'Codex 로그인 확인 중', help:'이 PC의 Codex CLI에서 로그인 상태와 플랜을 확인합니다.'
  }
  if (!status.connected) return {
    badge:'확인 필요', tone:'warn', title:'ChatGPT 로그인을 확인하세요',
    help:'터미널에서 codex --version으로 설치를 확인하세요. codex login으로 ChatGPT에 로그인한 뒤 아래에서 연결을 다시 확인하세요.'
  }
  const plan=typeof status.plan==='string' && planName.test(status.plan) ? status.plan : '플랜 미확인'
  return {
    badge:'로그인됨', tone:'good', title:'ChatGPT · ' + plan,
    help:'이 PC에 로그인한 Codex CLI를 사용합니다. 별도 API 키를 입력할 필요가 없습니다.'
  }
}

export async function testResponse(ask) {
  const nonce='AXON-'+crypto.randomUUID().slice(0,8).toUpperCase()
  const start=performance.now()
  const elapsed=()=>Math.round(performance.now()-start)
  try {
    const reply=await ask('연결 테스트입니다. 아래 확인 코드만 그대로 한 줄로 출력해 주세요. 설명이나 따옴표를 추가하지 마세요.\n'+nonce)
    return {state:typeof reply==='string' && reply.trim()===nonce ? 'passed' : 'mismatch', ms:elapsed()}
  } catch(error) {
    const text=error?.message||''
    const reason=/사용 한도|rate.limit|quota/i.test(text)?'계정의 사용 한도를 확인하세요.'
      : /로그인|login/i.test(text)?'터미널에서 codex login으로 로그인한 뒤 연결을 다시 확인하세요.'
      : /진행 중/.test(text)?'진행 중인 요청이 끝난 뒤 다시 시도하세요.'
      : /로컬 서버|새로고침/.test(text)?'실행 창을 확인하고 작성 중인 내용을 복사한 뒤 페이지를 새로고침하세요.'
      : '인터넷과 Codex CLI 로그인 상태를 확인하고 다시 시도하세요.'
    return {state:'failed',reason,ms:elapsed()}
  }
}

const details=[
  ['브라우저 기능',[
    ['mic','mic','마이크 전사','meeting'],
    ['display','monitor-up','화면 공유','study'],
    ['voice','volume-2','음성 읽기','chat'],
    ['storage','notebook-pen','메모 · 일정 · 가계부','memory'],
  ]],
  ['작업 도구',[
    ['web','globe','웹 검색','web'],
    ['mail','mail','이메일 · LinkedIn','inbox'],
    ['video','clapperboard','영상 편집','reels'],
    ['git','git-pull-request','로컬 Git','ops'],
    ['github','terminal','GitHub CLI'],
  ]]
]

function create(tag,cls,text) {
  const el=document.createElement(tag)
  if(cls) el.className=cls
  if(text) el.textContent=text
  return el
}
function line(parent,label) {
  const item=create('div','cx-line')
  const value=create('span','cx-value')
  item.append(create('span','',label),value)
  parent.append(item)
  return value
}
function action(name,glyph,style) {
  const button=create('button',style)
  button.type='button'
  button.innerHTML=icon(glyph,15)
  button.append(name)
  return button
}
function setBadge(badge,text,tone) {
  badge.textContent=text
  badge.dataset.tone=tone
}
function rows(container,ctx) {
  const entries={}
  for(const [title,items] of details){
    const group=create('section','cx-group')
    group.append(create('h3','',title))
    const list=create('div','cx-list')
    for(const [id,glyph,label,target] of items){
      const row=create(target?'button':'div','cx-row')
      if(target){row.type='button';row.onclick=()=>ctx.open(target)}
      const art=create('span','cx-icon')
      art.innerHTML=icon(glyph,17)
      const desc=create('span','cx-detail')
      const badge=create('span','cx-badge')
      row.append(art,create('strong','',label),badge,desc)
      if(target){
        const arrow=create('span','cx-arrow')
        arrow.innerHTML=icon('chevron-right',14)
        row.append(arrow)
      }
      entries[id]=(state,copy,tone='muted')=>{setBadge(badge,state,tone);desc.textContent=copy}
      list.append(row)
    }
    group.append(list)
    container.append(group)
  }
  return entries
}

export function mountConnections(root,ctx){
  const panel=create('div','ax-connect')
  const card=create('section','cx-card')
  const header=create('div','cx-top')
  const auth=create('span','cx-badge')
  const heading=create('h3')
  const help=create('p','hint')
  const service=create('span','cx-service')
  service.innerHTML=icon('activity',17)
  service.append('CODEX CLI')
  header.append(service,auth)
  card.append(header,heading,help)
  const last=line(card,'이 탭의 마지막 응답')
  const actions=create('div','cx-actions')
  const check=action('응답 테스트','zap','primary')
  const refresh=action('연결 다시 확인','refresh-cw','secondary')
  actions.append(check,refresh)
  const hint=create('p','hint','응답 테스트는 임의의 확인 코드로 Codex에 한 번 요청하며 계정 사용량에 반영됩니다.')
  const result=create('p','cx-outcome')
  result.setAttribute('role','status')
  result.hidden=true
  card.append(actions,hint,result)
  panel.append(card)
  const row=rows(panel,ctx)
  root.replaceChildren(panel)
  let closed=false,testing=false,refreshing=false,permission,refreshError=false
  const canSpeak=!!window.speechSynthesis
  const canListen=!!(window.SpeechRecognition||window.webkitSpeechRecognition)
  const canShare=!!navigator.mediaDevices?.getDisplayMedia
  const report=(message,tone='muted')=>{
    result.hidden=!message
    result.textContent=message
    result.dataset.tone=tone
  }
  function update(){
    if(closed) return
    const status=ctx.getStatus()
    const s={...status,pending:refreshing||status.pending,unreachable:!refreshing&&(refreshError||status.unreachable)}
    const summary=describeAccount(s)
    setBadge(auth,summary.badge,summary.tone)
    heading.textContent=summary.title
    help.textContent=summary.help
    const recorded=Number.isFinite(s.lastReply)&&s.lastReply>0
    last.textContent=recorded ? new Date(s.lastReply).toLocaleString('ko-KR',{
      month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false
    }) : '아직 없음'
    check.disabled=testing||s.pending||s.unreachable||!s.connected
    refresh.disabled=testing||s.pending
    card.setAttribute('aria-busy',String(!!(testing||s.pending)))
    if(!canListen) row.mic('미지원','전사문을 직접 입력하거나 음성 인식을 지원하는 브라우저를 사용하세요.')
    else if(permission?.state==='denied') row.mic('차단됨','주소창의 사이트 설정에서 마이크 권한을 허용하세요.','warn')
    else if(permission?.state==='granted') row.mic('권한 허용','회의 모드에서 전사를 시작하세요. 음성 인식 서비스 연결이 필요할 수 있습니다.','good')
    else row.mic('시작 시 확인','회의 모드에서 전사를 시작할 때 마이크 사용을 허용하세요.')
    row.display(canShare?'공유 시 선택':'미지원',canShare?'학습 모드에서 공유할 창이나 탭을 직접 선택합니다.':'이미지를 열거나 학습 자료를 붙여넣으세요.')
    row.voice(canSpeak?'브라우저 지원':'미지원',canSpeak?'대화의 읽기 버튼을 사용합니다. 음성은 기기 설정에 따라 달라집니다.':'이 브라우저에서는 답변을 텍스트로 확인하세요.')
    row.storage(s.storage?'브라우저 저장':s.pending?'확인 중':'저장 확인 필요',
      s.storage?'이 주소와 브라우저에 저장됩니다. 외부 캘린더나 은행 계정과 동기화하지 않습니다.':'브라우저의 사이트 데이터 저장 설정과 여유 공간을 확인하세요.',
      s.storage?'good':s.pending?'muted':'warn')
    const pending=s.unreachable?'확인 불가':s.pending?'확인 중':''
    row.web(pending||(s.connected?'요청 시 검색':'로그인 필요'),'검색 모듈에서 Codex에 웹 검색을 요청합니다. 응답 테스트에는 검색이 포함되지 않습니다.')
    row.mail('초안만 작성','직접 작성하거나 Codex에 초안을 요청합니다. 계정 연결, 메일 전송, 게시 기능은 없습니다.')
    row.video(pending||(s.video?'설치 확인':'설치 확인 필요'),s.video||pending?
      'FFmpeg와 ffprobe로 이 PC에서 영상을 편집합니다.':'FFmpeg와 ffprobe를 설치하고 PATH 설정 후 실행 창을 다시 여세요.',
      pending?'muted':s.video?'good':'warn')
    row.git(pending||(s.git?'설치 확인':'선택 설치'),s.git||pending?
      '내 PC의 저장소 경로를 입력하면 변경 수와 최근 커밋을 읽습니다.':'저장소 조회에는 Git 설치가 필요합니다. 할 일은 직접 관리할 수 있습니다.',s.git&&!pending?'good':'muted')
    row.github(pending||(s.github?'CLI 인증 확인':'인증 미확인'),
      '선택 사항입니다. CLI 인증 상태만 확인하며 원격 저장소와 동기화하지 않습니다.')
  }
  async function permissions(){
    if(!canListen||!navigator.permissions?.query)return
    try{
      const mic=await navigator.permissions.query({name:'microphone'})
      if(closed)return
      permission?.removeEventListener?.('change',update)
      permission=mic
      permission.addEventListener?.('change',update)
      update()
    }catch{ /* Browsers without permission introspection prompt only when transcription starts. */ }
  }
  refresh.onclick=async()=>{
    if(refresh.disabled||closed)return
    refreshing=true
    report('')
    update()
    try{
      await ctx.refresh()
      refreshError=false
    }catch{refreshError=true}
    finally{
      refreshing=false
      if(!closed){update();permissions()}
    }
  }
  check.onclick=async()=>{
    if(check.disabled||closed)return
    testing=true
    report('Codex의 응답을 기다리고 있습니다…')
    update()
    const test=await testResponse(text=>ctx.ask(text))
    if(closed)return
    testing=false
    const time=(test.ms/1000).toFixed(2)+'초'
    if(test.state==='passed')report('응답 확인 완료 · '+time+' 만에 확인 코드가 일치했습니다.','good')
    else if(test.state==='mismatch')report('응답 수신 · '+time+' · 확인 코드가 달라 테스트를 통과하지 못했습니다.','warn')
    else report('테스트 실패 · '+time+' · '+test.reason,'warn')
    update()
  }
  function close(){
    if(closed)return
    closed=true
    permission?.removeEventListener?.('change',update)
    ctx.signal.removeEventListener('abort',close)
  }
  close.update=update
  ctx.signal.addEventListener('abort',close,{once:true})
  update()
  permissions()
  return close
}
