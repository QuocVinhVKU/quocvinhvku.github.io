import assert from 'node:assert/strict';
import {planNovemberEnrollment} from '../js/november-enrollment-plan.js';
const input={
  students:[{id:'haru',fullName:'Haru'},{id:'qm',fullName:'Quang Minh'},{id:'other',fullName:'Other'}],
  teachers:[{id:'thuy',fullName:'Cô Thuỳ'},{id:'quynh',fullName:'Cô Quỳnh'}],
  templates:[{id:'old-haru',studentId:'haru',teacherId:'quynh',dayOfWeek:0,startTime:'15:00',endTime:'16:00',active:true},{id:'other',studentId:'other',active:true}],
  weeks:['2026-11-09','2026-11-16'].map(startKey=>({id:`week-${startKey}`,startKey,sessions:[]})),
};
let plan=planNovemberEnrollment(input);
const sessions=plan.operations.filter(op=>op.path.includes('/sessions/'));
assert.equal(sessions.length,10);
assert.deepEqual(sessions.filter(s=>s.data.studentId==='haru').map(s=>s.data.dateKey),['2026-11-14','2026-11-17','2026-11-19','2026-11-21']);
assert.deepEqual(sessions.filter(s=>s.data.studentId==='qm').map(s=>s.data.dateKey),['2026-11-10','2026-11-12','2026-11-14','2026-11-17','2026-11-19','2026-11-21']);
assert.equal(plan.operations.filter(op=>op.path.startsWith('scheduleTemplates/')&&op.create).length,6);
assert.ok(!plan.operations.some(op=>op.path==='scheduleTemplates/other'));
assert.deepEqual(plan.operations.find(op=>op.path==='scheduleTemplates/old-haru').data,{active:false});
// Already recorded absences/attendance on the correct slot retain their status.
const copy=structuredClone(input);
copy.weeks[0].sessions.push({id:'recorded',studentId:'qm',teacherId:'quynh',dateKey:'2026-11-10',dayOfWeek:1,startTime:'16:00',endTime:'17:00',type:'regular',status:'absent',note:'Xin nghỉ'});
plan=planNovemberEnrollment(copy);
assert.equal(plan.operations.find(op=>op.path.endsWith('/recorded')).data.status,undefined);
copy.weeks[0].sessions[0].startTime='15:00';
assert.throws(()=>planNovemberEnrollment(copy),/cần đối chiếu/);
copy.weeks[0].sessions[0].status='attended';
plan=planNovemberEnrollment(copy);
assert.equal(plan.operations.find(op=>op.path.endsWith('/recorded')).data.startTime,'16:00');
assert.equal(plan.operations.find(op=>op.path.endsWith('/recorded')).data.status,undefined);
// Remove pre-enrollment Haru slots from these weeks without deleting history.
copy.weeks[0].sessions.push({id:'too-early',studentId:'haru',teacherId:'thuy',dateKey:'2026-11-10',dayOfWeek:1,startTime:'18:00',endTime:'19:00',status:'attended'});
assert.equal(planNovemberEnrollment(copy).operations.find(op=>op.path.endsWith('/too-early')).data.status,'cancelled');
assert.throws(()=>planNovemberEnrollment({...input,weeks:input.weeks.slice(0,1)}),/tuần/);
assert.throws(()=>planNovemberEnrollment({...input,students:[...input.students,{id:'duplicate',fullName:'Haru'}]}),/đúng một/);
assert.throws(()=>planNovemberEnrollment({...input,leaves:[{teacherId:'thuy',startDate:'2026-11-14',endDate:'2026-11-14',leaveType:'full_day'}]}),/nghỉ phép/);
// A second run has no session/template writes, even when opened on another day/device.
const saved=structuredClone(input);
for(const op of planNovemberEnrollment(input).operations){
  const id=op.path.split('/').at(-1);
  if(op.path.startsWith('scheduleTemplates/')){
    const old=saved.templates.find(t=>t.id===id);
    if(old)Object.assign(old,op.data);else saved.templates.push({id,...op.data});
  }else saved.weeks.find(w=>op.path.startsWith(`weeks/${w.id}/`)).sessions.push({id,...op.data});
}
assert.equal(planNovemberEnrollment(saved).operations.length,0);
console.log('PASS: fixed November weeks, enrollment dates, templates, preserved statuses, duplicate/missing/leave guards and idempotence');
const vanMy={students:[{id:'vm',fullName:'VÂN MY'}],teachers:[{id:'duong',fullName:'Cô Dương'}],templates:[{id:'vm-old',studentId:'vm',teacherId:'quynh',dayOfWeek:1,startTime:'16:00',endTime:'17:00',active:true}],weeks:['2026-11-09','2026-11-16','2026-11-23'].map(startKey=>({id:`week-${startKey}`,startKey,sessions:[]}))};
vanMy.weeks[0].sessions.push({id:'vm-recorded',studentId:'vm',teacherId:'quynh',dateKey:'2026-11-10',dayOfWeek:1,startTime:'16:00',endTime:'17:00',status:'absent',sourceTemplateId:'vm-old'});
const vmPlan=planNovemberEnrollment(vanMy,{changes:[{name:'VÂN MY',teacher:'CÔ DƯƠNG',from:'2026-11-09',startTime:'17:00',endTime:'18:00'}],weekKeys:vanMy.weeks.map(w=>w.startKey),idPrefix:'vm-correction',preserveEarlier:true,preserveAbsence:true});
assert.equal(vmPlan.operations.filter(op=>op.path.includes('/sessions/')).length,9);
const recorded=vmPlan.operations.find(op=>op.path.endsWith('/vm-recorded'));
assert.equal(recorded.data.teacherId,'duong');
assert.equal(recorded.data.startTime,'17:00');
assert.equal(recorded.data.status,undefined);
assert.ok(!vmPlan.operations.some(op=>op.path.startsWith('students/')));
console.log('PASS: Van My correction includes future saved weeks, keeps absence balance/status and replaces old templates');
