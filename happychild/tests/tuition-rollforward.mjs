import assert from 'node:assert/strict';
import {tuitionBillingStats,tuitionBillingBalance} from '../js/tuition-model.js';
import {tuitionExportRow} from '../js/tuition-export.js';
import {tuitionJpgData} from '../js/tuition-jpg.js';
const account={id:'a',studentId:'s',displayName:'Bé',months:{'2026-11':{balanceClose:{value:6,capturedAt:'2026-11-30T16:10:00Z'}},'2026-12':{unitFee:280000}}};
const base={registered:23,balance:99},compute=()=>({registered:20,absent:4,madeUp:1,actual:17});
for(const current of ['2026-11','2026-12']){
  const stats=tuitionBillingStats(account,'2026-12',base,compute,current);
  assert.equal(stats.balance,9,'6 closed November + 4 November absences - 1 November makeup');
  assert.equal(stats.balanceOpening,6);assert.equal(stats.balanceStatus,'rolled_forward');
  assert.equal(tuitionBillingBalance(account,'2026-12',stats,[],current).balance,9,'Repeated UI composition must not add attendance twice');
  assert.equal(stats.registered,23);
  assert.equal(tuitionJpgData({name:'Bé',month:'2026-12',stats,config:account.months['2026-12']}).balanceDisplay,'9');
}
const withOverrides={...account,months:{...account.months,'2026-12':{unitFee:280000,statsOverrides:{absent:0,madeUp:2}}}};
assert.equal(tuitionBillingStats(withOverrides,'2026-12',base,compute,'2026-12').balance,4,'Formula uses the same explicit attendance overrides as displayed columns');
assert.equal(tuitionBillingStats({...account,months:{...account.months,'2026-12':{statsOverrides:{balance:3}}}},'2026-12',base,compute,'2026-12').balance,3,'Preserve explicit manual balance');
assert.equal(tuitionBillingStats({...account,months:{...account.months,'2026-12':{balanceClose:{value:8,capturedAt:'2026-12-01'}}}},'2026-12',base,compute,'2026-12').balance,8,'Preserve own-month close');
assert.equal(tuitionBillingStats({months:{}},'2026-12',base,compute,'2026-12').balance,null,'Do not substitute live balance for missing November close');
assert.equal(tuitionBillingStats(account,'2026-12',base,()=>null,'2026-12').balance,null,'Wait for November attendance instead of assuming zero');
const excess=tuitionBillingStats(account,'2026-12',base,()=>({absent:0,madeUp:8}),'2026-12');
assert.equal(excess.balance,0);assert.equal(excess.balanceSurplus,2);
assert.equal(tuitionBillingStats(account,'2026-11',base,compute,'2026-12').balance,6,'Do not recalculate frozen history');
const sessions=[...Array.from({length:4},(_,i)=>({studentId:'s',dateKey:`2026-11-${String(i+1).padStart(2,'0')}`,startTime:'08:00',endTime:'09:00',type:'regular',status:'absent'})),{studentId:'s',dateKey:'2026-11-18',startTime:'08:00',endTime:'09:00',type:'makeup',status:'makeup_completed'}];
const row=tuitionExportRow(account,'2026-12',{students:[{id:'s',active:true,makeupBalance:99}],sessions,weeks:[],templates:[],holidays:[]},new Date('2026-12-01T12:00:00+07:00'));
assert.equal(row.balance,9);assert.equal(row.absent,4);assert.equal(row.madeUp,1);
console.log('PASS UI/Excel/JPG rollforward 6+4-1=9; overrides, frozen history, missing data and excess makeups');
