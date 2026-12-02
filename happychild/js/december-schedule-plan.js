import {planNovemberEnrollment} from './november-enrollment-plan.js?v=20261202-1';
export const DECEMBER_CHANGE_ID='december-four-students-20261202-v2';
export const DECEMBER_FROM='2026-11-30';
const CUTOVER='2026-12-01';
const slots=(days,time,teacher)=>days.map(dayOfWeek=>({dayOfWeek,startTime:time,endTime:`${String(Number(time.slice(0,2))+1).padStart(2,'0')}:00`,...(teacher?{teacher}:{})}));
const key=v=>String(v||'').normalize('NFC').trim().toLocaleUpperCase('vi').replace(/\s+/g,' ');
const matches=(rows,names)=>rows.filter(r=>!r.archived&&[r.fullName,r.shortName].some(n=>names.map(key).includes(key(n))));
const dateAt=(start,day)=>new Date(Date.parse(`${start}T12:00:00+07:00`)+day*86400000).toISOString().slice(0,10);
export function planDecemberSchedules(input,options={}){
  const nguyen=matches(input.students,['NGUYỄN LÊ NGUYÊN']);
  if(nguyen.length!==1)throw Error('Cần đúng một Nguyễn Lê Nguyên.');
  const source=input.templates.filter(t=>t.studentId===nguyen[0].id&&t.active!==false);
  if(!source.length||source.some(t=>t.teacherId!==source[0].teacherId||t.startTime!==source[0].startTime||t.endTime!==source[0].endTime))throw Error('Cần đối chiếu giờ và giáo viên Nguyễn Lê Nguyên.');
  const nguyenTeacher=input.teachers.find(t=>t.id===source[0].teacherId);
  const plan=planNovemberEnrollment(input,{...options,preserveEarlier:true,preserveAbsence:true,idPrefix:DECEMBER_CHANGE_ID,weekKeys:input.weeks.map(w=>w.startKey),changes:[
    {name:'KHÁNH ĐAN',aliases:['KHÁNH ĐOAN'],teacher:'CÔ TIÊN',from:CUTOVER,slots:[...slots([0,2,4],'19:00'),...slots([1,3],'18:00')]},
    {name:'GURU',from:CUTOVER,slots:[...slots([0,2,4],'18:00','CÔ NGỌC'),...slots([1,3,5],'18:00','CÔ QUỲNH')]},
    {name:'NGUYỄN LÊ NGUYÊN',from:DECEMBER_FROM,teacher:nguyenTeacher.fullName,slots:[0,1,2,3,4].map(dayOfWeek=>({dayOfWeek,startTime:source[0].startTime,endTime:source[0].endTime}))},
  ]});
  const oldMatches=matches(input.students,['MINH KEN']),newMatches=matches(input.students,['HỒ QUỐC KHANG']);
  if(oldMatches.length!==1||newMatches.length>1)throw Error('Cần đúng một hồ sơ Minh Ken và tối đa một hồ sơ Hồ Quốc Khang.');
  const old=oldMatches[0];let replacement=newMatches[0];
  if(!replacement){
    const id='student-ho-quoc-khang-20261201';
    if(input.students.some(s=>s.id===id))throw Error('Mã Hồ Quốc Khang đã được dùng cho học sinh khác.');
    replacement={id,fullName:'HỒ QUỐC KHANG',shortName:'HỒ QUỐC KHANG',birthday:'',parentPhone:'',color:old.color||'#e69b32',active:true,enrollmentStatus:'active',enrollmentStartDate:CUTOVER,stoppedDate:'',note:'Thế toàn bộ ca cố định Minh Ken từ 01/12/2026 theo yêu cầu.',makeupBalance:0};
    const {id:ignored,...data}=replacement;plan.operations.push({path:`students/${id}`,data,create:true});
  }else if(!replacement.active)plan.operations.push({path:`students/${replacement.id}`,data:{active:true,enrollmentStatus:'active',stoppedDate:''},create:false});
  let oldTemplates=input.templates.filter(t=>t.studentId===old.id&&t.active!==false);const templateMap=new Map();
  if(!oldTemplates.length){
    const prior=(input.historicalWeeks||[]).filter(w=>w.startKey<CUTOVER).sort((a,b)=>b.startKey.localeCompare(a.startKey)).find(w=>w.sessions.some(s=>s.studentId===old.id&&(s.type||'regular')==='regular'));
    if(prior)oldTemplates=prior.sessions.filter(s=>s.studentId===old.id&&(s.type||'regular')==='regular'&&s.status!=='cancelled').map(s=>({...s,id:`history-${s.dayOfWeek}`,historical:true}));
  }
  if(!oldTemplates.length)throw Error('Minh Ken chưa có lịch mẫu hoạt động để chuyển.');
  for(const t of oldTemplates){
    const existing=input.templates.find(x=>x.studentId===replacement.id&&x.active!==false&&x.dayOfWeek===t.dayOfWeek&&x.startTime===t.startTime&&x.endTime===t.endTime&&x.teacherId===t.teacherId);
    const id=existing?.id||`hqk-20261201-${t.id}`;templateMap.set(t.id,id);
    if(!existing)plan.operations.push({path:`scheduleTemplates/${id}`,create:true,data:{studentId:replacement.id,teacherId:t.teacherId,dayOfWeek:t.dayOfWeek,startTime:t.startTime,endTime:t.endTime,capacity:t.capacity||1,active:true,note:t.note||''}});
    if(!t.historical)plan.operations.push({path:`scheduleTemplates/${t.id}`,data:{active:false},create:false});
  }
  for(const week of input.weeks){
    const transferred=new Set();
    for(const s of week.sessions.filter(s=>s.studentId===old.id&&s.dateKey>=CUTOVER&&(s.type||'regular')==='regular'&&s.status!=='cancelled')){
      if(!['scheduled','attended','holiday'].includes(s.status))throw Error(`Buổi Minh Ken ngày ${s.dateKey} có số dư nghỉ cần đối chiếu trước khi chuyển.`);
      if(week.sessions.some(x=>x.studentId===replacement.id&&x.dateKey===s.dateKey&&!['absent','holiday','cancelled'].includes(x.status)&&x.startTime<s.endTime&&s.startTime<x.endTime))throw Error(`Hồ Quốc Khang có buổi khác trùng ngày ${s.dateKey}.`);
      const data={studentId:replacement.id};if(templateMap.has(s.sourceTemplateId))data.sourceTemplateId=templateMap.get(s.sourceTemplateId);
      plan.operations.push({path:`weeks/${week.id}/sessions/${s.id}`,data,create:false});transferred.add(`${s.dateKey}|${s.startTime}|${s.endTime}`);
    }
    for(const t of oldTemplates){
      const dateKey=dateAt(week.startKey,t.dayOfWeek),slot=`${dateKey}|${t.startTime}|${t.endTime}`;
      if(dateKey<CUTOVER||transferred.has(slot)||week.sessions.some(s=>s.studentId===replacement.id&&s.dateKey===dateKey&&s.startTime===t.startTime&&s.endTime===t.endTime&&s.status!=='cancelled'))continue;
      const holiday=(input.holidays||[]).find(h=>h.startDate<=dateKey&&h.endDate>=dateKey),id=templateMap.get(t.id);
      plan.operations.push({path:`weeks/${week.id}/sessions/template-${id}`,create:true,data:{studentId:replacement.id,teacherId:t.teacherId,dayOfWeek:t.dayOfWeek,startTime:t.startTime,endTime:t.endTime,capacity:t.capacity||1,dateKey,sourceTemplateId:id,type:'regular',status:holiday?'holiday':'scheduled',note:t.note||''}});
    }
  }
  plan.operations.push({path:`students/${old.id}`,data:{active:false,enrollmentStatus:'stopped',stoppedDate:CUTOVER},create:false});
  plan.summary.push({student:replacement.fullName,replaces:old.fullName,from:CUTOVER,slots:oldTemplates.map(t=>({dayOfWeek:t.dayOfWeek,startTime:t.startTime,endTime:t.endTime,teacherId:t.teacherId}))});
  return plan;
}

