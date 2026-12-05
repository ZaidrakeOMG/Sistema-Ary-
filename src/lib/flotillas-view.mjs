// Browser-only filtering; no database writes or requests when changing filters.
export const normalize=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export const code=row=>Number(row.CodigoExpiracion??row.FechaExpiracion);
export const year=row=>2000+Math.floor(code(row)/100);
export const status=row=>row.EstadoTarjeta;
export function filterRows(rows,{search='',client='',state='',year:yr='',sort='oldest'}={}){
 const words=normalize(search).split(/\s+/).filter(Boolean);
 const matches=rows.filter(r=>{
  const haystack=normalize([r.NoCliente,r.NombreCompleto,r.NoVehiculo,r.NoTarjeta,r.Modelo,r.Placas,r.NumeroEconomico].join(' '));
  return (!client||String(r.NoCliente)===String(client))&&(!state||status(r)===state)&&(!yr||year(r)===Number(yr))&&words.every(w=>haystack.includes(w));
 });
 return matches.sort((a,b)=>sort==='client'?String(a.NombreCompleto??'').localeCompare(String(b.NombreCompleto??''),'es')||code(a)-code(b):sort==='newest'?code(b)-code(a):code(a)-code(b));
}
export function counts(rows){
 return {total:rows.length,clients:new Set(rows.map(r=>String(r.NoCliente))).size,expired:rows.filter(r=>status(r)==='VENCIDA').length,current:rows.filter(r=>status(r)==='VENCE ESTE MES').length,valid:rows.filter(r=>status(r)==='VIGENTE').length};
}
export function clients(rows){
 const m=new Map();for(const r of rows){const k=String(r.NoCliente);if(!m.has(k))m.set(k,{id:k,name:String(r.NombreCompleto??'')});}
 return [...m.values()].sort((a,b)=>a.name.localeCompare(b.name,'es')||a.id.localeCompare(b.id,'es',{numeric:true}));
}
export function summary(rows){
 const groups=new Map();for(const r of rows){const k=String(r.NoCliente);if(!groups.has(k))groups.set(k,{id:k,name:r.NombreCompleto,rows:[]});groups.get(k).rows.push(r);}
 return [...groups.values()].map(({id,name,rows})=>({id,name,...counts(rows)})).sort((a,b)=>b.expired-a.expired||String(a.name).localeCompare(String(b.name),'es'));
}
