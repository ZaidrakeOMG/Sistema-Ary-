import {isAdmin} from './modules.mjs';
// Stable scanner keys; official labels and NoES are resolved from Polaris.
export const scannerStations=Object.freeze(['ARY I','ARY II','ARY III','ARY IV','ARY V','ARY VI','APCHE']);
export function stationKey(value){
 const s=String(value??'').trim().toUpperCase().replace(/_/g,' ');
 if(/\bAP(?:A)?CHE\b/.test(s))return 'APCHE';
 const m=s.match(/\bARY\b.*?\b(VI|IV|III|II|V|I|[1-6])\b/);
 if(!m)return '';
 const n=Number(m[1]);return 'ARY '+(n?['','I','II','III','IV','V','VI'][n]:m[1]);
}
export function mergeScannerStations(rows){
 const found=new Map();
 for(const row of rows||[]){
  const name=String(row.nombre_estacion??'').trim().slice(0,150),key=stationKey(name),no=Number(row.no_es);
  if(!key||!Number.isSafeInteger(no)||no<=0||no>2147483647)continue;
  if(!found.has(key))found.set(key,new Map());
  found.get(key).set(no,{key,name,noEs:no});
 }
 return scannerStations.map(key=>{
  const matches=found.get(key);
  return matches?.size===1?[...matches.values()][0]:{key,name:key,noEs:null};
 });
}
let cache=null,pending=null;
export async function scannerStationCatalog(){
 if(cache&&Date.now()-cache.at<60000)return cache.data;
 if(!pending)pending=(async()=>{
  let rows=[],warning='';
  try{
   const u=new URL(process.env.ARY_INVENTARIOS_URL||'http://127.0.0.1:18090');
   if(u.protocol!=='http:'||!['127.0.0.1','localhost'].includes(u.hostname))throw Error('Servicio de inventarios no local');
   const r=await fetch(new URL('/api/polaris/catalogo-estaciones',u),{signal:AbortSignal.timeout(18000),redirect:'error'});
   if(!r.ok)throw Error('HTTP '+r.status);
   const data=await r.json();if(!Array.isArray(data.stations))throw Error('Catálogo inválido');rows=data.stations;
  }catch(e){console.warn('Scanner catálogo estaciones:',e.name||'Error');}
  const stations=mergeScannerStations(rows);
  if(stations.some(s=>s.noEs===null))warning='Algunas estaciones no confirmaron su número NoES en Polaris. Puedes seleccionarlas por nombre.';
  const data={stations,warning};cache={at:Date.now(),data};return data;
 })().finally(()=>{pending=null;});
 return pending;
}
export function matchesStation(value,station){
 const s=String(value??'').trim();
 return !!s&&(stationKey(s)===station.key||(station.noEs!=null&&s===String(station.noEs))||(station.noEs!=null&&s===station.name));
}

export const scannerStationMarker='Scanner estaciones configuradas';
export const scannerStationPermission=key=>'Scanner estación: '+key;
export const scannerStationPermissions=[scannerStationMarker,...scannerStations.map(scannerStationPermission)];
// Existing accounts retain their prior access until an administrator explicitly saves a selection.
export function assignedScannerStations(apps){
 const a=Array.isArray(apps)?apps:[];
 return a.includes(scannerStationMarker)?scannerStations.filter(key=>a.includes(scannerStationPermission(key))):[...scannerStations];
}
export function allowedScannerStations(user){
 return isAdmin(user)?[...scannerStations]:assignedScannerStations(user?.apps);
}
