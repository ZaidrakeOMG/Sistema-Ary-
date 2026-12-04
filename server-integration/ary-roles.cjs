'use strict';
// Mount AFTER verified authentication and BEFORE the actual handler.
// loadActor and loadTarget must read fresh users from ARY's own user store, NOT Polaris.
const role = value => String(value || '').trim().toLowerCase().replace(/[ _-]/g, '');
const regular = value => ['usuario','user'].includes(role(value));
function createGuards({loadActor,loadTarget}) {
 if(typeof loadActor!=='function'||typeof loadTarget!=='function')throw Error('Missing user loaders');
 return function guard(action,targetEmail) {
  if(!['list','read','grant','password','activate','deactivate','delete','role','create'].includes(action))throw Error('Unknown action');
  return async(req,res,next)=>{
   try{
    const actor=await loadActor(req);
    if(!actor||actor.activo!==true&&actor.activo!==1)return res.sendStatus(403);
    const r=role(actor.rol), superAdmin=r==='superadmin';
    if(!superAdmin&&r!=='admin')return res.sendStatus(403);
    if(!superAdmin&&!['list','read','grant','password'].includes(action))return res.sendStatus(403);
    if(action!=='list'&&action!=='create'){
     const email=targetEmail(req);
     if(typeof email!=='string'||!email.trim())return res.sendStatus(400);
     const target=await loadTarget(email.trim().toLowerCase());
     if(!target)return res.sendStatus(404);
     if(!superAdmin&&!regular(target.rol))return res.sendStatus(403);
     if(['delete','deactivate','role'].includes(action)&&String(actor.correo).trim().toLowerCase()===String(target.correo).trim().toLowerCase())return res.sendStatus(403);
     // Handler must use this verified target, and protect the last active Super Admin atomically.
     req.aryTarget=target;
    }
    req.aryActor=actor;
    next();
   }catch(err){next(err)}
  };
 };
}
module.exports={createGuards,role};
