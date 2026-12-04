// Bubbles only render within the decorative login panel. No form or session access.
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const TAU=Math.PI*2;
const boundary=(v,size,r)=>size<r*2?size/2:clamp(v,r,size-r);
export function makeBubbles(w,h,random=Math.random){
 const count=clamp(Math.round(w*h/20000),8,19),scale=Math.min(1,Math.max(.55,h/420));
 return Array.from({length:count},(_,i)=>{
 const r=(12+random()*25)*scale,angle=random()*TAU,speed=9+random()*19;
 return {x:boundary(random()*w,w,r),y:boundary(random()*h,h,r),r,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,phase:random()*TAU,shade:i%3};
 });
}
export function pickBubble(bubbles,x,y){for(let i=bubbles.length-1;i>=0;i--){const b=bubbles[i];if(Math.hypot(x-b.x,y-b.y)<=b.r+5)return b;}return null;}
export function moveBubble(b,x,y,w,h){b.x=boundary(x,w,b.r);b.y=boundary(y,h,b.r);}
export function throwBubble(b,vx,vy){b.vx=clamp(vx,-230,230);b.vy=clamp(vy,-230,230);}
export function stepBubbles(bubbles,w,h,dt,t,mouse,held){
 for(const b of bubbles){
  if(b===held)continue;
  b.vx+=Math.cos(t*.75+b.phase)*8*dt;b.vy+=Math.sin(t*.9+b.phase)*8*dt;
  if(mouse){const dx=b.x-mouse.x,dy=b.y-mouse.y,d=Math.hypot(dx,dy),range=85+b.r;if(d>0.01&&d<range){const f=70*(1-d/range);b.vx+=dx/d*f*dt;b.vy+=dy/d*f*dt;}}
  const speed=Math.hypot(b.vx,b.vy);if(speed>29){const n=29+(speed-29)*Math.exp(-1.6*dt);b.vx*=n/speed;b.vy*=n/speed;}
  b.x+=b.vx*dt;b.y+=b.vy*dt;
  if(b.x<b.r||b.x>w-b.r){b.x=boundary(b.x,w,b.r);b.vx=b.x<=w/2?Math.abs(b.vx):-Math.abs(b.vx);}
  if(b.y<b.r||b.y>h-b.r){b.y=boundary(b.y,h,b.r);b.vy=b.y<=h/2?Math.abs(b.vy):-Math.abs(b.vy);}
 }
}
function paint(ctx,w,h,bubbles,held){
 ctx.clearRect(0,0,w,h);
 for(const b of bubbles){
 const {x,y,r}=b;const g=ctx.createRadialGradient(x-r*.35,y-r*.42,r*.04,x,y,r);
 const tint=['rgba(252,180,224,.32)','rgba(255,235,249,.26)','rgba(227,112,193,.36)'][b.shade];
 g.addColorStop(0,'rgba(255,247,252,.52)');g.addColorStop(.38,tint);g.addColorStop(.85,'rgba(191,66,145,.13)');g.addColorStop(1,'rgba(255,202,234,.28)');
 ctx.fillStyle=g;ctx.strokeStyle=b===held?'rgba(255,235,249,.95)':'rgba(255,218,241,.43)';ctx.lineWidth=b===held?1.6:1;
 ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill();ctx.stroke();
 ctx.strokeStyle='rgba(255,245,252,.50)';ctx.lineWidth=1.3;ctx.beginPath();ctx.arc(x,y,r*.76,3.7,4.8);ctx.stroke();
 }
}
export function mountLoginBubbles(layer){
 if(layer.dataset.mounted)return;
 const canvas=layer.querySelector('canvas'),toggle=layer.querySelector('button'),ctx=canvas?.getContext('2d');if(!ctx||!toggle)return;layer.dataset.mounted='true';
 const media=window.matchMedia('(prefers-reduced-motion: reduce)');
 let paused=media.matches,manual=false,visible=true,w=0,h=0,bubbles=[],mouse=null,drag=null,frame=0,last=0,t=0;
 function draw(){if(w&&h)paint(ctx,w,h,bubbles,drag?.bubble);}
 function stop(){if(frame)cancelAnimationFrame(frame);frame=0;last=0;}
 function tick(now){frame=0;if(paused||!visible||document.hidden)return;const dt=last?Math.min(.05,(now-last)/1000):0;last=now;t+=dt;stepBubbles(bubbles,w,h,dt,t,mouse,drag?.bubble);draw();frame=requestAnimationFrame(tick);}
 function start(){if(!frame&&!paused&&visible&&!document.hidden&&w&&h){last=0;frame=requestAnimationFrame(tick);}}
 function release(fling=false){if(!drag)return;const d=drag;drag=null;if(fling)throwBubble(d.bubble,d.vx,d.vy);else throwBubble(d.bubble,0,0);canvas.dataset.drag='false';if(canvas.hasPointerCapture?.(d.id))canvas.releasePointerCapture(d.id);draw();}
 function resize(){const rect=layer.getBoundingClientRect(),nw=Math.round(rect.width),nh=Math.round(rect.height),ratio=Math.min(window.devicePixelRatio||1,2);if(!nw||!nh){stop();return;}if(w===nw&&h===nh&&canvas.width===Math.round(nw*ratio)&&canvas.height===Math.round(nh*ratio))return;release();w=nw;h=nh;canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);ctx.setTransform(ratio,0,0,ratio,0,0);bubbles=makeBubbles(w,h);draw();start();}
 function pos(e){const r=canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};}
 canvas.addEventListener('pointerdown',e=>{if(drag||!e.isPrimary||e.button!==0)return;const p=pos(e),b=pickBubble(bubbles,p.x,p.y);if(!b)return;drag={bubble:b,id:e.pointerId,ox:b.x-p.x,oy:b.y-p.y,x:p.x,y:p.y,at:e.timeStamp,vx:0,vy:0};bubbles.splice(bubbles.indexOf(b),1);bubbles.push(b);canvas.setPointerCapture(e.pointerId);canvas.dataset.drag='true';draw();});
 canvas.addEventListener('pointermove',e=>{const p=pos(e);mouse=e.pointerType==='touch'?null:p;if(drag&&drag.id===e.pointerId){const dt=Math.max(.008,(e.timeStamp-drag.at)/1000);drag.vx=(p.x-drag.x)/dt;drag.vy=(p.y-drag.y)/dt;drag.x=p.x;drag.y=p.y;drag.at=e.timeStamp;moveBubble(drag.bubble,p.x+drag.ox,p.y+drag.oy,w,h);draw();}canvas.dataset.hover=String(!!pickBubble(bubbles,p.x,p.y));});
 canvas.addEventListener('pointerup',e=>{if(drag?.id===e.pointerId){if(e.timeStamp-drag.at>110){drag.vx=0;drag.vy=0;}release(true);}});
 canvas.addEventListener('pointercancel',e=>{if(drag?.id===e.pointerId)release();mouse=null;});
 canvas.addEventListener('lostpointercapture',e=>{if(drag?.id===e.pointerId)release();});
 canvas.addEventListener('pointerleave',()=>{mouse=null;canvas.dataset.hover='false';});
 function sync(){const label=paused?'Activar círculos':'Pausar círculos';toggle.setAttribute('aria-pressed',String(paused));toggle.setAttribute('aria-label',label);toggle.title=label;toggle.querySelector('path')?.setAttribute('d',paused?'M8 5l12 7-12 7z':'M9 5v14M15 5v14');if(paused){stop();draw();}else start();}
 toggle.addEventListener('click',()=>{manual=true;paused=!paused;mouse=null;sync();});
 media.addEventListener?.('change',e=>{if(!manual){paused=e.matches;sync();}});
 document.addEventListener('visibilitychange',()=>{if(document.hidden){release();mouse=null;stop();}else{resize();start();}});
 if(typeof ResizeObserver==='function')new ResizeObserver(resize).observe(layer);else window.addEventListener('resize',resize);
 if(typeof IntersectionObserver==='function')new IntersectionObserver(entries=>{visible=entries[0]?.isIntersecting??true;if(visible){resize();start();}else{release();stop();}}).observe(layer);
 sync();resize();start();
}
