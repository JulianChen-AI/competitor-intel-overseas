// Pure deterministic model. Currency is USD; rounding happens only at display/export.
export const fields = [
  ['price','实际到手售价','USD / 件'],['feeRate','平台佣金率','%'],
  ['purchase','采购成本','USD / 件'],['freight','头程及进口分摊','USD / 件'],
  ['fulfillment','仓储与配送','USD / 件'],['ads','广告分摊','USD / 单'],
  ['returns','预计退货损失','USD / 单'],['other','其他变动成本','USD / 件'],
];
export function numeric(value) {
  if (value === null || value === undefined || typeof value === 'boolean' || String(value).trim() === '') return null;
  const n = Number(value); return Number.isFinite(n) ? n : null;
}
export function calculate(input) {
  const values = {}, errors = [];
  for (const [key,label] of fields) {
    const v = numeric(input[key]);
    if (v === null || v < 0 || v > 1e9 || (key === 'feeRate' && v >= 100)) errors.push(label);
    values[key] = v;
  }
  if (errors.length) return {valid:false,errors};
  const {price,feeRate,purchase,freight,fulfillment,ads,returns,other} = values;
  const rate = feeRate / 100, fee = price * rate;
  const nonAdCosts = purchase + freight + fulfillment + returns + other;
  const profit = price - fee - nonAdCosts - ads;
  return {valid:true,values,fee,profit,margin:price ? profit / price : null,
    breakEven:(nonAdCosts + ads) / (1-rate), adCapacity:price-fee-nonAdCosts,
    costs:fee+nonAdCosts+ads};
}
export function compare(base, scenario, window) {
  const unit = calculate({...base,...scenario.overrides});
  const counts = ['days','daily','stock'].map(k=>numeric(window[k]));
  const daily = numeric(scenario.daily ?? window.daily);
  const extraUnits = numeric(scenario.extraUnits), surcharge = numeric(scenario.surcharge), setup = numeric(scenario.setup);
  const invalid = [...counts,daily,extraUnits,surcharge,setup].some(v=>v===null || v<0 || v>1e9)
    || !Number.isInteger(counts[0]) || counts[0] < 1 || !Number.isInteger(counts[2]) || !Number.isInteger(extraUnits);
  if (!unit.valid || invalid) return {valid:false,errors:unit.errors || ['窗口、销量或补货参数']};
  const demand = Math.floor(daily*counts[0]), sold = Math.min(demand,counts[2]+extraUnits);
  const rushSold = Math.min(extraUnits,Math.max(0,sold-counts[2]));
  const rushCost = extraUnits*surcharge;
  return {valid:true,unit,demand,sold,rushCost,setup,
    unsoldRushCost:(extraUnits-rushSold)*surcharge,
    effectiveUnit:sold ? unit.profit-rushSold*surcharge/sold : unit.profit,
    total:sold*unit.profit-rushCost-setup};
}
export function adBudget(input,targetProfit,conversion) {
  const r=calculate(input),target=numeric(targetProfit),rate=numeric(conversion);
  if(!r.valid||target===null||target<0||target>1e9)return {valid:false};
  const budget=r.adCapacity-target;
  return {valid:true,budget,cpc:budget>=0&&rate!==null&&rate>0&&rate<=100?Math.floor((budget*rate/100+1e-10)*100)/100:null};
}
// RFC 4180-style quoted cells, BOM and CRLF are supported. Malformed input is rejected.
export function parseCSV(text) {
  text=text.replace(/^\uFEFF/,'');
  const rows=[]; let row=[],cell='',quoted=false,closed=false;
  for(let i=0;i<text.length;i++) {
    const c=text[i];
    if(quoted) { if(c==='"') {if(text[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}} else cell+=c; }
    else if(c==='"') {if(cell || closed) throw Error('CSV 引号位置不正确'); quoted=true;}
    else if(c===',' || c==='\n' || c==='\r') {
      row.push(cell);cell='';closed=false;
      if(c!==','){if(row.some(v=>v.trim()))rows.push(row);row=[];if(c==='\r'&&text[i+1]==='\n')i++;}
    } else {if(closed)throw Error('CSV 引号后存在多余字符');cell+=c;}
  }
  if(quoted)throw Error('CSV 引号未闭合');
  row.push(cell);if(row.some(v=>v.trim()))rows.push(row);
  return rows;
}
export function readQuote(text, productId) {
  const rows=parseCSV(text), header=rows.shift()?.map(s=>s.trim());
  const expected=['商品ID','币种','项目','金额','来源'];
  if(!header || expected.some(k=>!header.includes(k)))throw Error('请使用模板列：商品ID、币种、项目、金额、来源');
  const result={},sources={};
  for(const row of rows) {
    if(row.length!==header.length)throw Error('CSV 行的列数不正确');
    const get=k=>row[header.indexOf(k)].trim();
    if(get('商品ID')!==productId)throw Error('报价单商品ID与当前商品不一致，请切换商品或修改报价单');
    if(get('币种')!=='USD')throw Error('当前版本仅接受 USD，请先将报价换算为 USD');
    const field=fields.find(([k,label])=>k===get('项目')||label===get('项目'));
    if(!field)throw Error('未知成本项目：'+get('项目'));
    const [key,label]=field, value=numeric(get('金额'));
    if(value===null||value<0||value>1e9||(key==='feeRate'&&value>=100))throw Error(label+'的金额无效');
    if(Object.hasOwn(result,key))throw Error('报价单存在重复项目：'+label);
    if(!get('来源'))throw Error(label+'缺少来源');
    result[key]=value;sources[key]=get('来源');
  }
  if(!Object.keys(result).length)throw Error('报价单没有数据');
  return {values:result,sources};
}
