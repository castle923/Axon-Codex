// A procedural field of eight linked point clouds. No prerecorded imagery.
const PI=Math.PI, tau=2*PI, sin=Math.sin, cos=Math.cos
const mix=(a,b,t)=>a+(b-a)*t
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v))
function sequence(seed){
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
}
function light(color,create){
  const c=create()
  c.width=c.height=64
  const g=c.getContext('2d'),grad=g.createRadialGradient(32,32,0,32,32,32)
  for(const [pos,a] of [[0,'ff'],[.09,'ef'],[.20,'75'],[.4,'32'],[.7,'0d'],[1,'00']])grad.addColorStop(pos,color+a)
  g.fillStyle=grad;g.fillRect(0,0,64,64)
  return c
}
function haze(g,x,y,w,h,color,strength=1){
  g.save()
  g.translate(x,y);g.scale(w,h)
  const grad=g.createRadialGradient(0,0,0,0,0,1)
  grad.addColorStop(0,color+'ff');grad.addColorStop(.4,color+'80');grad.addColorStop(1,color+'00')
  g.globalAlpha=strength;g.fillStyle=grad;g.fillRect(-1,-1,2,2);g.restore()
}
function cloud(module,r,create){
  const n=165,pts=[],edges=[]
  const {x:ax,y:ay}=module
  const angle=Math.atan2(ay,ax)
  const unit=()=>r()+r()+r()-1.5
  for(let i=0;i<n;i++){
    const t=(r()**.84)*.87+.035
    const s=Math.pow(sin(t*3.27),.72)
    const spread=.25*s+.028
    const a=unit()*spread,b=unit()*spread
    pts.push({t,angle,a,b,phase:r()*tau,speed:r()+.34,brightness:r(),x:0,y:0,z:0})
  }
  pts.forEach((p,i)=>{
    const near=[]
    pts.forEach((q,j)=>{
      if(i===j)return
      const d=(p.t-q.t)**2+(p.a-q.a)**2+(p.b-q.b)**2
      near.push({d,j})
    })
    near.sort((a,b)=>a.d-b.d)
    for(let k=0;k<4;k++)if(near[k].j>i&&near[k].d<.033)edges.push([p,pts[near[k].j]])
  })
  const trails=Array.from({length:26},()=>({a:angle+unit()*.42,h:unit()*.34,l:.75+.73*r(),phase:r()*tau,rate:r()*.15+.045}))
  return {...module,angle,pts,edges,trails,glow:light(module.color,create)}
}
export function createGalaxy(canvas,modules,offline){
  const create=offline?.create || (()=>document.createElement('canvas'))
  const ctx=canvas.getContext('2d',{alpha:false})
  const sky=create(),ambient=sky.getContext('2d',{alpha:false})
  const white=light('#fff4e3',create),aqua=light('#63ffd6',create),blue=light('#83acff',create),green=light('#a2ff7b',create)
  const seed=sequence(1719)
  const clouds=modules.map(m=>cloud(m,seed,create))
  const rings=Array.from({length:620},(_,i)=>[tau*i/620,seed(),seed(),seed()])
  const core=Array.from({length:680},()=>[seed()*tau,seed()**2,seed(),seed()])
  let w,h,d,cx,cy,rx,ry,t=0,prev=0,frame=0,paused=!offline&&matchMedia('(prefers-reduced-motion: reduce)').matches
  let dx=0,dy=0,mx=0,my=0,hover='',active=false,power=0,lastTap=0
  function bloom(img,x,y,r,a=1){
    ctx.globalAlpha=a
    ctx.drawImage(img,x-r,y-r,r*2,r*2)
  }
  function background(){
    const g=ambient,r=sequence(9908)
    g.setTransform(d,0,0,d,0,0)
    g.fillStyle='#030711';g.fillRect(0,0,w,h)
    haze(g,cx,cy,w*.69,h*.81,'#13213f',.68)
    haze(g,w*.07,h*.12,w*.44,h*.5,'#10324d',.32)
    haze(g,w*.83,h*.92,w*.5,h*.49,'#282052',.32)
    haze(g,cx,cy,rx*1.48,ry*1.43,'#142844',.55)
    g.globalCompositeOperation='lighter'
    for(let i=0;i<w*h/610;i++){
      const x=r()*w,y=r()*h,s=r()**5*1.24+.45
      g.fillStyle=r()>.3?'#93beea':'#e8ceff'
      g.globalAlpha=.12+r()**4*.62
      g.fillRect(x,y,s,s)
      if(r()>.967)g.drawImage(blue,x-6,y-6,12,12)
    }
    for(let i=0;i<94;i++){
      const a=r()*tau,b=.12+r()*.8,l=1.1+r()*1.3
      g.strokeStyle=i%4===0?'#ada6f2':'#7eafff'
      g.globalAlpha=r()**2*.14+.023;g.lineWidth=.65
      g.beginPath();g.moveTo(cx+rx*b*cos(a),cy+ry*b*sin(a))
      g.lineTo(cx+rx*l*cos(a+.09),cy+ry*l*sin(a+.09));g.stroke()
    }
    for(const [radius,tilt,aspect,len] of [[1.39,.1,1,3],[1.44,.08,.975,7],[1.19,.09,1,5],[1.04,-.6,.89,2],[1.31,.89,.77,4],[1.66,-.46,.73,8]]){
      g.setLineDash([.8,len]);g.lineWidth=1;g.globalAlpha=.28;g.strokeStyle='#75baff'
      g.beginPath();g.ellipse(cx,cy,rx*radius,ry*radius*aspect,tilt,0,tau);g.stroke()
    }
    g.globalCompositeOperation='source-over';g.setLineDash([]);g.globalAlpha=1
  }
  function resize(){
    w=offline?.width||canvas.clientWidth;h=offline?.height||canvas.clientHeight
    if(!w||!h)return
    d=offline?.scale||Math.min(1.65,devicePixelRatio||1,Math.sqrt(3400000/(w*h)))
    sky.width=canvas.width=Math.round(w*d);sky.height=canvas.height=Math.round(h*d)
    const small=w<650
    const top=small?75:84,btm=small?152:155
    cx=w*.5;cy=(h+top-btm)/2
    ry=Math.max(80,(h-top-btm)*.491)
    rx=Math.max(80,Math.min((w-(small?104:180))*.487,ry*1.33,w*.338))
    if(small)rx=Math.min((w-110)*.505,ry*1.2)
    if(w>=1200&&h>640){
      const side=w<=1450?190:34+clamp(w*.136,177,224)
      rx=Math.min(rx,(cx-side-101)/.94)
    }
    for(const c of clouds){
      let x=cx+c.x*rx,y=cy+c.y*ry
      if(small && Math.abs(c.y)>.65)x=cx+Math.sign(c.x)*Math.max(60,rx*.51)
      if(offline)offline.place(c,x,y)
      else{c.el.style.left=x+'px';c.el.style.top=y+'px'}
    }
    background()
    draw()
  }
  function orbit(angle,slope,sz,depth,offset,tint,img,dir){
    const g=ctx
    g.save();g.rotate(angle)
    const rot=dir*t*.16+offset
    for(const [a,j,k,v] of rings){
      const p=a+rot
      const weight=(.5+.5*cos(a*2+offset))**5
      if(k>weight*.7+.17)continue
      const shift=(v-.5)*(.014+weight*.04)
      const x=rx*(sz+shift)*cos(p)
      const y=ry*(depth+shift)*sin(p)+slope*ry*cos(p)+sin(4*p+t)*ry*.013
      const energy=(.25+weight*.65)*(.4+j*.6)
      const size=(j+.32)*(.68+weight*1.73)
      g.globalAlpha=energy;g.fillStyle=tint
      g.fillRect(x,y,size,size)
      if(weight>.18&&v>.24)bloom(img,x,y,2+weight*10,energy*.76)
    }
    g.restore()
  }
  function net(c){
    const g=ctx,amp=c.id===hover?1.55:1
    const rot=t*.18+2*c.angle
    const ca=cos(c.angle),sa=sin(c.angle)
    const originX=rx*ca*.56,originY=ry*sa*.56
    haze(g,originX,originY,rx*.57,ry*.49,c.color,.104*amp)
    g.strokeStyle=c.color;g.fillStyle=c.color
    for(const p of c.pts){
      const phase=t*p.speed*.52+p.phase
      const twist=rot+p.t*2.4
      const breadth=.8+.22*sin(t*.45+c.angle)
      const a=(p.a*cos(twist)-p.b*sin(twist))*breadth+.028*sin(phase)+.046*sin(p.t*7+rot)
      const z=(p.a*sin(twist)+p.b*cos(twist))+.02*cos(phase)
      const u=p.t*(.93+.05*sin(phase+rot))*(1+z*.65)
      p.x=(u*ca-a*sa)*rx+z*dx*32
      p.y=(u*sa+a*ca)*ry+z*dy*32
      p.z=z
    }
    for(let layer=0;layer<3;layer++){
      g.globalAlpha=(.15+.09*layer)*amp;g.lineWidth=.52+layer*.13
      g.beginPath()
      for(let i=layer;i<c.edges.length;i+=3){
        const [p,q]=c.edges[i];g.moveTo(p.x,p.y);g.lineTo(q.x,q.y)
      }
      g.stroke()
    }
    for(const p of c.pts){
      const pulse=.6+.4*cos(p.phase+t*1.4)
      const s=p.brightness**4*1.7+.64
      g.globalAlpha=Math.min(1,(.48+pulse*.48)*amp)
      g.fillRect(p.x-s/2,p.y-s/2,s,s)
      if(s>1.84){
        bloom(c.glow,p.x,p.y,(4+pulse*8)*amp,.38+pulse*.54)
        if(s>2.11)bloom(white,p.x,p.y,2.6+pulse*2,.64)
      }
    }
    for(const s of c.trails){
      const a=s.a+.088*sin(t*.27+s.phase)
      const x=rx*cos(a)*s.l,y=ry*sin(a)*s.l,b=s.h*.62
      const u=rx*(cos(a)*.43+sin(a)*b),v=ry*(sin(a)*.43-cos(a)*b)
      g.lineWidth=.59;g.globalAlpha=(.075+.1*(1+cos(t*.3+s.phase)))*amp
      g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(u,v,x,y);g.stroke()
      const f=(s.phase+t*s.rate*(1+power))%1
      const px=2*(1-f)*f*u+f*f*x,py=2*(1-f)*f*v+f*f*y
      bloom(c.glow,px,py,4+3*sin(s.phase),.52*(1-f*f))
    }
  }
  function nucleus(){
    const g=ctx
    const radius=Math.min(rx,ry)
    const k=clamp(radius/285,.54,1.42)*(1+.044*sin(t*2.1)+.23*power)
    g.save();g.scale(k,k)
    haze(g,0,0,163,163,'#ffbf92',.105)
    haze(g,0,0,82,82,'#ffcf99',.24)
    for(const [a,u,l,f] of core){
      const angle=a+t*.083*(l+.1)
      const len=8+140*u
      const x=len*cos(angle),y=len*sin(angle)
      g.strokeStyle=f>.45?'#ffe2ab':f>.2?'#fff1e6':'#a6dcff'
      g.globalAlpha=(.085+.12*f)*(1-u*.57);g.lineWidth=.35+f*.46
      g.beginPath();g.moveTo(x*.11,y*.11);g.lineTo(x,y);g.stroke()
      if(f>.80)bloom(white,x,y,l*6+1,.47+.48*sin(t+f*26)**2)
    }
    haze(g,0,0,126,2,'#ffd3a3',.5);haze(g,0,0,2,84,'#ffe6de',.29)
    bloom(white,0,0,94);bloom(white,0,0,47)
    g.globalAlpha=1;g.fillStyle='white';g.beginPath();g.arc(0,0,10,0,tau);g.fill()
    g.restore()
  }
  function draw(){
    if(!w||!h)return
    ctx.resetTransform()
    ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';ctx.drawImage(sky,0,0)
    ctx.setTransform(d,0,0,d,cx*d,cy*d)
    ctx.globalCompositeOperation='lighter'
    ctx.translate(dx*6,dy*5)
    orbit(-.09,.025,1.272,.19,.1,'#98ffd6',green,1)
    orbit(-.38,-.01,1.215,.47,1.4,'#64dfef',aqua,-1)
    orbit(.59,.02,1.19,.84,2.7,'#78aaff',blue,1)
    for(const c of clouds)net(c)
    nucleus()
    ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over'
  }
  function animate(now){
    requestAnimationFrame(animate)
    if(document.hidden||paused||!w||!h){prev=now;return}
    if(now-frame<1000/36)return
    const delta=Math.min((now-prev)/1000,.08)
    prev=frame=now
    dx=mix(dx,mx,.074);dy=mix(dy,my,.074)
    power=mix(power,active?1:0,.09)
    t+=delta*(1+power*.85+(now-lastTap<650?1.25:0))
    draw()
  }
  if(offline){
    resize()
    return {at(seconds){t=seconds;draw()}}
  }
  canvas.parentElement.addEventListener('pointermove',e=>{
    if(!w||!h||paused)return
    mx=(e.clientX/w-.5)*2;my=(e.clientY/h-.5)*2
  })
  canvas.addEventListener('pointerdown',()=>{lastTap=performance.now()})
  for(const c of clouds){
    c.el.addEventListener('pointerenter',()=>{hover=c.id;if(paused)draw()})
    c.el.addEventListener('pointerleave',()=>{hover='';if(paused)draw()})
  }
  new ResizeObserver(resize).observe(canvas)
  resize();requestAnimationFrame(animate)
  return {
    pause(v){paused=v;draw()},
    get paused(){return paused},
    set busy(v){active=v}
  }
}
