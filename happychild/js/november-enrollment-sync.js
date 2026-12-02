import {db} from './firebase.js?v=20260826-5';
import {collection,doc,getDocFromServer,getDocsFromServer,runTransaction,serverTimestamp,Timestamp} from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js';
import {encodeData,canonicalData} from './data-codec.js';
import {ENROLLMENT_CORRECTION_ID,ENROLLMENT_WEEKS,ENROLLMENT_CHANGES,planNovemberEnrollment} from './november-enrollment-plan.js?v=20261202-1';

const rows=snap=>snap.docs.map(s=>({id:s.id,...s.data()}));
const bangkokDate=value=>{
  if(!value?.toDate)throw Error('Ngày bắt đầu tuần không hợp lệ.');
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(value.toDate()).map(p=>[p.type,p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};
export async function syncNovemberEnrollment(user,correction=null){
  if(!user?.uid)throw Error('Cần đăng nhập để cập nhật lịch.');
  const correctionId=correction?.id||ENROLLMENT_CORRECTION_ID,label=correction?.label||'Haru và Quang Minh';
  const marker=doc(db,'auditLogs',`migration-${correctionId}`);
  if((await getDocFromServer(marker)).exists())return {updated:false};
  const guards=new Map();
  const keep=snap=>{guards.set(snap.ref.path,snap);return snap;};
  const [studentSnap,teacherSnap,templateSnap,weekSnap,leaveSnap,holidaySnap]=await Promise.all(['students','teachers','scheduleTemplates','weeks','teacherLeaves','holidays'].map(name=>getDocsFromServer(collection(db,name))));
  [studentSnap,teacherSnap,templateSnap,leaveSnap,holidaySnap].forEach(s=>s.docs.forEach(keep));
  const weeks=[];
  for(const snap of weekSnap.docs){
    const startKey=bangkokDate(snap.data().startDate);
    if(correction?.from?bangkokDate(snap.data().endDate)<correction.from:!ENROLLMENT_WEEKS.includes(startKey))continue;
    keep(snap);
    const sessions=await getDocsFromServer(collection(db,'weeks',snap.id,'sessions'));
    sessions.docs.forEach(keep);
    weeks.push({id:snap.id,startKey,sessions:rows(sessions)});
  }
  const options=correction?{changes:correction.changes,weekKeys:weeks.map(w=>w.startKey),idPrefix:correction.id,preserveEarlier:true,preserveAbsence:true,setEnrollmentStart:correction.setEnrollmentStart===true,reconcileElapsed:correction.reconcileElapsed===true,now:new Date().toISOString()}:{};
  if(correction&&!weeks.some(w=>w.startKey<=correction.from))throw Error(`Chưa có tuần chứa ngày ${correction.from}.`);
  const historicalWeeks=[];
  if(correction?.includeHistory)for(const snap of weekSnap.docs.filter(s=>bangkokDate(s.data().startDate)<correction.from).sort((a,b)=>bangkokDate(b.data().startDate).localeCompare(bangkokDate(a.data().startDate))).slice(0,4)){
    keep(snap);const sessions=await getDocsFromServer(collection(db,'weeks',snap.id,'sessions'));sessions.docs.forEach(keep);
    historicalWeeks.push({id:snap.id,startKey:bangkokDate(snap.data().startDate),sessions:rows(sessions)});
  }
  const input={students:rows(studentSnap),teachers:rows(teacherSnap),templates:rows(templateSnap),weeks,historicalWeeks,leaves:rows(leaveSnap),holidays:rows(holidaySnap)};
  const plan=correction?.planner?correction.planner(input,options):planNovemberEnrollment(input,options);
  for(const op of plan.operations)if(!guards.has(op.path))keep(await getDocFromServer(doc(db,op.path)));
  const signature=data=>canonicalData(encodeData(data,user.uid));
  const result=await runTransaction(db,async tx=>{
    if((await tx.get(marker)).exists())return {updated:false};
    const baseline=[...guards.values()];
    const current=await Promise.all(baseline.map(s=>tx.get(s.ref)));
    current.forEach((snap,i)=>{const old=baseline[i];if(snap.exists()!==old.exists()||snap.exists()&&signature(snap.data())!==signature(old.data()))throw Error(`Lịch vừa thay đổi; tải lại để cập nhật ${label}.`);});
    const stamp={updatedAt:serverTimestamp(),updatedBy:user.uid};
    for(const op of plan.operations){
      const {id,...data}=op.data;
      if(data.dateKey)data.date=Timestamp.fromDate(new Date(`${data.dateKey}T12:00:00+07:00`));
      if(op.create)tx.set(doc(db,op.path),{...data,...stamp,createdAt:serverTimestamp(),createdBy:user.uid});
      else tx.update(doc(db,op.path),{...data,...stamp});
    }
    for(const w of weeks)if(plan.operations.some(op=>op.path.startsWith(`weeks/${w.id}/sessions/`)))tx.update(doc(db,'weeks',w.id),{status:'active',summaryDirtyAt:serverTimestamp(),...stamp});
    tx.set(marker,{entityType:'scheduleTemplate',entityId:correctionId,action:'november_enrollment_corrected',before:{records:plan.operations.filter(op=>!op.create).map(op=>({path:op.path,data:guards.get(op.path).data()}))},after:{students:plan.summary,changedPaths:plan.operations.map(op=>op.path)},reason:correction?.reason||'Haru bắt đầu 14/11/2026; Quang Minh từ tuần 09/11. Sửa hai tuần 09/11, 16/11 và lịch mẫu thứ 3, 5, 7.',userId:user.uid,createdAt:serverTimestamp()});
    return {updated:true,changes:plan.operations.length};
  });
  if(!(await getDocFromServer(marker)).exists())throw Error(`Chưa xác minh được cập nhật ${label} trên Firebase.`);
  return result;
}
export const syncVanMyNovemberSchedule=user=>syncNovemberEnrollment(user,{
  id:'van-my-duong-17h-20261109-v1',label:'Vân My',from:'2026-11-09',
  changes:[{name:'VÂN MY',teacher:'CÔ DƯƠNG',from:'2026-11-09',startTime:'17:00',endTime:'18:00'}],
  reason:'Vân My chuyển sang thứ 3, 5, 7, 17:00–18:00 với cô Dương từ 09/11/2026, cùng mốc đổi lịch Quang Minh. Cập nhật lịch mẫu và các tuần đã tạo từ ngày này.',
});
export const reconcileNovemberEnrollmentReport=user=>syncNovemberEnrollment(user,{
  id:'haru-quang-minh-month-report-20261117-v2',label:'báo cáo Haru và Quang Minh',from:'2026-11-09',
  changes:ENROLLMENT_CHANGES,setEnrollmentStart:true,reconcileElapsed:true,
  reason:'Đối chiếu báo cáo tháng 11: lưu ngày nhập học Haru 14/11, Quang Minh 09/11; bổ sung lịch ở mọi tuần đã tạo từ 09/11; đối soát buổi thường đã qua giờ theo quy tắc Lịch tuần, giữ nguyên nghỉ/học bù.',
});
