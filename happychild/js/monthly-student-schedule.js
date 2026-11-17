// Monthly entitlement is bounded by enrollment, not the first day of the month.
export function monthlyStudentSchedule(studentId,monthKey,students,templates){
  const person=students.find(s=>s.id===studentId)||{};
  const start=String(person.enrollmentStartDate||''),end=String(person.stoppedDate||'');
  const [year,month]=monthKey.split('-').map(Number),days=new Date(year,month,0).getDate();
  const slots=templates.filter(t=>t.studentId===studentId&&t.active!==false);
  const result=[];
  for(let day=1;day<=days;day++){
    const dateKey=`${monthKey}-${String(day).padStart(2,'0')}`;
    if(start&&dateKey<start||end&&dateKey>=end)continue;
    const dayOfWeek=(new Date(year,month-1,day,12).getDay()+6)%7;
    const seen=new Set();
    for(const slot of slots){
      if(Number(slot.dayOfWeek)!==dayOfWeek||slot.effectiveFrom&&dateKey<slot.effectiveFrom||slot.effectiveTo&&dateKey>slot.effectiveTo)continue;
      const key=`${slot.startTime}|${slot.endTime}`;
      if(seen.has(key))continue;
      seen.add(key);result.push({...slot,dateKey});
    }
  }
  return result;
}
