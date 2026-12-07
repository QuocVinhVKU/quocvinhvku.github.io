import {auth,db} from './firebase.js?v=20260826-5';
import {collection,doc,getDocsFromServer,getDocFromServer} from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js';
import {syncNovemberEnrollment} from './november-enrollment-sync.js?v=20261202-2';
import {DEC7_ID,DEC7_FROM,dec7Changes,planDec7} from './dec7-schedule-plan.js?v=1';
const $=id=>document.getElementById(id),rows=s=>s.docs.map(d=>({id:d.id,...d.data()})),dk=t=>t.toDate().toLocaleDateString('en-CA',{timeZone:'Asia/Bangkok'});
let preview;
await auth.authStateReady();
async function inspect(){
 if(!auth.currentUser)throw Error('Cần đăng nhập HappyChild local.');
 const [students,teachers,templates,weeks,leaves,holidays]=await Promise.all(['students','teachers','scheduleTemplates','weeks','teacherLeaves','holidays'].map(async n=>rows(await getDocsFromServer(collection(db,n)))));
 const selected=weeks.filter(w=>dk(w.endDate)>=DEC7_FROM);for(const w of selected){w.startKey=dk(w.startDate);w.sessions=rows(await getDocsFromServer(collection(db,'weeks',w.id,'sessions')));}
 const input={students,teachers,templates,weeks:selected,leaves,holidays};
 const marker=await getDocFromServer(doc(db,'auditLogs','migration-'+DEC7_ID));
 const names=['XÍU','HỒ QUỐC KHANG','KHÁNH ĐAN','KHÔI'],ids=new Set(students.filter(s=>names.includes(s.fullName)).map(s=>s.id));
 if(marker.exists())return {done:true,summary:students.filter(s=>ids.has(s.id)).map(s=>({name:s.fullName,templates:templates.filter(t=>t.studentId===s.id&&t.active!==false).map(t=>({day:t.dayOfWeek+2,time:t.startTime,teacher:teachers.find(x=>x.id===t.teacherId)?.fullName})),weeks:selected.map(w=>({week:w.startKey,sessions:w.sessions.filter(x=>x.studentId===s.id&&x.status!=='cancelled').map(x=>({date:x.dateKey,time:x.startTime,teacher:teachers.find(t=>t.id===x.teacherId)?.fullName,status:x.status}))}))}))};
 const plan=planDec7(input),final=templates.map(t=>({...t}));for(const op of plan.operations.filter(o=>o.path.startsWith('scheduleTemplates/'))){const id=op.path.split('/')[1],i=final.findIndex(t=>t.id===id);if(i>=0)final[i]={...final[i],...op.data};else final.push({id,...op.data});}
 const conflicts=[];
 for(const t of final.filter(t=>ids.has(t.studentId)&&t.active!==false))for(const other of final.filter(x=>x.active!==false&&x.studentId!==t.studentId&&x.teacherId===t.teacherId&&x.dayOfWeek===t.dayOfWeek&&x.startTime<t.endTime&&t.startTime<x.endTime)){conflicts.push({student:students.find(s=>s.id===t.studentId)?.fullName,other:students.find(s=>s.id===other.studentId)?.fullName,teacher:teachers.find(s=>s.id===t.teacherId)?.fullName,day:t.dayOfWeek+2,time:t.startTime});}
 return {done:false,plan,conflicts,summary:plan.summary,weeks:selected.map(w=>w.startKey)};
}
$('inspect').onclick=async()=>{try{$('status').textContent='Đang đọc Firebase…';preview=await inspect();$('result').textContent=JSON.stringify(preview.done?{verified:true,students:preview.summary}:{changes:preview.summary,weeks:preview.weeks,operations:preview.plan.operations.length,teacherConflicts:preview.conflicts},null,2);$('apply').disabled=preview.done||preview.conflicts.length>0;$('status').textContent=preview.done?'ĐÃ LƯU VÀ ĐỌC LẠI FIREBASE.':preview.conflicts.length?'Có lịch cô trùng cần đối chiếu; chưa lưu.':'Đã kiểm tra; chưa lưu.';}catch(e){$('status').textContent=e.message;}};
$('apply').onclick=async()=>{if(!preview||preview.done||preview.conflicts.length)return;$('apply').disabled=true;try{$('status').textContent='Đang lưu Firebase…';await syncNovemberEnrollment(auth.currentUser,{id:DEC7_ID,from:DEC7_FROM,label:'lịch từ 07/12',planner:planDec7,reason:'Yêu cầu 05/12/2026, hiệu lực 07/12: Xíu 357 giữ ca15h cô Hân; Quốc Khang 246 15h Hân,357 16h Mai; Khánh Đan 35 18h Ngân, giữ246; Khôi thứ7 18h Điểm,giữ246. Giữ lịch trước07/12.'});preview=await inspect();if(!preview.done)throw Error('Chưa xác minh được nhật ký.');$('result').textContent=JSON.stringify({verified:true,students:preview.summary},null,2);$('status').textContent='ĐÃ LƯU VÀ ĐỌC LẠI FIREBASE.';}catch(e){$('status').textContent='Chưa hoàn tất: '+e.message;}};
await $('inspect').onclick();
