import {exportLocalBackup,importLocalBackup} from './local-mirror-store.js';
const ONLINE='https://www.zinhpixry.website',LOCAL='http://127.0.0.1:8080';
const peerOrigin=location.origin===ONLINE?LOCAL:location.origin===LOCAL?ONLINE:null;
const $=id=>document.getElementById(id),channel='happychild-local-mirror-v1';
let peer,nonce,busy=false,timer,lastSuccess=0;
const say=text=>{$('status').textContent=text;};
async function show(){
 const data=await exportLocalBackup(),owners=[...new Set(data.rows.map(r=>r.uid))];
 const details=owners.map(uid=>({account:uid,documents:data.rows.filter(r=>r.uid===uid&&r.kind==='document-cache').length,pending:data.rows.filter(r=>r.uid===uid&&!['document-cache','sync-deletion'].includes(r.kind)).map(r=>({id:r.id,type:r.kind,title:r.title||r.month,status:r.status,replica:!!r.mirrorReplica,savedAt:r.savedAt,values:r.values||r.fields||r.args}))}));
 $('summary').textContent=JSON.stringify({origin:location.origin,records:data.rows.length,accounts:details},null,2);return data;
}
function send(target,origin,type,payload){target.postMessage({channel,nonce,type,...payload},origin);}
async function exchange(){if(busy||!peer||peer.closed)return;busy=true;try{send(peer,peerOrigin,'exchange',{backup:await exportLocalBackup()});}catch(e){busy=false;say(e.message);}}
window.addEventListener('message',async event=>{
 if(event.origin!==peerOrigin||event.data?.channel!==channel)return;
 const data=event.data;
 if(!/^[a-f0-9-]{36}$/.test(data.nonce||''))return;
 const responder=location.hash===`#bridge=${data.nonce}`&&event.source===window.opener;
 if(responder&&data.type==='exchange'){
  try{await importLocalBackup(data.backup);event.source.postMessage({channel,nonce:data.nonce,type:'merged',backup:await exportLocalBackup()},event.origin);await show();say('Đã nhận bản sao; đang đợi phía còn lại xác nhận. Giữ cửa sổ này mở.');}catch(e){event.source.postMessage({channel,nonce:data.nonce,type:'error',message:e.message},event.origin);say(e.message);}return;
 }
 if(responder&&data.type==='ack'){say('Đã đồng bộ hai chiều lúc '+new Date().toLocaleTimeString('vi-VN')+'. Giữ hai cửa sổ mở để tiếp tục đồng bộ.');return;}
 if(event.source!==peer||data.nonce!==nonce)return;
 if(data.type==='merged'){
  try{await importLocalBackup(data.backup);await show();lastSuccess=Date.now();say('Đã đồng bộ hai chiều lúc '+new Date().toLocaleTimeString('vi-VN')+'.');send(peer,peerOrigin,'ack',{});}catch(e){say('Chưa đồng bộ: '+e.message);}finally{busy=false;}
 }else if(data.type==='error'){busy=false;say('Chưa đồng bộ: '+data.message);}
});
$('connect').onclick=()=>{
 if(!peerOrigin)return say('Chỉ hỗ trợ website chính thức và 127.0.0.1:8080.');
 nonce=crypto.randomUUID();peer=window.open(`${peerOrigin}/happychild/local-backup.html#bridge=${nonce}`,`happychild-local-mirror-${nonce}`);
 if(!peer)return say('Trình duyệt chặn cửa sổ kết nối. Cho phép mở cửa sổ rồi thử lại.');
 clearInterval(timer);lastSuccess=0;const started=Date.now();say('Đang kết nối… Nếu local chưa chạy, mở start-local.bat.');
 timer=setInterval(()=>{if(peer.closed){clearInterval(timer);say('Kết nối đã đóng. Bản sao đã nhận vẫn nằm trong trình duyệt.');return;}if(busy&&Date.now()-(lastSuccess||started)>15000)busy=false;exchange();if(!lastSuccess&&Date.now()-started>15000)say('Chưa kết nối được. Hãy mở start-local.bat và kiểm tra website đã có bản cập nhật.');},5000);
 exchange();
};
$('download').onclick=async()=>{try{const data=await exportLocalBackup(),url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=`happychild-backup-${new Date().toISOString().replaceAll(':','-')}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}catch(e){say(e.message);}};
$('upload').onchange=async event=>{try{const file=event.target.files[0];if(!file)return;if(file.size>50*1024*1024)throw Error('Tệp quá lớn (tối đa 50 MB).');await importLocalBackup(JSON.parse(await file.text()));await show();say('Đã nhập bản sao vào bộ nhớ trình duyệt. Chưa gửi Firebase.');}catch(e){say('Không nhập được: '+e.message);}event.target.value='';};
$('push').onclick=async()=>{
 $('push').disabled=true;
 try{
  const {auth}=await import('./firebase.js?v=20260826-5');await auth.authStateReady();const user=auth.currentUser;
  if(!user)throw Error('Hãy đăng nhập HappyChild tại địa chỉ này rồi thử lại.');
  const {listPending,updatePending}=await import('./local-pending.js?v=20261202-mirror1');
  const entries=(await listPending(user.uid)).filter(r=>r.mirrorReplica&&['data-action','tuition-month','tuition-balance'].includes(r.kind));
  for(const row of entries){if(row.mirrorConflict||['running','review','manual'].includes(row.status)||row.committed>0||row.ambiguous||row.unknown)continue;await updatePending({...row,mirrorReplica:false});}
  const {syncDataOutbox}=await import('./data-outbox.js?v=20261202-mirror1');
  const {syncPendingTuition}=await import('./tuition-pending-sync.js?v=20261202-mirror1');
  const data=await syncDataOutbox(user),tuition=await syncPendingTuition(user);await show();
  say(`Đã gửi và xác nhận: ${data.synced+tuition.synced} yêu cầu. Còn chờ/đối chiếu: ${data.pending+data.review+tuition.pending+tuition.conflicts}. Bản nháp và bản tài khoản khác được giữ nguyên.`);
 }catch(e){say('Chưa gửi được: '+e.message);}finally{$('push').disabled=false;}
};
show().then(()=>say('Đã đọc bản lưu ở '+location.origin+'. Chưa kết nối địa chỉ còn lại.')).catch(e=>say(e.message));

$('viewCache').onclick=async()=>{try{const data=await exportLocalBackup();$('summary').textContent=JSON.stringify(data.rows.filter(r=>r.kind==='document-cache'),null,2);say('Dữ liệu đã đọc và lưu trên thiết bị; có thể chưa bao gồm các tuần chưa từng mở.');}catch(e){say(e.message);}};
