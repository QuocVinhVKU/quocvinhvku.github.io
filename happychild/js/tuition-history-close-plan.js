import {validBalance} from './tuition-balance-policy.js';
import {importedCount} from './tuition-reconcile.js';
const validMonth=m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(m);
export function historicalCount(value){
  const count=importedCount(value);if(count!==null)return count;
  const text=String(value||'').trim().toLocaleLowerCase('vi');
  const madeUp=text.match(/^đã bù\s+(\d+)\s*(?:b\b|buổi\b)/),reason=text.match(/^(\d+)\s+(?:mẹ|bố|bé)(?=\s|$)/);
  if(madeUp||reason)return Number((madeUp||reason)[1]);
  const carriedDates=text.match(/^còn\s+(\d+)\s+buổi cũ\s*\+\s*(\d{1,2}(?:\s*,\s*\d{1,2})*)\/(\d{1,2})$/);
  if(carriedDates&&Number(carriedDates[3])>=1&&Number(carriedDates[3])<=12){const dates=carriedDates[2].split(',').map(Number);if(dates.every(d=>d>=1&&d<=31))return Number(carriedDates[1])+new Set(dates).size;}
  return null;
}
export function rollbackRecordedBalance(person,month,transactions,audits,asOf){
  if(!validBalance(person?.makeupBalance))return null;
  const [year,m]=month.split('-').map(Number),cutoff=Date.parse(`${month}-${new Date(year,m,0).getDate()}T23:59:59.999+07:00`),until=Date.parse(asOf);
  const time=v=>v?.toDate?+v.toDate():Date.parse(v),ledger=[],adjustments=[];
  for(const row of transactions){
    const at=time(row.createdAt);
    if(!Number.isFinite(at)||!Number.isSafeInteger(row.quantity))return null;
    if(at>cutoff&&at<=until)ledger.push({id:row.id,at,quantity:row.quantity});
  }
  const matched=new Set();
  for(const log of audits){
    const before=log.before?.makeupBalance,after=log.after?.makeupBalance;
    if(before===undefined&&after===undefined)continue;
    const at=time(log.createdAt);
    if(!validBalance(before)||!validBalance(after)||!Number.isFinite(at))return null;
    if(at<=cutoff||at>until)continue;
    const delta=after-before,duplicate=ledger.find(t=>!matched.has(t.id)&&t.at===at&&t.quantity===delta);
    if(duplicate)matched.add(duplicate.id);else adjustments.push({id:log.id,quantity:delta});
  }
  const delta=ledger.reduce((s,t)=>s+t.quantity,0)+adjustments.reduce((s,t)=>s+t.quantity,0),value=person.makeupBalance-delta;
  if(!validBalance(value))return null;
  return {value,source:'historical_posted_ledger_rollback',evidence:{anchorBalance:person.makeupBalance,anchorAt:asOf,cutoff:new Date(cutoff).toISOString(),netPostedChange:delta,ledgerIds:ledger.map(t=>t.id),adjustmentAuditIds:adjustments.map(a=>a.id)}};
}
export function planTuitionHistoryClose(accounts,students,{through='2026-11',current='2026-11',recloseCurrent=false}={}){
  if(!validMonth(through)||through>current)throw Error('Chỉ chốt đến tháng hiện tại.');
  const plans=[],issues=[],kept=[],totals={};
  for(const account of accounts){
    const person=students.find(s=>s.id===account.studentId);
    const months=new Set([...Object.keys(account.months||{}),...(account.history||[]).map(h=>h.month)].filter(m=>validMonth(m)&&m<=through));
    if(person&&(!person.enrollmentStartDate||person.enrollmentStartDate.slice(0,7)<=through))months.add(through);
    for(const month of [...months].sort()){
      const config=account.months?.[month]||{},name=account.displayName||account.id;
      totals[month]=(totals[month]||0)+1;
      const currentValue=validBalance(config.statsOverrides?.balance)?config.statsOverrides.balance:person?.makeupBalance;
      if(validBalance(config.balanceClose?.value)&&config.balanceClose.capturedAt&&!(recloseCurrent&&month===current&&validBalance(currentValue)&&currentValue!==config.balanceClose.value)){kept.push({accountId:account.id,name,month,value:config.balanceClose.value});continue;}
      let value=null,source='',evidence={};
      if(validBalance(config.statsOverrides?.balance)){value=config.statsOverrides.balance;source='manual_stats_override';}
      else if(month===current&&person&&validBalance(person.makeupBalance)){value=person.makeupBalance;source='student_balance_at_close';}
      else if(config.balanceRecovery&&validBalance(config.balanceRecovery.value)&&config.balanceRecovery.source){value=config.balanceRecovery.value;source='historical_balance_recovery';evidence={recovery:config.balanceRecovery};}
      else{
        const history=(account.history||[]).filter(h=>h.month===month).sort((a,b)=>Number(b.sourceRow||0)-Number(a.sourceRow||0))[0];
        if(history){
          const labels=(history.labels||[]).map(v=>String(v||'').toLocaleLowerCase('vi'));
          // This workbook explicitly records absence, made-up and waived counts.
          // Empty cells in these known columns mean zero, as in the legacy importer.
          if(labels[2]?.includes('vắng')&&labels[3]?.includes('đã bù')&&labels[4]?.includes('không bù')){
            const counts=[2,3,4].map(i=>historicalCount(history.values?.[i]));
            if(counts.every(v=>v!==null)&&counts.every(validBalance)){
              // Completed/extra makeups cannot create a negative number of
              // outstanding absences. Preserve the surplus as evidence.
              value=Math.max(0,counts[0]-counts[1]-counts[2]);source='imported_absence_less_makeup_and_waived';
              evidence={sourceRow:history.sourceRow||0,absent:counts[0],madeUp:counts[1],waived:counts[2],raw:history.values.slice(2,5)};
            }
          }
        }
        // Accept an explicitly dated snapshot only for the month it was captured.
        if(value===null&&validBalance(config.snapshot?.balance)&&String(config.snapshot.capturedAt||'').slice(0,7)===month){value=config.snapshot.balance;source='dated_month_snapshot';evidence={capturedAt:config.snapshot.capturedAt};}
        if(value===null&&person?.enrollmentStartDate&&month<person.enrollmentStartDate.slice(0,7)){value=0;source='before_enrollment';evidence={enrollmentStartDate:person.enrollmentStartDate};}
      }
      if(value===null){issues.push({accountId:account.id,name,month,reason:'Chưa đủ nguồn số dư hợp lệ; không lấy số dư hôm nay chốt ngược tháng cũ.',config,history:(account.history||[]).filter(h=>h.month===month).map(h=>({sourceRow:h.sourceRow||0,labels:h.labels||[],values:h.values||[]}))});continue;}
      plans.push({accountId:account.id,studentId:account.studentId||'',name,month,value,source,evidence});
    }
  }
  return {plans,issues,kept,totals};
}
