// Optional offline 9:16 rendition. Renders the app's own particle system with a panning camera.
import {createCanvas, GlobalFonts, loadImage} from '@napi-rs/canvas'
import {spawn} from 'node:child_process'
import {writeFile} from 'node:fs/promises'
import {once} from 'node:events'
import {createGalaxy} from './public/galaxy.js'
import {modules} from './public/modules.js'
import {icon} from './public/icons.js'
import {diagnostics} from './lib/assistant.mjs'

const width=1480,height=942,scale=1.25, W=720,H=1280
const frame=createCanvas(1,1),overlay=createCanvas(width*scale,Math.round(height*scale))
const portrait=createCanvas(W,H),hud=overlay.getContext('2d'),out=portrait.getContext('2d')
const positions=[]
const scene=createGalaxy(frame,modules,{width,height,scale,create:()=>createCanvas(1,1),place:(m,x,y)=>positions.push([m,x,y])})
const info=await diagnostics()
const mono='Consolas',sans='Malgun Gothic'
GlobalFonts.registerFromPath('public/fonts/ibm-plex-mono-latin-600-normal.woff2','Plex')
function panel(x,y,w,h,r,fill,stroke){
  hud.beginPath();hud.roundRect(x,y,w,h,r)
  hud.fillStyle=fill;hud.fill()
  if(stroke){hud.strokeStyle=stroke;hud.lineWidth=1;hud.stroke()}
}
function text(string,x,y,size,color,font=mono,bold=false,align='left'){
  hud.font=(bold?'bold ':'')+size+'px "'+font+'"'
  hud.textAlign=align;hud.fillStyle=color;hud.fillText(string,x,y)
}
hud.scale(scale,scale)
const glyph=async(name,color,size)=>loadImage(Buffer.from(icon(name,size).replace('<svg','<svg xmlns="http://www.w3.org/2000/svg"').replace('currentColor',color)))
for(const [m,x,y] of positions){
  const w=50+Math.max(m.name.length*8,m.caption.length*10)
  const l=x-w/2
  panel(l,y-26,w,52,6,'#081020f7',m.color+'cc')
  hud.drawImage(await glyph(m.glyph,m.color,22),l+10,y-11,22,22)
  text(m.name,l+40,y-3,12.5,m.color,'Plex',true)
  text(m.caption,l+40,y+14,11,'#e5eef9',sans)
}
const logo=await loadImage('public/mark.svg')
hud.drawImage(logo,32,22,38,38)
text('A X O N',84,51,25,'white','Arial',true)
panel(210,28,100,25,5,'#143850aa','#63c9ff77')
text('CODEX PRO',226,45,13,'#94e6ff','Plex',true)
panel(636,26,208,34,17,'#112238b0','#80e8ff95')
text('●',656,48,14,'#76ffbc')
text('STANDING BY   LIVE',678,48,13,'#c8f7ff','Plex',true)
text('03:00:00',1198,50,15,'#edf2ff',mono,true)
for(const [k,i] of ['pause','picture-in-picture-2','maximize'].entries())hud.drawImage(await glyph(i,'#bbd6ed',18),1300+k*48,32,18,18)
panel(1244,128,204,322,8,'#0d192bf0','#7193bc88')
text('SYSTEMS',1262,155,14,'#bbe6ff','Plex',true)
const labels=[['codex cli',info.connected?'LIVE':'OFF'],['voice in','READY'],['voice out','READY'],['screen','READY'],['web search',info.connected?'READY':'OFF'],['memory','LOCAL'],['calendar','LOCAL'],['ffmpeg',info.video?'LOCAL':'OFF'],['git',info.git?'LOCAL':'OFF'],['github cli',info.github?'LINKED':'OFF']]
text(labels.filter(x=>x[1]!=='OFF').length+' / 10',1428,155,12,'#89e3ff',mono,true,'right')
for(const [i,[label,v]] of labels.entries()){
  const y=184+i*28
  panel(1260,y-17,172,1,0,'#ffffff16')
  text(label,1262,y,12.5,'#c5d9ef')
  text('● '+v,1428,y,11.5,v==='OFF'?'#94a4bd':v==='LOCAL'?'#83dff7':'#98fccb',mono,true,'right')
}
for(const [i,s] of ['회의 모드','학습 모드','대화'].entries()){
  panel(575+i*117,795,102,34,17,'#10182beb','#6b90b993')
  text(s,626+i*117,817,13,'#e9f3ff',sans,true,'center')
}
panel(410,843,660,62,18,'#142137fa','#88c2e6cd')
hud.drawImage(await glyph('mic','#9de7fe',22),428,862,23,23)
text('Axon에게 무엇이든 물어보세요',475,879,16,'#bccfe3',sans)
panel(1018,854,40,40,12,'#91e0fc')
hud.drawImage(await glyph('arrow-up','#101f36',23),1027,862,23,23)
text('▷  릴스 보기',35,883,13,'#a6c4df',sans)
text('⌘  사용법',1380,883,13,'#a6c4df',sans)
scene.at(1.25)
const desktop=createCanvas(frame.width,frame.height),desk=desktop.getContext('2d')
desk.drawImage(frame,0,0);desk.drawImage(overlay,0,0)
await writeFile('Axon-Preview.jpg',desktop.toBuffer('image/jpeg',93))
const fps=30,total=286
const video=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgba','-s',W+'x'+H,
 '-r',String(fps),'-i','pipe:0','-an','-c:v','libx264','-pix_fmt','yuv420p','-crf','16','-preset','fast','-threads','4','-movflags','+faststart','Axon-Codex-Pro.mp4'],
 {windowsHide:true,stdio:['pipe','ignore','inherit']})
const done=once(video,'close')
for(let i=0;i<total;i++){
  const phase=i/(total-1),time=i/fps
  scene.at(time+1.25)
  out.fillStyle='#030711';out.fillRect(0,0,W,H)
  const pan=.5-.5*Math.cos(phase*Math.PI)
  out.save()
  out.translate(W/2,H/2)
  out.rotate(-.022+.045*pan+.002*Math.sin(time*1.4))
  const zoom=1.447+.05*Math.sin(phase*Math.PI)
  out.scale(zoom,zoom)
  out.translate(-width*(.357+.47*pan),-height/2+2*Math.sin(time*.86))
  out.drawImage(frame,0,0,width,height)
  out.drawImage(overlay,0,0,width,height)
  out.restore()
  const shade=out.createRadialGradient(360,620,5,360,620,300)
  shade.addColorStop(0,'#07102273');shade.addColorStop(1,'#07102200')
  out.fillStyle=shade;out.fillRect(0,0,W,H)
  out.save()
  out.translate(W/2,0);out.scale(.88,1)
  out.textAlign='center';out.fillStyle='white';out.shadowColor='#020307bf';out.shadowBlur=12
  out.font='57px Georgia'
  for(const [k,line] of ['It’s 3am','But you have','Codex Pro'].entries())out.fillText(line,0,592+k*59)
  out.restore()
  if(!video.stdin.write(portrait.data()))await once(video.stdin,'drain')
  if(i%60===0)console.log('Rendered',i+1,'/',total)
}
video.stdin.end()
if((await done)[0])throw Error('FFmpeg failed.')

