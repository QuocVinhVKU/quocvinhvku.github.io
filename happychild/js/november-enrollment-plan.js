// Dates are fixed to the request made on 17/11/2026, never relative to login day.
export const ENROLLMENT_CORRECTION_ID='haru-quang-minh-20261117-v1';
export const ENROLLMENT_WEEKS=['2026-11-09','2026-11-16'];
export const ENROLLMENT_CHANGES=[
  {name:'HARU',teacher:'CÔ THÙY',from:'2026-11-14',startTime:'18:00',endTime:'19:00'},
  {name:'QUANG MINH',teacher:'CÔ QUỲNH',from:'2026-11-09',startTime:'16:00',endTime:'17:00'},
];
const key=value=>String(value||'').normalize('NFC').toLocaleUpperCase('vi').replaceAll('THUỲ','THÙY').trim().replace(/\s+/g,' ');
const dateAt=(start,day)=>new Date(Date.parse(`${start}T12:00:00+07:00`)+day*86400000).toISOString().slice(0,10);
const sameSlot=(a,b)=>a.dayOfWeek===b.dayOfWeek&&a.startTime===b.startTime&&a.endTime===b.endTime&&a.teacherId===b.teacherId;
const unique=(rows,name,label,aliases=[])=>{
  const names=new Set([name,...aliases].map(key));
  const matches=rows.filter(row=>[row.fullName,row.shortName].some(value=>names.has(key(value)))&&!row.archived);
  if(matches.length!==1||matches[0].active===false)throw Error(`Cần đúng một ${label} đang hoạt động: ${name}.`);
  return matches[0];
};
export function planNovemberEnrollment({students,teachers,templates,weeks,leaves=[],holidays=[]},options={}){
  const changes=options.changes||ENROLLMENT_CHANGES,weekKeys=options.weekKeys||ENROLLMENT_WEEKS,idPrefix=options.idPrefix||'enrollment-20261117';
  const operations=[],summary=[];
  for(const startKey of weekKeys)if(weeks.filter(w=>w.startKey===startKey).length!==1)throw Error(`Chưa tìm thấy đúng một tuần bắt đầu ${startKey}.`);
  for(const change of changes){
    const student=unique(students,change.name,'học sinh',change.aliases),teacher=change.teacher?unique(teachers,change.teacher,'giáo viên'):null;
    if(options.setEnrollmentStart&&student.enrollmentStartDate!==change.from)operations.push({path:`students/${student.id}`,data:{enrollmentStartDate:change.from},create:false});
    const slots=change.slots||[1,3,5].map(dayOfWeek=>({dayOfWeek,startTime:change.startTime,endTime:change.endTime}));
    if(new Set(slots.map(s=>s.dayOfWeek)).size!==slots.length||slots.some(s=>!Number.isInteger(s.dayOfWeek)||s.dayOfWeek<0||s.dayOfWeek>6||!/^\d{2}:00$/.test(s.startTime)||!/^\d{2}:00$/.test(s.endTime)||s.startTime>=s.endTime||s.endTime>'23:00'))throw Error('Lịch cố định phải có giờ hợp lệ và không trùng thứ.');
    const desired=slots.map(slot=>({id:`${idPrefix}-${student.id}-${slot.dayOfWeek}`,studentId:student.id,teacherId:slot.teacher?unique(teachers,slot.teacher,'giáo viên').id:teacher?.id,dayOfWeek:slot.dayOfWeek,startTime:slot.startTime,endTime:slot.endTime,capacity:1,active:true,note:''}));
    if(desired.some(slot=>!slot.teacherId))throw Error('Thiếu giáo viên cho lịch cố định.');
    // Keep matching template IDs so future week creation and existing references agree.
    const used=new Set();
    for(const target of desired){
      const old=templates.find(t=>t.studentId===student.id&&t.active!==false&&!used.has(t.id)&&sameSlot(t,target));
      if(old){target.id=old.id;used.add(old.id);}else{
        const collision=templates.find(t=>t.id===target.id);
        if(collision&&collision.studentId!==student.id)throw Error('Mã lịch mẫu đã được dùng bởi học sinh khác.');
        operations.push({path:`scheduleTemplates/${target.id}`,data:target,create:!collision});
      }
    }
    for(const old of templates.filter(t=>t.studentId===student.id&&t.active!==false&&!used.has(t.id)&&!desired.some(target=>target.id===t.id)))operations.push({path:`scheduleTemplates/${old.id}`,data:{active:false},create:false});
    for(const week of weeks.filter(w=>weekKeys.includes(w.startKey))){
      const regular=week.sessions.filter(s=>s.studentId===student.id&&(s.type||'regular')==='regular'&&s.status!=='cancelled'&&(!options.preserveEarlier||s.dateKey>=change.from));
      const usedSessions=new Set();
      for(const target of desired){
        const dateKey=dateAt(week.startKey,target.dayOfWeek);
        if(dateKey<change.from)continue;
        const onDate=regular.filter(s=>s.dateKey===dateKey&&!usedSessions.has(s.id));
        const exact=onDate.filter(s=>sameSlot(s,target));
        if(exact.length>1||(!exact.length&&onDate.length>1))throw Error(`Có nhiều buổi của ${change.name} ngày ${dateKey}; cần đối chiếu.`);
        const old=exact[0]||onDate[0];
        if(old)usedSessions.add(old.id);
        const changing=!old||!sameSlot(old,target);
        if(changing&&old&&(old.teacherLeaveAction||!(options.preserveAbsence?['scheduled','attended','absent']:['scheduled','attended']).includes(old.status)))throw Error(`Buổi ${change.name} ngày ${dateKey} có nghỉ/học bù hoặc cô thay; cần đối chiếu.`);
        if(changing&&leaves.some(l=>l.teacherId===target.teacherId&&l.startDate<=dateKey&&l.endDate>=dateKey&&(l.leaveType==='full_day'||l.startTime<target.endTime&&target.startTime<l.endTime)))throw Error(`Giáo viên có nghỉ phép ngày ${dateKey}.`);
        if(!old&&week.sessions.some(s=>s.studentId===student.id&&s.dateKey===dateKey&&!['absent','holiday','cancelled'].includes(s.status)&&s.startTime<target.endTime&&target.startTime<s.endTime))throw Error(`${change.name} có buổi khác trùng giờ ngày ${dateKey}.`);
        const id=old?.id||`template-${target.id}`;
        if(!old&&week.sessions.some(s=>s.id===id))throw Error(`Mã buổi ${id} đã tồn tại; cần đối chiếu.`);
        const data={studentId:student.id,teacherId:target.teacherId,dayOfWeek:target.dayOfWeek,startTime:target.startTime,endTime:target.endTime,capacity:old?.capacity||1,sourceTemplateId:target.id,dateKey};
        if(!old){
          const holiday=holidays.find(h=>h.startDate<=dateKey&&h.endDate>=dateKey);
          Object.assign(data,{type:'regular',status:holiday?'holiday':'scheduled',note:holiday?(holiday.name||'Nghỉ lễ'):'',...(holiday?{holidayId:holiday.id}:{})});
        }
        // Match the calendar's existing elapsed-session rule, including past weeks
        // backfilled after their normal auto-completion already ran.
        const elapsed=options.now&&Date.parse(`${dateKey}T${target.endTime}:00+07:00`)<=Date.parse(options.now);
        if(options.reconcileElapsed&&elapsed&&(!old||old.status==='scheduled')&&!old?.teacherLeaveAction&&data.status!=='holiday')data.status='attended';
        if(changing||old.sourceTemplateId!==target.id||data.status&&data.status!==old?.status)operations.push({path:`weeks/${week.id}/sessions/${id}`,data,create:!old});
      }
      // Preserve records for audit, cancel obsolete ordinary slots instead of deleting.
      for(const old of regular.filter(s=>!usedSessions.has(s.id))){
        if(old.teacherLeaveAction||!['scheduled','attended'].includes(old.status))throw Error(`Lịch cũ của ${change.name} ngày ${old.dateKey} có trạng thái cần đối chiếu.`);
        operations.push({path:`weeks/${week.id}/sessions/${old.id}`,data:{status:'cancelled'},create:false});
      }
    }
    summary.push(change.slots?{student:student.fullName,from:change.from,teacher:change.teacher||'Theo từng ca',slots:change.slots}:{student:change.name,from:change.from,teacher:change.teacher,startTime:change.startTime,endTime:change.endTime});
  }
  return {operations,summary};
}
