// Local canvas animation: no dependencies, network requests or sensitive data.
const TAU=Math.PI*2;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export function makeParticles(width,height,mode='waves',random=Math.random){
 const n=clamp(Math.round(width*height/(mode==='particles'?6600:8200)),20,76);
 return Array.from({length:n},()=>{const angle=random()*TAU,speed=25+random()*32;return {x:random()*width,y:random()*height,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,dx:0,dy:0,r:2+random()*2.7,phase:random()*TAU};});
}
export function advanceParticles(particles,width,height,dt,pointer,held=null){
 for(const p of particles){
  if(p===held)continue;
  let ax=0,ay=0;
  if(pointer){const x=p.x-pointer.x,y=p.y-pointer.y,d=Math.hypot(x,y);if(d<170){const f=(1-d/170)*850;const angle=d>0.001?Math.atan2(y,x):p.phase;ax=Math.cos(angle)*f;ay=Math.sin(angle)*f;}}
  const damp=Math.exp(-3.2*dt);p.dx=(p.dx+ax*dt)*damp;p.dy=(p.dy+ay*dt)*damp;
  p.x+=(p.vx+p.dx)*dt;p.y+=(p.vy+p.dy)*dt;
  if(p.x<0){p.x=0;p.vx=Math.abs(p.vx);p.dx=Math.abs(p.dx);}if(p.x>width){p.x=width;p.vx=-Math.abs(p.vx);p.dx=-Math.abs(p.dx);}
  if(p.y<0){p.y=0;p.vy=Math.abs(p.vy);p.dy=Math.abs(p.dy);}if(p.y>height){p.y=height;p.vy=-Math.abs(p.vy);p.dy=-Math.abs(p.dy);}
 }
}
export function waveY(x,width,height,index,t,pointer){
 const u=x/Math.max(1,width);let y=height*(.55+(index-8)*.031)+Math.sin(u*7.3+t*1.1+index*.16)*height*.18+Math.sin(u*12-t*.68+index*.12)*height*.08;
 if(pointer){const d=Math.abs(x-pointer.x);y+=(pointer.y-height/2)*.27*Math.exp(-d*d/34000);}
 return y;
}
function paint(ctx,width,height,mode,t,particles,pointer){
 ctx.clearRect(0,0,width,height);
 if(mode==='waves'){
  const g=ctx.createLinearGradient(0,height,width,0);g.addColorStop(0,'rgba(239,125,196,0.06)');g.addColorStop(.48,'rgba(246,157,212,0.34)');g.addColorStop(1,'rgba(255,228,248,0.82)');
  ctx.strokeStyle=g;
  for(let i=0;i<17;i++){ctx.beginPath();ctx.lineWidth=i%5===0?1.8:1;ctx.globalAlpha=.38+i*.035;for(let x=-12;x<=width+12;x+=8){const y=waveY(x,width,height,i,t,pointer);if(x===-12)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.stroke();}
  ctx.globalAlpha=1;
  for(let i=0;i<3;i++){const x=((t*(70+i*15)+i*width/3)%(width+80))-40;const y=waveY(x,width,height,3+i*5,t,pointer);ctx.fillStyle='rgba(255,225,246,0.82)';ctx.beginPath();ctx.arc(x,y,2.5,0,TAU);ctx.fill();}
 }
 // Nearby points form a subtle network; mouse repulsion is handled by advanceParticles.
 const link=mode==='particles'?112:88;
 for(let i=0;i<particles.length;i++){const a=particles[i];for(let j=i+1;j<particles.length;j++){const b=particles[j],d=Math.hypot(a.x-b.x,a.y-b.y);if(d<link){ctx.strokeStyle='rgba(255,188,229,'+((1-d/link)*.27)+')';ctx.lineWidth=.8;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}}}
 for(const p of particles){const near=pointer?Math.max(0,1-Math.hypot(p.x-pointer.x,p.y-pointer.y)/145):0;const alpha=.36+.25*(1+Math.sin(t*1.5+p.phase))*.5+near*.28;ctx.fillStyle='rgba(255,224,245,'+alpha+')';ctx.beginPath();ctx.arc(p.x,p.y,p.r+near*1.2,0,TAU);ctx.fill();if(pointer&&near>.1){ctx.strokeStyle='rgba(255,207,237,'+(near*.33)+')';ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(pointer.x,pointer.y);ctx.stroke();}}
 if(pointer){const r=105;const halo=ctx.createRadialGradient(pointer.x,pointer.y,0,pointer.x,pointer.y,r);halo.addColorStop(0,'rgba(255,170,222,.12)');halo.addColorStop(1,'rgba(255,170,222,0)');ctx.fillStyle=halo;ctx.fillRect(pointer.x-r,pointer.y-r,r*2,r*2);}
}
export function mountMotion(layer){
 if(layer.dataset.motionMounted)return;
 const host=layer.parentElement,canvas=layer.querySelector('canvas'),ctx=canvas?.getContext('2d');
 if(!host||!ctx)return;layer.dataset.motionMounted='true';
 const mode=layer.dataset.aryMotion,media=window.matchMedia('(prefers-reduced-motion: reduce)');
 let w=0,h=0,particles=[],pointer=null,held=null,t=0,last=null,frame=0;
 const point=e=>{const r=canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};};
 const inside=p=>p.x>=0&&p.x<=w&&p.y>=0&&p.y<=h;
 const interactive=e=>e.target?.closest?.('a,button,input,select,textarea,label,[contenteditable]');
 function draw(){if(w&&h)paint(ctx,w,h,mode,t,particles,pointer);}
 function stop(){if(frame)cancelAnimationFrame(frame);frame=0;last=null;layer.dataset.motionState='idle';}
 function tick(now){
  frame=0;if(document.hidden||!host.isConnected||!w||!h){stop();return;}
  const dt=last===null?0:Math.min(.05,(now-last)/1000);last=now;
  // Reduced-motion mode uses gentle drift; direct pointer interaction still works.
  const speed=media.matches&&!pointer&&!held?0.22:1;
  t+=dt*(media.matches ? .35 : 1);
  advanceParticles(particles,w,h,dt*speed,pointer,held?.particle);
  draw();frame=requestAnimationFrame(tick);
 }
 function start(){if(!frame&&!document.hidden&&host.isConnected&&w&&h){last=null;layer.dataset.motionState='running';frame=requestAnimationFrame(tick);}}
 function resize(){
  const rect=canvas.getBoundingClientRect(),nw=Math.round(rect.width),nh=Math.round(rect.height);
  if(nw<1||nh<1){w=0;h=0;stop();return;}
  const ratio=Math.min(window.devicePixelRatio||1,2);
  if(nw===w&&nh===h&&canvas.width===Math.round(nw*ratio)&&canvas.height===Math.round(nh*ratio)){start();return;}
  release();w=nw;h=nh;canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);ctx.setTransform(ratio,0,0,ratio,0,0);
  particles=makeParticles(w,h,mode);pointer=null;draw();start();
 }
 function release(e){if(!held||e&&held.id!==e.pointerId)return;const b=held.particle;held=null;b.dx=0;b.dy=0;host.classList.remove('ary-motion-dragging');}
 window.addEventListener('pointermove',e=>{
  const p=point(e);pointer=inside(p)?p:null;
  if(held&&held.id===e.pointerId){const b=held.particle;b.x=clamp(p.x+held.ox,0,w);b.y=clamp(p.y+held.oy,0,h);draw();}
  start();
 },{passive:true,capture:true});
 host.addEventListener('pointerdown',e=>{
  if(e.button!==0||held||interactive(e))return;const p=point(e);if(!inside(p))return;
  let best=null,distance=23;for(const b of particles){const d=Math.hypot(b.x-p.x,b.y-p.y);if(d<distance){best=b;distance=d;}}
  if(!best)return;held={particle:best,id:e.pointerId,ox:best.x-p.x,oy:best.y-p.y};host.classList.add('ary-motion-dragging');if(e.pointerType==='mouse')e.preventDefault();start();
 });
 window.addEventListener('pointerup',release,{passive:true,capture:true});window.addEventListener('pointercancel',release,{passive:true,capture:true});
 window.addEventListener('blur',()=>{pointer=null;release();});
 host.addEventListener('pointerleave',()=>{if(!held)pointer=null;});
 document.addEventListener('visibilitychange',()=>{if(document.hidden){pointer=null;release();stop();}else{resize();start();}});
 window.addEventListener('pageshow',()=>{resize();start();});
 if(typeof ResizeObserver==='function')new ResizeObserver(resize).observe(host);else window.addEventListener('resize',resize);
 resize();start();
}
