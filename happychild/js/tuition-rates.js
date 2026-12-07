import {tuitionMoney} from './tuition-model.js?v=20261202-live2';
export function validateSessionRates(value){
 if(!Array.isArray(value)||value.length>24)throw Error('Đơn giá theo ca không hợp lệ.');
 const rates=value.map(r=>({startTime:String(r.startTime||''),unitFee:Number(r.unitFee),...(r.from?{from:String(r.from)}:{}),...(r.to?{to:String(r.to)}:{})}));
 for(const r of rates)if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.startTime)||!Number.isSafeInteger(r.unitFee)||r.unitFee<0||r.unitFee>100000000||[r.from,r.to].some(d=>d&&!/^\d{4}-\d{2}-\d{2}$/.test(d))||r.from&&r.to&&r.from>r.to)throw Error('Giờ, ngày hoặc đơn giá theo ca không hợp lệ.');
 for(let i=0;i<rates.length;i++)for(let j=i+1;j<rates.length;j++)if(rates[i].startTime===rates[j].startTime&&(rates[i].from||'0000')<=(rates[j].to||'9999')&&(rates[j].from||'0000')<=(rates[i].to||'9999'))throw Error('Đơn giá theo ca bị trùng khoảng ngày.');
 return rates;
}
const money=n=>new Intl.NumberFormat('vi-VN').format(n)+'đ';
export function tuitionFee(config,stats){
 if(!config.sessionRates?.length)return {...tuitionMoney(config.unitFee,stats.registered,Number(config.adjustment||0)),lines:[],rateLabel:config.unitFee==null?'—':money(config.unitFee),mixed:false};
 const rates=validateSessionRates(config.sessionRates),dates=stats.dates;
 if(!Array.isArray(dates)||dates.length!==stats.registered)throw Error('Thiếu ngày/giờ để tính học phí theo ca.');
 const groups=new Map();let monthly=0;
 for(const d of dates){const matches=rates.filter(r=>r.startTime===d.start&&(!r.from||d.date>=r.from)&&(!r.to||d.date<=r.to));const rate=matches[0]?.unitFee??config.unitFee;
 if(!Number.isSafeInteger(rate)||rate<0)throw Error('Thiếu đơn giá ca '+d.start+' ngày '+d.date);
 monthly+=rate;const key=d.start+'|'+rate;const g=groups.get(key)||{startTime:d.start,unitFee:rate,count:0,amount:0};g.count++;g.amount+=rate;groups.set(key,g);}
 const lines=[...groups.values()].sort((a,b)=>a.startTime.localeCompare(b.startTime)||a.unitFee-b.unitFee);
 return {monthly,total:monthly-Number(config.adjustment||0),lines,mixed:true,rateLabel:lines.map(g=>g.startTime+' · '+g.count+' buổi × '+money(g.unitFee)).join('; ')};
}
