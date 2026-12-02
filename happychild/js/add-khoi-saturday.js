import {auth,db} from './firebase.js?v=20260826-5';
import {collection,getDocs,getDocsFromServer} from './data-observer.js?v=20261202-mirror1';
import {saveTemplate,saveSession} from './store-actions.js?v=20261202-mirror1';
import {listPending} from './local-pending.js?v=20261202-mirror1';
const $=id=>document.getElementById(id),rows=s=>s.docs.map(d=>({id:d.id,...d.data()}));
const dk=t=>t.toDate().toLocaleDateString('en-CA',{timeZone:'Asia/Bangkok'});
let input;
await auth.authStateReady();$('status').textContent=auth.currentUser?'Đã đăng nhập.':'Cần đăng nhập HappyChild local.';
$('inspect').onclick=async()=>{try{
 $('status').textContent='Đang đọc dữ liệu…';
 const [students,teachers,templates,weeks]=await Promise.all(['students','teachers','scheduleTemplates','weeks'].map(async n=>rows(await getDocsFromServer(collection(db,n)))));
 const candidates=students.filter(s=>s.active!==false&&!s.archived&&[s.fullName,s.shortName].some(n=>String(n||'').trim().toLocaleUpperCase('vi')==='KHÔI'));
 $('result').textContent=JSON.stringify({candidates,teachers:teachers.filter(t=>/TIÊN/i.test(t.fullName)),templates:templates.filter(t=>candidates.some(s=>s.id===t.studentId)&&t.active!==false)},null,2);
 if(candidates.length!==1)throw Error('Cần xác định đúng một học sinh Khôi.');
 const teacher=teachers.find(t=>t.active!==false&&/TIÊN/i.test(t.fullName));if(!teacher)throw Error('Không tìm thấy cô Tiên.');
 const selected=weeks.filter(w=>dk(w.endDate)>='2026-12-01');
 for(const w of selected){w.dateKey=new Date(w.startDate.toDate().getTime()+5*86400000).toLocaleDateString('en-CA',{timeZone:'Asia/Bangkok'});w.sessions=rows(await getDocsFromServer(collection(db,'weeks',w.id,'sessions')));}
 input={student:candidates[0],teacher,templates,weeks:selected};
 $('result').textContent=JSON.stringify({student:input.student.fullName,teacher:teacher.fullName,existingTemplates:templates.filter(t=>t.studentId===input.student.id&&t.active!==false).map(t=>({day:t.dayOfWeek+2,time:t.startTime,teacher:t.teacherId})),weeks:selected.map(w=>({id:w.id,date:w.dateKey,existing:w.sessions.filter(s=>s.studentId===input.student.id&&s.dateKey===w.dateKey)}))},null,2);
 $('status').textContent='Đã đọc lịch; chưa lưu.';$('apply').disabled=false;
 }catch(e){$('status').textContent=e.message;}};
$('apply').onclick=async()=>{if(!input)return;$('apply').disabled=true;const log=[];const {student,teacher,templates,weeks}=input;
 const slot={studentId:student.id,teacherId:teacher.id,dayOfWeek:5,startTime:'18:00',endTime:'19:00',capacity:1,active:true,note:'Thêm 1 buổi thứ 7 từ 01/12/2026 theo yêu cầu 02/12.'};
 const run=async(label,fn)=>{try{await fn();log.push({label,status:'Đã ghi Firebase'});}catch(e){log.push({label,status:e.code==='local/queued'?'ĐÃ LƯU LOCAL CHỜ ĐỒNG BỘ':'LỖI',message:e.message});if(e.code!=='local/queued')throw e;}};
 try{
 if(!templates.some(t=>t.active!==false&&t.studentId===student.id&&t.dayOfWeek===5&&t.startTime==='18:00'&&t.endTime==='19:00'&&t.teacherId===teacher.id))await run('Lịch mẫu thứ 7',()=>saveTemplate(slot,auth.currentUser));
 for(const w of weeks){if(w.dateKey<'2026-12-01')continue;if(w.sessions.some(s=>s.studentId===student.id&&s.dateKey===w.dateKey&&s.startTime==='18:00'&&s.endTime==='19:00'&&s.teacherId===teacher.id&&s.status!=='cancelled')){log.push({label:w.dateKey,status:'Đã có đúng buổi'});continue;}
 await run(w.dateKey,()=>saveSession(w.id,{...slot,dateKey:w.dateKey,type:'regular',status:'scheduled'},w.sessions,auth.currentUser));
 }
 const pending=await listPending(auth.currentUser.uid);$('result').textContent=JSON.stringify({results:log,savedPending:pending.filter(p=>log.some(l=>l.status.includes('LOCAL'))&&['saveTemplate','saveSession'].includes(p.name)).map(p=>({id:p.id,name:p.name,status:p.status,unknown:p.unknown,error:p.error}))},null,2);$('status').textContent=log.some(l=>l.status.includes('LOCAL'))?'Đã lưu yêu cầu trên thiết bị; CHƯA hoàn tất Firebase.':'Đã gửi; kiểm tra lịch lại để xác minh.';
 }catch(e){$('result').textContent=JSON.stringify(log,null,2);$('status').textContent='Chưa hoàn tất: '+e.message;}
};

if(auth.currentUser)document.getElementById('inspect').click();

