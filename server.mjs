import http from 'node:http'
import {randomBytes} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {extname, resolve} from 'node:path'
import {readGit} from './lib/git.mjs'
import {askCodex,diagnostics} from './lib/assistant.mjs'
import {handleReels} from './lib/reels.mjs'

const root=fileURLToPath(new URL('./public/',import.meta.url))
const formats={'.js':'text/javascript; charset=utf-8','.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.woff2':'font/woff2','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8'}
const limit=4.4*1024*1024
function json(res,value,status=200){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
  res.end(JSON.stringify(value))
}
async function readBody(req){
  if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw Error('JSON 요청이 필요합니다.')
  let size=0
  const chunks=[]
  for await(const part of req){
    size+=part.length
    if(size>limit)throw Error('요청이 너무 큽니다.')
    chunks.push(part)
  }
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{throw Error('요청 형식을 확인하세요.')}
}
export function createAxon(){
  const token=randomBytes(32).toString('hex')
  return http.createServer(async(req,res)=>{
    const port=req.socket.localPort
    const origin='http://127.0.0.1:'+port
    const cookie='axon'+port+'='+token
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; base-uri 'none'; object-src 'none'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; form-action 'none'")
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    if(req.headers.host!=='127.0.0.1:'+port || (req.headers.origin && req.headers.origin!==origin) ||
      !req.url.startsWith('/') || req.url.startsWith('//'))return json(res,{error:'로컬 주소로 접속하세요.'},403)
    try{
      const url=new URL(req.url,origin)
      const path=url.pathname
      if(path==='/ping')return json(res,{service:'axon-codex',version:'1.0'})
      if(path.startsWith('/api/')){
        if(!req.headers.cookie?.split(/;\s*/).includes(cookie) ||
          (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site']!=='same-origin') ||
          (req.method==='POST' && req.headers.origin!==origin))return json(res,{error:'페이지를 새로고침해 주세요.'},403)
        if(path==='/api/status'&&req.method==='GET')return json(res,await diagnostics(url.searchParams.has('refresh')))
        if(path.startsWith('/api/reels/'))return await handleReels(req,res,url)
        if(path==='/api/git'&&req.method==='POST'){
          const data=await readBody(req)
          return json(res,await readGit(data?.path))
        }
        if(path==='/api/ask'&&req.method==='POST'){
          const controller=new AbortController()
          res.once('close',()=>controller.abort())
          const body=await readBody(req)
          if(!body || typeof body.text!=='string')return json(res,{error:'질문을 입력해 주세요.'},400)
          const answer=await askCodex(body,controller.signal)
          if(!res.destroyed)json(res,{answer})
          return
        }
        return json(res,{error:'지원하지 않는 요청입니다.'},404)
      }
      if(req.method!=='GET'&&req.method!=='HEAD')return json(res,{},405)
      const rel=path==='/'?'index.html':decodeURIComponent(path.slice(1))
      const file=resolve(root,rel)
      if(!file.startsWith(root)||rel.includes('..')||rel.includes('\\')||rel.includes(':')||!formats[extname(file)])return json(res,{},404)
      const bytes=await readFile(file)
      if(file===resolve(root,'index.html'))res.setHeader('Set-Cookie',cookie+'; HttpOnly; SameSite=Strict; Path=/')
      if(file.endsWith('.woff2'))res.setHeader('Cache-Control','private, max-age=2592000')
      res.writeHead(200,{'Content-Type':formats[extname(file)],'Content-Length':bytes.length})
      res.end(bytes)
    }catch(e){
      if(!res.destroyed&&!res.headersSent){
        if(e.code||e instanceof TypeError||e instanceof URIError)json(res,{error:'파일이나 서비스를 찾을 수 없습니다.'},404)
        else json(res,{error:e.message},400)
      }
    }
  })
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const port=Number(process.env.AXON_PORT||48327)
  const server=createAxon()
  server.on('error',e=>{ console.error(e.code==='EADDRINUSE'?'Port is already in use.':e.message);process.exitCode=1 })
  server.listen(port,'127.0.0.1',()=>console.log('AXON   http://127.0.0.1:'+port+'/   [Ctrl+C to stop]'))
}
