import {planNovemberEnrollment} from './november-enrollment-plan.js?v=20261202-1';
export const DEC7_FROM='2026-12-07',DEC7_ID='xiu-khang-dan-khoi-20261207-v1';
const norm=v=>String(v||'').trim().normalize('NFC').toLocaleUpperCase('vi').replace(/\s+/g,' ');
const find=(rows,names,label)=>{const found=rows.filter(r=>r.active!==false&&!r.archived&&[r.fullName,r.shortName].some(n=>names.map(norm).includes(norm(n))));if(found.length!==1)throw Error('Cần đúng một '+label+': '+names.join('/'));return found[0];};
export function dec7Changes(input){
 const teacherName=id=>{const t=input.teachers.find(t=>t.id===id&&t.active!==false);if(!t)throw Error('Không tìm thấy cô '+id);return t.fullName;};
 const source=s=>input.templates.filter(t=>t.studentId===s.id&&t.active!==false).map(t=>({dayOfWeek:t.dayOfWeek,startTime:t.startTime,endTime:t.endTime,teacher:teacherName(t.teacherId)}));
 const xiu=find(input.students,['XÍU'],'Xíu'),khang=find(input.students,['HỒ QUỐC KHANG','QUỐC KHANG'],'Quốc Khang'),dan=find(input.students,['KHÁNH ĐAN','KHÁNH ĐOAN'],'Khánh Đan'),khoi=find(input.students,['HOÀNG KHÔI','KHÔI'],'Hoàng Khôi');
 const xs=source(xiu);if(xs.length!==3||xs.some(t=>![0,2,4].includes(t.dayOfWeek)))throw Error('Lịch Xíu không phải 246; cần đối chiếu.');
 const danSlots=source(dan).filter(t=>![1,3].includes(t.dayOfWeek));
 const khoiSlots=source(khoi).filter(t=>!(t.dayOfWeek===5&&t.startTime==='18:00'));
 const slots=(days,time,teacher)=>days.map(dayOfWeek=>({dayOfWeek,startTime:time,endTime:String(Number(time.slice(0,2))+1).padStart(2,'0')+':00',teacher}));
 return [
 {name:xiu.fullName,from:DEC7_FROM,slots:xs.map(t=>({...t,dayOfWeek:t.dayOfWeek+1}))},
 {name:khang.fullName,from:DEC7_FROM,slots:[...slots([0,2,4],'15:00','Cô Hân'),...slots([1,3,5],'16:00','Cô Mai')]},
 {name:dan.fullName,from:DEC7_FROM,slots:[...danSlots,...slots([1,3],'18:00','Cô Ngân')]},
 {name:khoi.fullName,from:DEC7_FROM,slots:[...khoiSlots,...slots([5],'18:00','Cô Điểm')]},
 ];
}
export function planDec7(input,options={}){return planNovemberEnrollment(input,{...options,changes:dec7Changes(input),preserveEarlier:true,preserveAbsence:true,weekKeys:input.weeks.map(w=>w.startKey),idPrefix:DEC7_ID});}
