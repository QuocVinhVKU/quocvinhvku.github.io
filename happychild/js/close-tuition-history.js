import {auth,db} from './firebase.js?v=20260826-5';
import {onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js';
import {collection,doc,query,where,getDocsFromServer,getDocFromServer,runTransaction,FieldPath,serverTimestamp} from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js';
import {planTuitionHistoryClose,rollbackRecordedBalance} from './tuition-history-close-plan.js?v=20261130-2';
import {encodeData,canonicalData} from './data-codec.js';
import {listPending} from './local-pending.js?v=20261105-pending4';
import {monthNow} from './tuition-model.js?v=20261130-carry1';
const $=id=>document.getElementById(id);
const rows=snap=>snap.docs.map(s=>({id:s.id,...s.data()}));
let data=null,plan=null;
onAuthStateChanged(auth,user=>{data=null;plan=null;$('close').disabled=true;$('authStatus').textContent=user?'Đã đăng nhập Firebase.':'Chưa đăng nhập trên địa chỉ này. Mở HappyChild local và đăng nhập trước.';$('inspect').disabled=!user;});
$('inspect').onclick=async()=>{
 $('inspect').disabled=true;$('status').textContent='Đang đọc trực tiếp Firebase…';
 try{
  const [accounts,students]=await Promise.all(['tuitionAccounts','students'].map(async name=>rows(await getDocsFromServer(collection(db,name)))));
  data={accounts,students,asOf:new Date().toISOString()};plan=planTuitionHistoryClose(accounts,students,{current:monthNow(),recloseCurrent:monthNow()==='2026-11'});
  const journal=new Map();
  for(const issue of plan.issues.filter(i=>!i.history.length)){
    const a=accounts.find(a=>a.id===issue.accountId),s=students.find(s=>s.id===a.studentId);if(!s)continue;
    if(!journal.has(s.id)){
      const [transactions,audits]=await Promise.all([getDocsFromServer(query(collection(db,'makeupTransactions'),where('studentId','==',s.id))),getDocsFromServer(query(collection(db,'auditLogs'),where('entityId','==',s.id)))]);
      journal.set(s.id,{transactions:rows(transactions),audits:rows(audits)});
    }
    const entries=journal.get(s.id),back=rollbackRecordedBalance(s,issue.month,entries.transactions,entries.audits,data.asOf);
    if(back){plan.plans.push({accountId:a.id,studentId:s.id,name:a.displayName,month:issue.month,...back});issue.resolved=true;}
  }
  plan.issues=plan.issues.filter(i=>!i.resolved);
  const months=new Map();
  for(const a of accounts)for(const month of new Set([...Object.keys(a.months||{}),...(a.history||[]).map(h=>h.month)])){
   if(month>'2026-11')continue;
   const c=a.months?.[month]||{},m=months.get(month)||{month,total:0,closed:0,manual:0,recovery:0,snapshot:0,imported:0};
   m.total++;if(c.balanceClose)m.closed++;if(Number.isSafeInteger(c.statsOverrides?.balance))m.manual++;if(c.balanceRecovery)m.recovery++;if(c.snapshot?.balance!=null)m.snapshot++;if(a.history?.some(h=>h.month===month))m.imported++;months.set(month,m);
  }
  const detail=a=>({id:a.id,name:a.displayName,studentId:a.studentId,balance:students.find(s=>s.id===a.studentId)?.makeupBalance,configs:a.months,history:(a.history||[]).filter(h=>h.month<='2026-11').map(h=>({month:h.month,sourceRow:h.sourceRow,labels:h.labels,values:h.values,feeLabels:h.feeLabels}))});
  const issueSummary=plan.issues.map(p=>{const a=accounts.find(a=>a.id===p.accountId),s=students.find(s=>s.id===a.studentId);return {name:p.name,month:p.month,student:{id:s?.id,enrollmentStartDate:s?.enrollmentStartDate,note:s?.note,createdAt:s?.createdAt?.toDate?.().toISOString(),active:s?.active,stoppedDate:s?.stoppedDate},laterCloses:Object.entries(a.months||{}).filter(([m,c])=>m>p.month&&c.balanceClose).map(([month,c])=>({month,value:c.balanceClose.value,source:c.balanceClose.source,reason:c.balanceClose.reason||''})).slice(0,2),config:{manual:p.config.statsOverrides?.balance,recovery:p.config.balanceRecovery,snapshot:p.config.snapshot?{balance:p.config.snapshot.balance,capturedAt:p.config.snapshot.capturedAt}:null},history:p.history.map(h=>({sourceRow:h.sourceRow,values:h.values.slice(1,8)}))};});
  $('summary').textContent=JSON.stringify({accounts:accounts.length,totalBills:Object.values(plan.totals).reduce((a,b)=>a+b,0),toClose:plan.plans.length,alreadyClosed:plan.kept.length,issues:issueSummary,ledgerReconciliations:plan.plans.filter(p=>p.source==='historical_posted_ledger_rollback'),dinhBao:plan.plans.filter(p=>p.name==='ĐÌNH BẢO'),novemberOpen:accounts.filter(a=>!a.months?.['2026-11']?.balanceClose).map(a=>({name:a.displayName,live:students.find(s=>s.id===a.studentId)?.makeupBalance,manual:a.months?.['2026-11']?.statsOverrides?.balance})),novemberDifferent:accounts.filter(a=>a.months?.['2026-11']?.balanceClose&&a.months['2026-11'].balanceClose.value!==students.find(s=>s.id===a.studentId)?.makeupBalance).map(a=>({name:a.displayName,live:students.find(s=>s.id===a.studentId)?.makeupBalance,closed:a.months['2026-11'].balanceClose.value,manual:a.months['2026-11'].statsOverrides?.balance}))},null,2);
  const pending=(await listPending(auth.currentUser.uid)).filter(p=>['tuition-month','tuition-balance'].includes(p.kind)&&p.month<='2026-11'&&!['protected','synced'].includes(p.status));
  $('status').textContent=`Đã đọc Firebase. Chưa ghi dữ liệu. Có ${plan.plans.length} phiếu đủ nguồn để chốt; ${plan.kept.length} đã chốt; ${plan.issues.length} cần đối chiếu; ${pending.length} thay đổi học phí local chưa đồng bộ.`;
  $('close').disabled=!plan.plans.length||pending.length>0;
 }catch(e){$('status').textContent='Lỗi: '+e.message;}finally{$('inspect').disabled=!auth.currentUser;}
};
$('close').onclick=async()=>{
 if(!data||!plan||!auth.currentUser)return;
 const uid=auth.currentUser.uid,signature=value=>canonicalData(encodeData(value,uid));
 const groups=[...new Set(plan.plans.map(p=>p.accountId))].map(id=>({account:data.accounts.find(a=>a.id===id),entries:plan.plans.filter(p=>p.accountId===id)}));
 $('close').disabled=true;$('inspect').disabled=true;let saved=0;
 try{
  for(let i=0;i<groups.length;i++){
   const {account,entries}=groups[i],student=data.students.find(s=>s.id===account.studentId),ref=doc(db,'tuitionAccounts',account.id),auditRef=doc(collection(db,'auditLogs'));
   await runTransaction(db,async tx=>{
    if(auth.currentUser?.uid!==uid)throw Error('Tài khoản đã thay đổi.');
    const current=await tx.get(ref),studentSnap=student?await tx.get(doc(db,'students',student.id)):null;
    if(!current.exists()||signature(current.data())!==signature(Object.fromEntries(Object.entries(account).filter(([key])=>key!=='id'))))throw Error(`Phiếu ${account.displayName} vừa thay đổi. Đọc lại để đối chiếu.`);
    if(student&&(!studentSnap.exists()||signature(studentSnap.data())!==signature(Object.fromEntries(Object.entries(student).filter(([key])=>key!=='id')))))throw Error(`Học sinh ${account.displayName} vừa thay đổi. Đọc lại để đối chiếu.`);
    const capturedAt=new Date().toISOString();
    const closes=entries.map(p=>({month:p.month,balanceClose:{value:p.value,capturedAt,studentId:account.studentId||'',closedBy:uid,source:p.source,reason:`Chốt theo yêu cầu ngày 30/11/2026, nguồn ${p.source}; giữ nguyên học phí và số dư học sinh.`,evidence:p.evidence,version:(account.months?.[p.month]?.balanceClose?.version||0)+1}}));
    const patch=[];
    for(const item of closes)patch.push(new FieldPath('months',item.month,'balanceClose'),item.balanceClose,new FieldPath('months',item.month,'revision'),(account.months?.[item.month]?.revision||0)+1);
    tx.update(ref,...patch,'updatedAt',serverTimestamp(),'updatedBy',uid);
    tx.set(auditRef,{entityType:'tuition',entityId:account.id,action:'tuition_history_balances_closed',before:{closes:entries.map(p=>({month:p.month,balanceClose:account.months?.[p.month]?.balanceClose||null}))},after:{closes},reason:'Theo yêu cầu: chốt các số dư có nguồn đối chiếu đến hết 11/2026; không đổi học phí, liên kết, lịch sử Excel hay số dư học sinh.',userId:uid,createdAt:serverTimestamp()});
   });
   const verified=await getDocFromServer(ref);
   if(!entries.every(p=>verified.data()?.months?.[p.month]?.balanceClose?.value===p.value))throw Error(`Chưa xác minh được phiếu ${account.displayName}; không thực hiện lại trước khi đọc Firebase.`);
   saved+=entries.length;$('status').textContent=`Đã lưu và xác minh ${saved}/${plan.plans.length} phiếu · ${i+1}/${groups.length} hồ sơ.`;
  }
  const accounts=rows(await getDocsFromServer(collection(db,'tuitionAccounts'))),remaining=planTuitionHistoryClose(accounts,data.students,{current:monthNow(),recloseCurrent:monthNow()==='2026-11'});
  $('status').textContent=`ĐÃ LƯU FIREBASE VÀ XÁC MINH: thêm ${saved} số dư chốt. Tổng ${remaining.kept.length}/${Object.values(remaining.totals).reduce((a,b)=>a+b,0)} phiếu đã chốt; còn ${remaining.issues.length} phiếu thiếu nguồn.`;
  $('summary').textContent=JSON.stringify({remaining:remaining.issues,unclosedButReady:remaining.plans,november:accounts.map(a=>({name:a.displayName,value:a.months?.['2026-11']?.balanceClose?.value,source:a.months?.['2026-11']?.balanceClose?.source})),dinhBao:accounts.filter(a=>a.displayName==='ĐÌNH BẢO').map(a=>a.months)},null,2);
 }catch(e){$('status').textContent=`Đã lưu và xác minh ${saved} phiếu. Dừng: ${e.message}`;}finally{$('inspect').disabled=!auth.currentUser;}
};
