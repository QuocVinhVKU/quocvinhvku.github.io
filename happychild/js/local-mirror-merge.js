export const MIRROR_FORMAT='happychild-local-backup-v1';
const kinds=new Set(['document-cache','data-action','tuition-month','tuition-balance','form-draft','sync-deletion','sync-conflict']);
const stable=v=>Array.isArray(v)?'['+v.map(stable).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}':JSON.stringify(v);
const content=row=>{const {mirrorReplica,mirrorUpdatedAt,...rest}=row;return stable(rest);};
const time=row=>row.mirrorUpdatedAt||row.savedAt;
const hash=text=>{let n=14695981039346656037n;for(const c of text)n=BigInt.asUintN(64,(n^BigInt(c.codePointAt(0)))*1099511628211n);return n.toString(16);};
export function validateBackup(payload){
 if(payload?.format!==MIRROR_FORMAT||payload.project!=='happychild-bff96'||!Array.isArray(payload.rows)||payload.rows.length>100000)throw Error('Bản sao không thuộc HappyChild.');
 const ids=new Set();
 for(const r of payload.rows){
  if(!r||typeof r.id!=='string'||r.id.length>10000||!r.uid||!kinds.has(r.kind)||!Number.isFinite(Date.parse(r.savedAt))||ids.has(r.id))throw Error('Bản sao có bản ghi không hợp lệ hoặc trùng mã.');
  if(r.kind==='sync-deletion'&&(!r.targetId||r.id!==`deleted:${r.targetId}`))throw Error('Dấu đã đồng bộ không hợp lệ.');
  if(r.kind==='document-cache'&&!r.id.startsWith(`cache:${r.uid}:`))throw Error('Bộ nhớ đệm sai tài khoản.');
  if(!['document-cache','sync-deletion','sync-conflict'].includes(r.kind)&&!r.id.startsWith(`${r.kind==='data-action'?'data':r.kind==='form-draft'?'draft':r.kind==='tuition-month'?'tuition':'tuition-balance'}:${r.uid}:`))throw Error('Yêu cầu sai tài khoản.');
  ids.add(r.id);
 }
 return payload.rows;
}
export function mergeMirrorRows(local,incoming){
 const rows=new Map(local.map(r=>[r.id,r]));
 for(const item of incoming){
  const old=rows.get(item.id);
  if(!old){rows.set(item.id,{...item,...(!['document-cache','sync-deletion','sync-conflict'].includes(item.kind)?{mirrorReplica:true}:{})});continue;}
  if(content(old)===content(item))continue;
  if(old.savedAt===item.savedAt&&(old.mirrorConflict||item.mirrorConflict)){
   if(!old.mirrorConflict)rows.set(item.id,{...item,mirrorReplica:true});
   continue;
  }
  if(time(item)>time(old))rows.set(item.id,{...item,mirrorReplica:old.mirrorReplica===true});
  else if(time(item)===time(old)&&!['document-cache','sync-deletion','sync-conflict'].includes(item.kind)){
   const variants=[old,item].sort((a,b)=>content(a).localeCompare(content(b)));
   rows.set(item.id,{...variants[0],status:'review',mirrorReplica:true,mirrorConflict:true,error:'Hai địa chỉ có bản lưu khác nhau cùng thời điểm; cần đối chiếu bản xung đột.'});
   const id=`review-conflict:${item.id}:${hash(content(variants[1]))}`;
   rows.set(id,{id,kind:'sync-conflict',uid:item.uid,savedAt:item.savedAt,title:'Bản xung đột được giữ nguyên',fields:variants[1],status:'manual'});
  }
 }
 for(const r of rows.values())if(r.kind==='sync-deletion'){
  const target=rows.get(r.targetId);
  if(target&&target.savedAt<=r.savedAt)rows.delete(r.targetId);
 }
 return [...rows.values()].sort((a,b)=>a.id.localeCompare(b.id));
}
