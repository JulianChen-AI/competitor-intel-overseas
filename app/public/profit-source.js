import {numeric,parseCSV} from './profit-engine.js';
export const sourceColumns=[['asin','商品ASIN'],['store','店铺'],['site','站点'],['currency','币种'],['start','周期开始'],['end','周期结束'],['feeRate','平台佣金率(%)'],['adSpend','广告总花费'],['orders','总订单数'],['units','销售件数'],['source','数据来源'],['updated','更新日期']];
const day=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
export const periodKey=r=>r.start+'~'+r.end;
export const sourceKey=r=>JSON.stringify([r.asin,r.store,r.site,r.currency,r.start,r.end]);
export function parseSourceCSV(text){
  const rows=parseCSV(text),head=rows.shift()?.map(v=>v.trim());
  if(!head||new Set(head).size!==head.length||sourceColumns.some(([,label])=>!head.includes(label)))throw Error('列名不匹配或重复，请使用自动预填数据模板');
  const records=[],seen=new Set();
  rows.forEach((row,index)=>{
    if(row.length!==head.length)throw Error(`第 ${index+2} 行列数不正确`);
    const r=Object.fromEntries(sourceColumns.map(([key,label])=>[key,row[head.indexOf(label)].trim()]));
    // Untouched template rows carry only product identity; they are not imported.
    if(['store','start','end','feeRate','adSpend','orders','units','source','updated'].every(k=>!r[k]))return;
    const fail=message=>{throw Error(`第 ${index+2} 行：${message}`);};
    if(!r.asin||!r.store||!r.source)fail('商品ASIN、店铺、数据来源不能为空');
    if(r.site!=='amazon.com'||r.currency!=='USD')fail('当前只支持 amazon.com / USD，请勿混入其他站点或币种');
    if(!day(r.start)||!day(r.end)||!day(r.updated)||r.start>r.end||r.updated<r.end)fail('日期须为 YYYY-MM-DD，开始不得晚于结束，更新日期不得早于周期结束');
    for(const k of ['feeRate','adSpend','orders','units']){
      if(r[k]===''){r[k]=null;continue;}
      const v=numeric(r[k]);
      if(v===null||v<0||v>1e9||(k==='feeRate'&&v>=100)||(['orders','units'].includes(k)&&!Number.isInteger(v)))fail(`${sourceColumns.find(c=>c[0]===k)[1]} 数值无效`);
      r[k]=v;
    }
    if(r.orders!==null&&r.units!==null&&r.units<r.orders)fail('销售件数不能少于总订单数');
    if(r.feeRate===null&&r.adSpend===null&&r.orders===null&&r.units===null)fail('请至少提供平台佣金率或广告/订单数据');
    const key=sourceKey(r);if(seen.has(key))fail('同商品、店铺、站点、币种、周期存在重复记录，请先汇总');seen.add(key);records.push(r);
  });
  if(!records.length)throw Error('模板尚未填写任何有效数据');
  return records;
}
export function mergeSources(serverRows,localRows){
  const rows=new Map(serverRows.map(r=>[sourceKey(r),r]));
  for(const r of localRows)rows.set(sourceKey(r),r);
  return [...rows.values()];
}
export function resolvePrefill(rows,{asin,store,site='amazon.com',currency='USD',period}){
  const matched=rows.filter(r=>r.asin===asin&&r.store===store&&r.site===site&&r.currency===currency&&periodKey(r)===period);
  if(matched.length!==1)return {values:{},sources:{},issues:[matched.length?'同口径出现多份记录，请先去重':'当前商品在所选店铺和周期暂无数据']};
  const r=matched[0],values={},sources={},issues=[];
  const provenance=`${r.source} · ${r.store} · ${r.start} 至 ${r.end} · 更新 ${r.updated}`;
  if(r.feeRate!==null){values.feeRate=r.feeRate;sources.feeRate=`自动预填 · ${provenance} · 明确佣金率 ${r.feeRate}%`;}else issues.push('缺平台佣金率');
  if(r.adSpend===null||r.orders===null||r.units===null)issues.push('缺广告总花费、总订单数或销售件数');
  else if(r.orders===0)issues.push('总订单数为 0，不能计算每单广告分摊');
  else if(r.units!==r.orders)issues.push('销售件数与订单数不同，当前一单一件模型不能自动套用');
  else {values.ads=r.adSpend/r.orders;sources.ads=`自动预填 · ${provenance} · ${r.adSpend} USD ÷ ${r.orders} 单（含自然订单）` ;}
  return {values,sources,issues,record:r};
}
// A refresh can replace managed fields, never manual or quote overrides.
export function applyPrefill(state,resolved){
  state.autoFields ||= {};
  for(const key of ['feeRate','ads']){
    if(state.autoFields[key]||numeric(state.costs[key])===null){
      state.costs[key]=resolved.values[key]??'';
      state.sources[key]=resolved.sources[key]||'来源缺失 · 待补充';
      state.autoFields[key]=true;
    }
  }
  return state;
}
