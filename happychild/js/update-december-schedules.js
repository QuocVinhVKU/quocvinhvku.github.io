import {auth,db} from './firebase.js?v=20260826-5';
import {onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js';
import {collection,doc,getDocsFromServer,getDocFromServer} from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js';
import {syncNovemberEnrollment} from './november-enrollment-sync.js?v=20261202-2';
import {DECEMBER_CHANGE_ID,DECEMBER_FROM,planDecemberSchedules} from './december-schedule-plan.js?v=20261202-2';
const $=id=>document.getElementById(id),rows=s=>s.docs.map(d=>({id:d.id,...d.data()}));
const dateKey=v=>v.toDate().toLocaleDateString('en-CA',{timeZone:'Asia/Bangkok'});
let preview=null;
onAuthStateChanged(auth,user=>{preview=null;$('apply').disabled=true;$('inspect').disabled=!user;$('authStatus').textContent=user?'Đã đăng nhập Firebase.':'Chưa đăng nhập HappyChild local.';});
async function inspect(){
 const [students,teachers,templates,weeks,leaves,holidays]=await Promise.all(['students','teachers','scheduleTemplates','weeks','teacherLeaves','holidays'].map(async name=>rows(await getDocsFromServer(collection(db,name)))));
 const relevant=[];for(const w of weeks.filter(w=>dateKey(w.endDate)>=DECEMBER_FROM))relevant.push({...w,startKey:dateKey(w.startDate),sessions:rows(await getDocsFromServer(collection(db,'weeks',w.id,'sessions')))});
 const historicalWeeks=[];for(const w of weeks.filter(w=>dateKey(w.startDate)<DECEMBER_FROM).sort((a,b)=>dateKey(b.startDate).localeCompare(dateKey(a.startDate))).slice(0,4))historicalWeeks.push({...w,startKey:dateKey(w.startDate),sessions:rows(await getDocsFromServer(collection(db,'weeks',w.id,'sessions')))});
 const input={students,teachers,templates,weeks:relevant,historicalWeeks,leaves,holidays};
 const candidates=students.filter(s=>/KHÁNH|GURU|MINH KEN|QUỐC KHANG|LÊ NGUYÊN/.test(s.fullName+' '+s.shortName));
 $('summary').textContent=JSON.stringify({students:candidates.map(s=>({id:s.id,name:s.fullName,short:s.shortName,active:s.active})),templates:templates.filter(t=>candidates.some(s=>s.id===t.studentId)),history:historicalWeeks.map(w=>({week:w.startKey,sessions:w.sessions.filter(s=>s.studentId==='student-sheet5-r43')})),sessions:relevant.map(w=>({week:w.startKey,sessions:w.sessions.filter(x=>candidates.some(s=>s.id===x.studentId)).map(x=>({id:x.id,studentId:x.studentId,teacherId:x.teacherId,dayOfWeek:x.dayOfWeek,dateKey:x.dateKey,startTime:x.startTime,endTime:x.endTime,type:x.type,status:x.status,sourceTemplateId:x.sourceTemplateId}))})),teachers:teachers.map(t=>({id:t.id,name:t.fullName}))},null,2);
 const marker=await getDocFromServer(doc(db,'auditLogs',`migration-${DECEMBER_CHANGE_ID}`));
 if(marker.exists())return {done:true,summary:marker.data().after,input};
 const plan=planDecemberSchedules(input);return {done:false,plan,input};
}
$('inspect').onclick=async()=>{ $('inspect').disabled=true;$('apply').disabled=true;$('status').textContent='Đang đọc dữ liệu thật…';try{preview=await inspect();$('summary').textContent=JSON.stringify(preview.done?{verified:true,students:preview.input.students.filter(s=>['NGUYỄN LÊ NGUYÊN','KHÁNH ĐAN','GURU','HỒ QUỐC KHANG'].includes(s.fullName)).map(s=>({name:s.fullName,templates:preview.input.templates.filter(t=>t.studentId===s.id&&t.active!==false).map(t=>({day:t.dayOfWeek+2,time:t.startTime,teacher:t.teacherId})),weeks:preview.input.weeks.map(w=>({week:w.startKey,sessions:w.sessions.filter(x=>x.studentId===s.id&&x.status!=='cancelled').map(x=>({date:x.dateKey,time:x.startTime,status:x.status}))}))}))}:{students:preview.plan.summary,operations:preview.plan.operations.length,weeks:preview.input.weeks.map(w=>w.startKey)},null,2);$('status').textContent=preview.done?'Đã có bản ghi lưu Firebase cho thay đổi này.':'Đã kiểm tra; chưa ghi Firebase.';$('apply').disabled=preview.done;}catch(e){$('status').textContent='Lỗi: '+e.message;}finally{$('inspect').disabled=!auth.currentUser;}};
$('apply').onclick=async()=>{
 if(!preview||preview.done||!auth.currentUser)return;$('apply').disabled=true;$('inspect').disabled=true;$('status').textContent='Đang đối chiếu và lưu nguyên khối lên Firebase…';
 try{
  await syncNovemberEnrollment(auth.currentUser,{id:DECEMBER_CHANGE_ID,label:'Khánh Đan, Guru và Hồ Quốc Khang',from:DECEMBER_FROM,planner:planDecemberSchedules,includeHistory:true,reconcileElapsed:true,reason:'Theo yêu cầu 02/12: từ 01/12/2026 đổi lịch Khánh Đan T2/4/6 19–20h, T3/5 18–19h cô Tiên; Guru 18–19h T2/4/6 cô Ngọc, T3/5/7 cô Quỳnh; Hồ Quốc Khang thế toàn bộ ca Minh Ken. Giữ lịch trước ngày hiệu lực.'});
  const verified=await inspect();if(!verified.done)throw Error('Chưa xác minh được nhật ký lưu Firebase.');
  const ids=new Set(verified.input.students.filter(s=>['KHÁNH ĐAN','KHÁNH ĐOAN','GURU','HỒ QUỐC KHANG','MINH KEN','NGUYỄN LÊ NGUYÊN'].includes(s.fullName)).map(s=>s.id));
  $('summary').textContent=JSON.stringify({changes:verified.summary,templates:verified.input.templates.filter(t=>ids.has(t.studentId)&&t.active!==false),weeks:verified.input.weeks.map(w=>({week:w.startKey,sessions:w.sessions.filter(s=>ids.has(s.studentId)&&s.dateKey>=DECEMBER_FROM&&s.status!=='cancelled').map(s=>({studentId:s.studentId,date:s.dateKey,time:s.startTime+'–'+s.endTime,teacherId:s.teacherId,status:s.status}))}))},null,2);
  $('status').textContent='ĐÃ LƯU FIREBASE VÀ ĐỌC LẠI XÁC MINH: đã cập nhật lịch mẫu và tất cả tuần đã tạo từ 01/12/2026.';
 }catch(e){$('status').textContent='Chưa hoàn tất: '+e.message;}finally{$('inspect').disabled=!auth.currentUser;}
};
