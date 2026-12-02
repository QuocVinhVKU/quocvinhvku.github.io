import {MIRROR_FORMAT,validateBackup,mergeMirrorRows} from './local-mirror-merge.js';
const open=()=>new Promise((resolve,reject)=>{const r=indexedDB.open('happychild-pending-v1',1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('operations'))r.result.createObjectStore('operations',{keyPath:'id'});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
export async function exportLocalBackup(){
 const db=await open();try{return await new Promise((resolve,reject)=>{const tx=db.transaction('operations','readonly'),r=tx.objectStore('operations').getAll();r.onsuccess=()=>resolve({format:MIRROR_FORMAT,project:'happychild-bff96',createdAt:new Date().toISOString(),origin:location.origin,rows:r.result});r.onerror=()=>reject(r.error);});}finally{db.close();}
}
export async function importLocalBackup(payload){
 const incoming=validateBackup(payload),db=await open();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction('operations','readwrite'),store=tx.objectStore('operations'),r=store.getAll();let count=0;
  r.onsuccess=()=>{try{const before=r.result,merged=mergeMirrorRows(before,incoming),ids=new Set(merged.map(x=>x.id));for(const x of before)if(!ids.has(x.id))store.delete(x.id);for(const x of merged)store.put(x);count=merged.length;}catch(e){tx.abort();reject(e);}};
  tx.oncomplete=()=>{window.dispatchEvent(new Event('happychild-local-mirror-updated'));resolve(count);};tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Đã hủy nhập bản sao.'));
 });}finally{db.close();}
}
