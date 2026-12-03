(()=>{'use strict';
 if(window.__aryWeeklyMeeting)return;window.__aryWeeklyMeeting=true;
 function update(){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Monterrey',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
 const n=k=>Number(parts.find(p=>p.type===k).value),local=new Date(Date.UTC(n('year'),n('month')-1,n('day'))),today=local.getUTCDay()===2;
 local.setUTCDate(local.getUTCDate()+(2-local.getUTCDay()+7)%7);
 const label=new Intl.DateTimeFormat('es-MX',{timeZone:'UTC',weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(local);
 document.querySelectorAll('[data-meeting-today],[data-meeting-reminder]').forEach(el=>el.hidden=!today);
 document.querySelectorAll('[data-meeting-next]').forEach(el=>el.textContent=label);
 }
 update();setInterval(update,60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)update()});
})();