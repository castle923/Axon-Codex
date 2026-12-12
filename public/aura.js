// A layered, point-sampled surface with oscillating latitude bands.
// The sky, currents, sphere and light scatter are separate rendering passes.
const tau = Math.PI * 2, {sin,cos,abs,pow} = Math
function random(seed){
  return ()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296)
}
function replaceSize(c,w,h){
  c.width=Math.round(w)
  c.height=Math.round(h)
}
function glow(g,x,y,w,h,tint,a){
  g.save()
  g.translate(x,y);g.scale(w,h)
  const grad=g.createRadialGradient(0,0,0,0,0,1)
  grad.addColorStop(0,tint);grad.addColorStop(.5,tint+'5c');grad.addColorStop(1,tint+'00')
  g.globalAlpha=a;g.fillStyle=grad;g.fillRect(-1,-1,2,2);g.restore()
}

const palette=['#58dbff','#5eb7fc','#6390ff','#7970fa','#9a73ff','#c486ff','#ed9def']
export function createAura(canvas,offline){
  const create=offline?.create||(()=>document.createElement('canvas'))
  const ctx=canvas.getContext('2d'),sky=create(),ink=create(),shine=create(),r=random(77077)
  const g=ink.getContext('2d'),haze=shine.getContext('2d')
  // Each ring follows a curved stratum, closer to the next near a bright fold.
  const layers=Array.from({length:119},(_,i)=>{
    const v=(i+.5)/119
    const p=(v-.5)*Math.PI
    const steps=Math.round(42+cos(p)*154)
    return {p,v,steps,phase:r()*.5,noise:Float32Array.from({length:steps*4},r)}
  })
  const sparks=Array.from({length:690},()=>[r(),r(),r(),r(),r()])
  let w=0,h=0,d=1,k=0,cx=0,cy=0,t=0,previous=0,busy=false,paused=false,alive=true
  let aim=0,lean=0,energy=0
  function resize(){
    w=offline?.width??canvas.clientWidth;h=offline?.height??canvas.clientHeight
    if(!w||!h)return
    d=offline?.scale||Math.min(2,Math.max(1.2,window.devicePixelRatio||1))
    k=Math.min(h*.351,w*.261,185)
    cx=w*.5;cy=h*.511
    replaceSize(canvas,w*d,h*d)
    replaceSize(sky,w*d,h*d);replaceSize(ink,w*d,h*d);replaceSize(shine,w*d/4,h*d/4)
    const s=sky.getContext('2d'),rand=random(1981)
    s.setTransform(d,0,0,d,0,0)
    glow(s,cx,cy,k*3.7,k*1.9,'#342988',.36)
    glow(s,cx-.52*k,cy,k*1.8,k*1.6,'#365ddb',.32)
    glow(s,cx+.64*k,cy+.2*k,1.8*k,k*1.55,'#8525c6',.28)
    s.globalCompositeOperation='lighter'
    for(let i=0;i<w*h/460;i++){
      const x=rand()*w,y=rand()*h
      const f=rand()**6,size=.28+f*1.32
      const lum=sin(Math.PI*y/h)**1.8
      s.fillStyle=i%3?'#abbcff':'#f8d6ff'
      s.globalAlpha=(.25+f*.62)*lum
      s.fillRect(x,y,size,size)
      if(f>.91)glow(s,x,y,5,5,'#9494ff',.38*lum)
    }
    draw()
  }
  function rivers(){
    const step=Math.max(w/410,2.5)
    for(const side of [-1,1]){
      const mix=g.createLinearGradient(0,0,side*w*.53,0)
      const color=side===1?'#bb77ff':'#6faaff'
      mix.addColorStop(0,color+'00');mix.addColorStop(.32,color+'cc')
      mix.addColorStop(.66,color+'89');mix.addColorStop(1,color+'14')
      g.fillStyle=g.strokeStyle=mix
      for(let l=0;l<21;l++){
        const off=l/20-.5
        const phase=t*.39+off*2.08+side*.55
        const line=l%5===0
        g.beginPath()
        for(let x=step*l*.043;x<w*.53;x+=step){
          const u=x/k
          const y=k*(off*.46+.056*sin(u*4.8+phase*2)+side*.24*sin(2.8*u+phase)+.08*cos(5*off+u*2.4)+.09)
          if(line)g.lineTo(x*side,y)
          g.globalAlpha=.29+.36*sin(1.9*u+l*.39+t*.7)**4
          const size=.53+.56*cos(l*4.1+u+t*.9)**2
          g.fillRect(x*side,y,size,size)
        }
        if(line){g.globalAlpha=.22;g.lineWidth=.58;g.stroke()}
      }
    }
  }
  function surface(){
    const tilt=-.35+.12*sin(.36*t)+lean*.19
    g.save()
    g.rotate(tilt)
    const speed=t*.225, roll=sin(.42*t)*.24+.24
    const cr=cos(roll),sr=sin(roll)
    const colors=[]
    for(let i=0;i<42;i++)colors.push([])
    for(const {p,v,steps,phase,noise} of layers){
      const fold=cos(6.8*p+.78*sin(t*.32))
      const rowGlow=pow((1-fold)*.5,3)
      const a=p+.115*sin(6.8*p+.78*sin(t*.32))
      const pole=cos(a)
      for(let j=0;j<steps;j++){
        const angle=(j+phase)/steps*tau+speed
        const phi=angle+.52*sin(a*3.2-speed*1.7)+.14*cos(4*a+.53*t)
        const b=a+pole*(.29*sin(2*phi+2.3*a+.64*t)+.148*sin(3*phi-2*a-.34*t)+.075*sin(5*a+phi+.56*t))
        const o=noise[4*j], m=noise[4*j+1], n=noise[4*j+2], f=noise[4*j+3]
        const radius=.958+pole*(.056*sin(phi*3+2*b+.6*t)+.059*cos(phi*2-5*b-.31*t))+.014*cos(9*b+phi*3+t*.41)+.022*(o-.5)
        const u=radius*cos(b),x=cos(phi)*u,y=radius*sin(b),z=sin(phi)*u
        const yf=y*cr+z*sr,depth=z*cr-y*sr
        const perspective=1.02+.065*depth
        const px=x*k*perspective,py=yf*k*perspective
        const edge=1-abs(depth)*.87
        const tone=.49+.32*x+.23*yf+.125*sin(3.5*b-phi+t*.3)
        const color=Math.min(6,Math.max(0,Math.floor(7*tone)))
        const front=depth<0?.40:1.07
        const intensity=(.39+.38*rowGlow+.32*edge)*(.49+.59*n)*front
        const size=(.47+f**3*.93+.28*rowGlow)*(k/140)**.48
        const group=colors[color*6+Math.min(5,Math.floor(intensity*6))]
        group.push(px+(m-.5)*.64,py+(n-.5)*.64,size)
      }
    }
    for(let l=0;l<42;l++){
      const group=colors[l]
      g.fillStyle=palette[Math.floor(l/6)];g.globalAlpha=.11+(l%6)*.166
      for(let j=0;j<group.length;j+=3)g.fillRect(group[j],group[j+1],group[j+2],group[j+2])
    }
    g.restore()
  }
  function streamers(){
    // Interlacing ribbons sweep across the mid-plane and fall away at the limbs.
    const grad=g.createLinearGradient(-k,0,k,0)
    for(const [p,c] of [[0,'#60dcff00'],[.13,'#5acfff'],[.38,'#4395ff'],[.57,'#8f87ff'],[.78,'#d06dff'],[1,'#f595ff00']])grad.addColorStop(p,c)
    g.strokeStyle=g.fillStyle=grad
    for(let i=0;i<55;i++){
      const u=i/54,phase=u*2.6+.6*t
      g.beginPath()
      for(let j=0;j<=135;j++){
        const x=j/67.5-1
        const taper=1-x*x
        const y=.19*cos(4.52*x+.8*phase)-.32*x+.15*sin(4*x+phase*.67)+
          (.78*u-.42)*taper+.14*taper*sin(x*3.2+phase*2)+.06*cos(9*x+t)
        const X=x*k,Y=y*k
        g.lineTo(X,Y)
        if(j%2===0&&i%2===1){
          const s=.8+.78*sin(j+i*12.3)**4
          g.globalAlpha=.73;g.fillRect(X,Y,s,s)
        }
      }
      g.lineWidth=i%6===0?.93:.54
      g.globalAlpha=.17+.17*cos(phase*3)**2
      g.stroke()
    }
  }
  function halo(){
    for(const [a,b,c,e,j] of sparks){
      const angle=tau*a+t*(.035+.037*j)
      const radius=k*(.96+b**3*1.25+.03*sin(c*t+e*tau))
      const x=cos(angle)*radius,y=sin(angle)*radius
      const size=(.22+1.4*c*c)*(.65+.4*e)
      g.globalAlpha=(.33+.65*sin(e*tau+t*j)**2)*(1-b*.62)
      g.fillStyle=x<0?'#92c8ff':'#d7bbff'
      g.fillRect(x,y,size,size)
      if(c>.975)glow(g,x,y,3.9,3.9,'#859aff',.7)
    }
    for(const [a,rr,bb,phase,dir] of [[-.29,1.6,.52,.38,1],[.34,1.51,.72,2.36,-1],[-.41,1.33,.94,4.24,1]]){
      g.save()
      g.rotate(a)
      const grad=g.createLinearGradient(-rr*k,0,rr*k,0)
      grad.addColorStop(0,'#71caff');grad.addColorStop(.33,'#5fa4ff11')
      grad.addColorStop(.65,'#9483ff17');grad.addColorStop(1,'#e6a3ff')
      g.strokeStyle=grad;g.lineWidth=.7;g.globalAlpha=.40
      g.beginPath();g.ellipse(0,0,k*rr,k*bb,0,0,tau);g.stroke()
      for(const q of [phase+t*.14*dir,phase+Math.PI+t*.14*dir]){
        const x=cos(q)*rr*k,y=sin(q)*bb*k
        glow(g,x,y,9,9,x>0?'#e99bff':'#85bcff',.91)
        g.globalAlpha=.98;g.fillStyle='#fcffff'
        g.beginPath();g.arc(x,y,1.65,0,tau);g.fill()
      }
      g.restore()
    }
  }
  function draw(){
    if(!w||!h)return
    g.resetTransform();g.clearRect(0,0,ink.width,ink.height)
    g.setTransform(d,0,0,d,cx*d,cy*d)
    g.globalCompositeOperation='lighter'
    rivers()
    const size=1+.023*sin(t*.94)+energy*.096
    g.scale(size,size)
    glow(g,0,0,k*1.17,k*1.17,'#1e246a',.46)
    glow(g,-k*.66,-k*.23,.64*k,.86*k,'#1963cd',.32)
    glow(g,k*.51,k*.32,.79*k,.76*k,'#8d25c8',.31)
    surface();streamers()
    halo()
    haze.clearRect(0,0,shine.width,shine.height)
    haze.drawImage(ink,0,0,shine.width,shine.height)
    ctx.globalCompositeOperation='source-over'
    ctx.clearRect(0,0,canvas.width,canvas.height)
    ctx.drawImage(sky,0,0)
    ctx.globalCompositeOperation='lighter'
    ctx.globalAlpha=.58;ctx.drawImage(shine,0,0,canvas.width,canvas.height)
    ctx.globalAlpha=1;ctx.drawImage(ink,0,0)
  }
  if(offline){resize();return {at(seconds){t=seconds;draw()}}}
  function tick(now){
    if(!alive)return
    requestAnimationFrame(tick)
    if(paused||document.hidden||!w||!h){previous=now;return}
    if(now-previous<32)return
    lean+=(aim-lean)*.055
    energy+=((busy?1:0)-energy)*.1
    t+=Math.min(.09,(now-previous)/1000)*(1+energy*1.7)
    previous=now
    draw()
  }
  const ro=new ResizeObserver(resize)
  ro.observe(canvas)
  canvas.onpointermove=event=>{aim=event.offsetX/w-.5}
  canvas.onpointerleave=()=>{aim=0}
  resize();requestAnimationFrame(tick)
  return {
    pause(value){paused=value},
    set busy(v){busy=v},
    dispose(){alive=false;ro.disconnect()}
  }
}
