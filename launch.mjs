import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createAxon} from './server.mjs'

const port=Number(process.env.AXON_PORT||48327)
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid AXON_PORT')
const url='http://127.0.0.1:'+port+'/'
const check=async()=>{
  try{
    const response=await fetch(url+'ping',{signal:AbortSignal.timeout(1500),redirect:'error'})
    const data=await response.json()
    return data.service==='axon-codex'&&data.version==='1.0'
  }catch{return false}
}
let owned
if(!await check()){
  owned=createAxon()
  try{
    owned.listen(port,'127.0.0.1')
    await once(owned,'listening')
  }catch{
    console.error('AXON을 시작할 수 없습니다. 포트 '+port+' 사용 상태를 확인하세요.')
    process.exit(1)
  }
  if(!await check()){owned.close();throw Error('AXON 서버가 응답하지 않습니다.')}
  console.log('AXON 실행 중 · 이 창을 닫거나 Ctrl+C를 누르면 서버가 종료됩니다.')
}
console.log(url)
if(process.argv.includes('--smoke')){
  const home=await fetch(url)
  if(!home.ok||!(await home.text()).includes('AXON · Codex Pro'))throw Error('Missing UI')
  owned?.close()
}else if(!process.argv.includes('--no-open')){
  const launcher=spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true,stdio:'ignore'})
  launcher.on('error',()=>console.log('브라우저에서 '+url+' 를 여세요.'))
  launcher.unref()
}
