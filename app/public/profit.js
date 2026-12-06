import {fields,numeric,calculate,compare,readQuote,adBudget} from '/profit-engine.js';
import {sourceColumns,parseSourceCSV,mergeSources,resolvePrefill,applyPrefill,periodKey} from '/profit-source.js';
const $=id=>document.getElementById(id);
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>Number.isFinite(n)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2}).format(n):'—';
const num=n=>Number.isFinite(n)?new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2}).format(n):'—';
const signed=n=>(n>0?'+':'')+money(n);
const stamp=()=>new Date().toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});
const storageKey='seller-profit-v1';
let products=[],state,versions=[],drafts={},pendingQuote=null,storageFailed=false;
let serverSources=[],localSources=[],selectedStore='',selectedPeriod='',sourceError='',sampleProducts=[];
const sourceStorageKey='seller-profit-source-v1';
const allSources=()=>mergeSources(serverSources,localSources);
const activeScope=()=>({store:selectedStore,period:selectedPeriod});
const draftKey=s=>s.productId==='VIDEO-DEMO'||!s.sourceScope?.store?s.productId:JSON.stringify([s.productId,s.sourceScope.store,s.sourceScope.period]);
function resolution(){return resolvePrefill(allSources(),{asin:state.productId,store:selectedStore,period:selectedPeriod});}
function rememberSource(){try{localStorage.setItem(sourceStorageKey,JSON.stringify({records:localSources,store:selectedStore,period:selectedPeriod}));}catch{notify('预填数据无法保存到浏览器，刷新后需要重新导入。');}}
function sourceControls(){
  const rows=allSources(),stores=[...new Set(rows.map(r=>r.store))].sort();
  if(!stores.includes(selectedStore))selectedStore=stores[0]||'';
  const periods=[...new Set(rows.filter(r=>r.store===selectedStore).map(periodKey))].sort().reverse();
  if(!periods.includes(selectedPeriod))selectedPeriod=periods[0]||'';
  $('source-store').innerHTML=stores.length?stores.map(s=>`<option value="${escape(s)}">${escape(s)}</option>`).join(''):'<option value="">尚无店铺数据</option>';
  $('source-period').innerHTML=periods.length?periods.map(s=>`<option value="${escape(s)}">${escape(s.replace('~',' 至 '))}</option>`).join(''):'<option value="">尚无统计周期</option>';
  $('source-store').value=selectedStore;$('source-period').value=selectedPeriod;
  $('source-store').disabled=!stores.length;$('source-period').disabled=!periods.length;
}
function sourceStatus(){
  const r=resolution();
  const manual=Object.keys(r.values).filter(k=>!state.autoFields?.[k]&&numeric(state.costs[k])!==null);
  $('source-use').disabled=currentProduct().demo||!Object.keys(r.values).length;
  $('source-summary').textContent=currentProduct().demo?'视频样例':sourceError?'来源加载失败':r.issues.length?r.issues.join('；'):`已匹配${manual.length?' · '+manual.length+' 项手动调整':''}`;
  $('source-status').textContent=currentProduct().demo?'视频样例独立使用演示假设，不套用店铺真实数据。':
    (sourceError?sourceError+'；':'')+(r.record?`匹配到 ${r.record.store} / ${r.record.start} 至 ${r.record.end}，更新 ${r.record.updated}。`:'尚未匹配：需要提供当前商品、店铺、站点和周期的数据。')+
    (r.issues.length?'待补充：'+r.issues.join('；')+'。':'平台佣金率与广告分摊可自动带入。')+
    (manual.length?'已保留手填/报价覆盖：'+manual.map(k=>fields.find(f=>f[0]===k)[1]).join('、')+'。':'');
}
async function fetchSource(){
  try{const response=await fetch('/api/profit/source'),data=await response.json();if(!response.ok)throw Error(data.message||'来源接口不可用');serverSources=data.records||[];sampleProducts=data.products||[];sourceError='';}
  catch(e){serverSources=[];sourceError='服务器来源未加载：'+e.message;}
}
const demo={id:'VIDEO-DEMO',name:'视频样例 · 智能指纹门锁',asin:'VIDEO-DEMO',site:'amazon.com',price:79,demo:true};
const scenarios=()=>[
  {id:'base',name:'原价方案',overrides:{},daily:null,extraUnits:0,surcharge:0,setup:0},
  {id:'promo',name:'促销降价',overrides:{},daily:null,extraUnits:0,surcharge:0,setup:0},
  {id:'rush',name:'加急补货',overrides:{},daily:null,extraUnits:0,surcharge:0,setup:0},
];
function notify(text,success=false){$('notice').textContent=text;$('notice').className='notice visible'+(success?' success':'');}
function persist(){
  drafts[draftKey(state)]=structuredClone(state);
  try{localStorage.setItem(storageKey,JSON.stringify({drafts,versions}));storageFailed=false;}catch{storageFailed=true;notify('浏览器存储不可用，本次修改仍可测算。请导出当前测算备份。');}
}
function initial(product){
  const costs=Object.fromEntries(fields.map(([k])=>[k,''])),sources={};
  costs.price=product.price??'';sources.price=product.price!=null?'商品快照 · '+(product.updated||'日期未提供'):'待补充';
  const w={days:'',daily:product.daily??'',stock:product.stock??''};
  const s={productId:product.id,sourceScope:product.demo?null:activeScope(),autoFields:{},costs,sources,window:w,targetProfit:0,conversion:'',windowSource:product.stock!=null?'库存 / 日销来自补货快照 '+product.stockDate:'缺少销量及库存，请补填',scenarios:scenarios()};
  if(product.marketSample){
    s.sources.price=`公开参考价 · ${product.updated} · ${product.priceSource}（非实际 Amazon 成交价）`;
    for(const [key,value] of Object.entries(product.testCosts||{})){s.costs[key]=value;s.sources[key]='模拟成本 · 仅用于测试，不是供应商报价';}
    s.window={days:24,daily:12,stock:180};s.windowSource='模拟库存与销量 · 仅用于测试';
    s.scenarios[1].overrides.price=Math.max(0,product.price-10);s.scenarios[1].daily=18;s.scenarios[2].extraUnits=300;s.scenarios[2].surcharge=7;
  }
  if(product.demo){
    s.costs={price:79,feeRate:15,purchase:24,freight:4,fulfillment:6,ads:10,returns:3,other:0};
    s.sources=Object.fromEntries(fields.map(([k])=>[k,'视频演示假设 · 非真实经营数据']));
    s.window={days:24,daily:12,stock:180};s.targetProfit=12;s.conversion=8;s.windowSource='视频演示假设 · 非实际库存';
    s.scenarios[1].overrides.price=69;s.scenarios[1].daily=18;
    s.scenarios[2].extraUnits=300;s.scenarios[2].surcharge=7;
  }
  return s;
}
function currentProduct(){return products.find(p=>p.id===state.productId)||demo;}
function choose(id){if(state)persist();const p=products.find(p=>p.id===id);if(!p)return;const fresh=initial(p);state=drafts[draftKey(fresh)]||fresh;if(!p.demo)applyPrefill(state,resolution());$('notice').className='notice';render();persist();rememberSource();}
function render(){
  const product=currentProduct();$('product').value=state.productId;
  $('product-meta').textContent=`${product.asin} · ${product.site} · USD`;
  $('data-note').textContent=product.demo||product.marketSample||selectedStore.includes('模拟')?'演示数据':'商品快照';
  sourceStatus();
  for(const key of ['days','daily','stock'])$(key).value=state.window[key];
  $('window-source').textContent=state.windowSource;
  $('target-profit').value=state.targetProfit??0;$('conversion').value=state.conversion??'';
  $('cost-fields').innerHTML=fields.map(([key,label,unit])=>`<div class="field-row"><label for="cost-${key}">${label}<span>${unit}</span></label><input id="cost-${key}" data-cost="${key}" type="number" min="0" max="${key==='feeRate'?'99.9999':'1000000000'}" step="any" value="${escape(state.costs[key])}" placeholder="待填写"></div>`).join('');
  $('source-details').innerHTML=fields.map(([key,label])=>`<div class="source-detail-row"><strong>${label}</strong><div class="field-source" id="source-${key}">${escape(state.sources[key]||'待补充')}</div></div>`).join('');
  renderComparison();updateResults();renderHistory();
}
function updateResults(){
  const result=calculate(state.costs);
  $('completeness').textContent=result.valid?'成本已齐全':`缺失 / 无效 ${result.errors.length} 项`;
  for(const [key,label] of fields)$('cost-'+key).classList.toggle('invalid',!result.valid&&result.errors.includes(label));
  const pending=result.valid?'':`请补齐：${result.errors.join('、')}`;
  const cards=[['单件预计贡献利润',result.profit,result.valid?`贡献率 ${result.margin===null?'—':(result.margin*100).toFixed(1)+'%'}`:pending],
    ['保本售价',result.valid?Math.ceil((result.breakEven-1e-10)*100)/100:null,'盈亏平衡点'],
    ['每单最多能承受的广告费',result.adCapacity,result.valid&&result.adCapacity<0?'当前售价无法保本':'保本广告预算']];
  $('metrics').innerHTML=cards.map(([title,value,sub])=>`<article class="metric"><div class="metric-title">${title}</div><div class="metric-value ${value<0?'negative':''}">${money(value)}</div><small>${escape(sub)}</small></article>`).join('');
  const budget=adBudget(state.costs,state.targetProfit??0,state.conversion);
  $('ad-plan-result').innerHTML=budget.valid?(budget.budget<0?'<span class="negative">当前成本下未达到目标利润</span>':`每单广告预算 <strong>${money(budget.budget)}</strong><span>点击出价上限 <strong>${money(budget.cpc)}</strong></span>${budget.cpc===null?'<small>填写转化率，即可计算点击出价上限</small>':''}`):'请补齐成本与目标利润';
  drawWaterfall(result);updateComparison();
}
function drawWaterfall(r){
  if(!r.valid){$('waterfall').innerHTML=`<div class="empty">填写成本，查看利润拆解<br><small>${escape(r.errors.join(' · '))}</small></div>`;$('chart-insight').textContent='待补齐 '+r.errors.length+' 项';return;}
  const values=[r.values.price,-r.fee,-r.values.purchase,-r.values.freight,-r.values.fulfillment,-r.values.returns,-r.values.ads,-r.values.other];
  const labels=['到手售价','平台佣金','采购','头程','仓配','退货损失','广告','其他','贡献利润'];
  let running=0;const bars=values.map((v,i)=>{const start=running;running+=v;return {start:i===0?0:start,end:running,v};});bars.push({start:0,end:r.profit,v:r.profit});
  const low=Math.min(0,...bars.map(b=>b.end)),high=Math.max(1,...bars.map(b=>b.start),...bars.map(b=>b.end));
  const y=v=>42+(high-v)/(high-low)*158,step=71,barWidth=49;
  let svg=`<svg viewBox="0 0 700 260" role="img" aria-label="每件成本瀑布图，单位美元；数据来源为当前成本卡"><text x="8" y="18" font-size="11" fill="#8590a3">USD / 件</text>`;
  for(let i=0;i<4;i++){const v=low+(high-low)*i/3;svg+=`<line x1="39" x2="690" y1="${y(v)}" y2="${y(v)}" stroke="#eef1f6"/><text x="34" y="${y(v)+4}" text-anchor="end" font-size="9" fill="#98a2b4">${Math.round(v)}</text>`;}
  svg+=`<line x1="39" x2="690" y1="${y(0)}" y2="${y(0)}" stroke="#bac5d6"/>`;
  bars.forEach((b,i)=>{const x=46+i*step,top=Math.min(y(b.start),y(b.end)),height=Math.max(2,Math.abs(y(b.start)-y(b.end))),color=i===0?'#1b2b48':i===8?(r.profit>=0?'#239467':'#ce4751'):'#cd9448';svg+=`<rect x="${x}" y="${top}" width="${barWidth}" height="${height}" rx="3" fill="${color}"/><text x="${x+barWidth/2}" y="${top-8}" text-anchor="middle" font-size="10" font-weight="600" fill="#3c4860">${b.v<0?'−':''}${Math.abs(b.v).toFixed(2)}</text><text x="${x+barWidth/2}" y="227" text-anchor="middle" font-size="10" fill="#78849a">${labels[i]}</text>`;if(i<7)svg+=`<line x1="${x+barWidth}" x2="${x+step}" y1="${y(b.end)}" y2="${y(b.end)}" stroke="#c6cfdd" stroke-dasharray="3 3"/>`;});
  $('waterfall').innerHTML=svg+'</svg>';
  const major=fields.filter(([k])=>!['price','feeRate'].includes(k)).map(([key,label])=>[label,r.values[key]]).concat([['平台佣金',r.fee]]).sort((a,b)=>b[1]-a[1])[0];
  $('chart-insight').textContent=`每件成本 ${money(r.costs)} · ${r.profit>=0?'贡献利润':'亏损'} ${money(Math.abs(r.profit))} · 最大成本项：${major[0]} ${money(major[1])}`;
}
function scenarioInput(s,key,value,placeholder='',integer=false,kind='scenario'){
  return `<input aria-label="${escape(s.name+' '+key)}" data-${kind}="${key}" data-id="${s.id}" type="number" min="0" max="${key==='feeRate'?'99.9999':'1000000000'}" step="${integer?'1':'any'}" value="${escape(value??'')}" placeholder="${escape(placeholder)}">`;
}
function renderComparison(){
  const ss=state.scenarios;
  const costRow=([key,label,unit])=>`<tr><td>${label}<span class="sr-only">${unit}</span></td>`+ss.map((s,i)=>`<td>${i===0?`<span data-base-cost="${key}"></span>`:scenarioInput(s,key,s.overrides[key],'继承成本卡',false,'override')}</td>`).join('')+'</tr>';
  const resultRow=([key,label])=>`<tr class="${['total','delta','verdict'].includes(key)?'result-row ':''}result-${key}"><td>${label}</td>`+ss.map(s=>`<td id="result-${s.id}-${key}">—</td>`).join('')+'</tr>';
  let html='<thead><tr><th>USD / 件</th>'+ss.map((s,i)=>`<th><div class="scenario-title"><input aria-label="方案名称" data-name="${s.id}" value="${escape(s.name)}" maxlength="30" ${i===0?'readonly':''}>${i?`<button data-remove="${s.id}" aria-label="删除${escape(s.name)}">×</button>`:''}</div></th>`).join('')+'</tr></thead><tbody>';
  html+=costRow(fields[0]);
  for(const pair of [['unit','单件贡献'],['sold','可售数量（件）'],['total','窗口总贡献'],['delta','相比原价'],['verdict','结论']])html+=resultRow(pair);
  html+='</tbody><tbody id="scenario-inputs" class="scenario-inputs"'+($('toggle-scenario-inputs').getAttribute('aria-expanded')==='true'?'':' hidden')+'>';
  html+=`<tr class="row-section"><td colspan="${ss.length+1}">成本与销量参数</td></tr>`;
  for(const field of fields.slice(1))html+=costRow(field);
  for(const [key,label,integer] of [['daily','日均销量（件）',false],['extraUnits','补货数量（件）',true],['surcharge','每件加急费',false],['setup','一次性投入',false]])html+=`<tr><td>${label}</td>`+ss.map((s,i)=>`<td>${i===0?`<span data-base-param="${key}"></span>`:scenarioInput(s,key,s[key],key==='daily'?'继承日均销量':'',integer)}</td>`).join('')+'</tr>';
  html+=resultRow(['demand','窗口需求（件）'])+resultRow(['rush','加急费与额外投入']);
  $('comparison-table').innerHTML=html+'</tbody>';$('comparison-table').dataset.scenarios=String(ss.length);$('add-scenario').disabled=ss.length>=5;
}
$('toggle-scenario-inputs').addEventListener('click',()=>{
  const expanded=$('toggle-scenario-inputs').getAttribute('aria-expanded')==='true';
  $('toggle-scenario-inputs').setAttribute('aria-expanded',String(!expanded));
  $('toggle-scenario-inputs').textContent=expanded?'调整方案参数':'收起方案参数';
  $('scenario-inputs').hidden=expanded;
});
function updateComparison(){
  document.querySelectorAll('[data-base-cost]').forEach(el=>{const k=el.dataset.baseCost,v=numeric(state.costs[k]);el.textContent=v===null?'待补齐':k==='feeRate'?v+'%':money(v);});
  document.querySelectorAll('[data-base-param]').forEach(el=>{const k=el.dataset.baseParam;el.textContent=k==='daily'?num(numeric(state.window.daily)):k==='extraUnits'?'0':money(0);});
  for(const input of document.querySelectorAll('[data-override]')){const k=input.dataset.override;input.placeholder=numeric(state.costs[k])===null?'继承成本卡':String(state.costs[k]);}
  const rr=state.scenarios.map(s=>compare(state.costs,s,state.window)),base=rr[0];
  rr.forEach((r,i)=>{
    const s=state.scenarios[i],cell=(key,value)=>{$(`result-${s.id}-${key}`).innerHTML=value;};
    if(!r.valid){for(const key of ['unit','demand','sold','rush','total','delta'])cell(key,'—');cell('verdict','<span class="verdict neutral">待补齐</span><small class="verdict-note">检查成本、窗口及销量参数</small>');return;}
    cell('unit',money(r.unit.profit));cell('demand',num(r.demand));cell('sold',num(r.sold));cell('rush',money(r.rushCost+r.setup));
    cell('total',`<strong class="${r.total<0?'negative':'positive'}">${money(r.total)}</strong>`);
    if(!base.valid){cell('delta','—');cell('verdict','<span class="verdict neutral">基准待补齐</span>');return;}
    const delta=r.total-base.total;cell('delta',i?`<strong class="${delta<0?'negative':delta>0?'positive':''}">${signed(delta)}</strong>`:'比较基准');
    let title,style,note;
    if(!i){title=r.unit.profit>0?'单件盈利':r.unit.profit<0?'单件亏损':'单件保本';style=r.unit.profit<0?'bad':'neutral';note=`库存限制下可售 ${num(r.sold)} 件`;}else{
      const gain=delta>1e-8&&r.total>0,flat=Math.abs(delta)<1e-8&&r.total>=0;
      title=gain?'值得':flat?'持平':'不值';style=gain?'':flat?'neutral':'bad';
      note=`相对原价${delta>=0?'增加':'减少'} ${money(Math.abs(delta))}`;
      if(r.unsoldRushCost>0)note+=`；含未售补货加急支出 ${money(r.unsoldRushCost)}`;
      if(r.total<0)note+='；窗口仍亏损';
    }
    cell('verdict',`<span class="verdict ${style}" title="${escape(note)}">${title}</span><details class="verdict-detail"><summary aria-label="查看${escape(s.name)}结论依据">依据</summary><div>${escape(note)}</div></details>`);
  });
}
function renderHistory(){
  const relevant=versions.filter(v=>draftKey(v.state)===draftKey(state));
  $('history-list').innerHTML=relevant.length?relevant.map(v=>`<div class="history-row"><span class="tag">${escape(v.label)}</span><div class="history-desc">${escape(v.time)} · 单件贡献 ${money(calculate(v.state.costs).profit)}<small>${escape(v.note)} · ${v.state.scenarios.length} 个方案</small></div><button data-restore="${v.id}">恢复此版本</button></div>`).join(''):'<div class="history-empty">尚未保存版本。补齐成本后保存，留下一份可复核的决策依据。</div>';
}
function download(name,text){const blob=new Blob(['\uFEFF'+text],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function csv(rows){return rows.map(row=>row.map(v=>{let s=String(v??'');if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}).join(',')).join('\r\n');}
function importHeading(title,description){$('import-dialog').querySelector('h2').textContent=title;$('import-dialog').querySelector('p').textContent=description;}
$('source-template').addEventListener('click',()=>download('自动预填数据模板.csv',csv([sourceColumns.map(c=>c[1]),...products.filter(p=>!p.demo).map(p=>sourceColumns.map(([k])=>({asin:p.asin,site:p.site,currency:'USD'}[k]??'')))])));
$('source-import').addEventListener('click',()=>$('source-file').click());
$('source-file').addEventListener('change',async event=>{
  const file=event.target.files[0];event.target.value='';if(!file)return;
  try{
    if(file.size>2*1024*1024)throw Error('预填数据文件应小于 2 MB');
    const records=parseSourceCSV(await file.text());
    const unknown=records.filter(r=>!products.some(p=>!p.demo&&p.asin===r.asin));if(unknown.length)throw Error('商品不在现有商品库中：'+unknown.map(r=>r.asin).join('、'));
    pendingQuote={records};importHeading('确认自动预填数据',`共 ${records.length} 条；相同商品、店铺和周期的本地来源将更新，手填成本保持不变。以下最多预览 50 条。`);
    $('import-preview').innerHTML='<div class="table-scroll"><table><thead><tr><th>商品 / 店铺</th><th>周期</th><th>平台费 / 广告分摊</th></tr></thead><tbody>'+records.slice(0,50).map(r=>{const result=resolvePrefill([r],{asin:r.asin,store:r.store,period:periodKey(r)});return `<tr><td>${escape(r.asin)}<small class="verdict-note">${escape(r.store)}</small></td><td>${escape(r.start)}<br>${escape(r.end)}</td><td>${r.feeRate===null?'缺佣金率':r.feeRate+'%'} / ${money(result.values.ads)}<small class="verdict-note">${escape(result.issues.join('；'))}</small></td></tr>`;}).join('')+'</tbody></table></div>';
    $('import-dialog').showModal();
  }catch(e){notify('预填数据导入失败：'+e.message);}
});
$('source-store').addEventListener('change',e=>{selectedStore=e.target.value;selectedPeriod='';sourceControls();choose(state.productId);});
$('source-period').addEventListener('change',e=>{selectedPeriod=e.target.value;choose(state.productId);});
$('source-refresh').addEventListener('click',async()=>{const id=state.productId;$('source-refresh').disabled=true;try{await fetchSource();sourceControls();choose(id);notify(sourceError||'来源已刷新，手填及报价单覆盖值已保留。',!sourceError);}finally{$('source-refresh').disabled=false;}});
$('source-use').addEventListener('click',()=>{
  const r=resolution();if(currentProduct().demo||!Object.keys(r.values).length)return;
  pendingQuote={productId:state.productId,values:r.values,sources:r.sources,mode:'source'};
  importHeading('确认使用来源值','以下平台费或广告值将替换当前手填/报价覆盖值，其他成本与方案保持不变。');
  $('import-preview').innerHTML='<table><tbody>'+Object.entries(r.values).map(([k,v])=>`<tr><td>${fields.find(f=>f[0]===k)[1]}</td><td>${k==='feeRate'?v+'%':money(v)}</td><td>${escape(r.sources[k])}</td></tr>`).join('')+'</tbody></table>';
  $('import-dialog').showModal();
});
document.addEventListener('input',event=>{
  const el=event.target;
  if(el.dataset.cost){const k=el.dataset.cost;state.costs[k]=el.value;state.sources[k]='手动录入 · '+stamp();state.autoFields||={};state.autoFields[k]=false;$('source-'+k).textContent=state.sources[k];sourceStatus();}
  else if(el.dataset.window){state.window[el.dataset.window]=el.value;state.windowSource='窗口参数已手动调整 · '+stamp();$('window-source').textContent=state.windowSource;}
  else if(el.dataset.override){const s=state.scenarios.find(s=>s.id===el.dataset.id);if(el.value==='')delete s.overrides[el.dataset.override];else s.overrides[el.dataset.override]=el.value;}
  else if(el.dataset.scenario){state.scenarios.find(s=>s.id===el.dataset.id)[el.dataset.scenario]=el.value===''&&el.dataset.scenario==='daily'?null:el.value;}
  else if(el.dataset.adplan){state[el.dataset.adplan]=el.value;}
  else if(el.dataset.name){state.scenarios.find(s=>s.id===el.dataset.name).name=el.value;persist();return;}
  else return;
  updateResults();persist();
});
$('product').addEventListener('change',e=>choose(e.target.value));
$('load-demo').addEventListener('click',()=>{choose(demo.id);notify('已载入视频样例',true);});
$('add-scenario').addEventListener('click',()=>{if(state.scenarios.length>=5)return;state.scenarios.push({id:'s'+Date.now(),name:'自定义方案',overrides:{},daily:null,extraUnits:0,surcharge:0,setup:0});renderComparison();updateComparison();persist();});
document.addEventListener('click',event=>{
  const remove=event.target.closest('[data-remove]');if(remove){state.scenarios=state.scenarios.filter(s=>s.id!==remove.dataset.remove||s.id==='base');renderComparison();updateComparison();persist();}
  const restore=event.target.closest('[data-restore]');if(restore){const v=versions.find(v=>v.id===restore.dataset.restore);if(v){const previous=structuredClone(state);versions.unshift({id:'v'+Date.now(),label:'恢复前备份',time:stamp(),note:'自动保留恢复前的修改',state:previous});state=structuredClone(v.state);render();persist();notify('已恢复所选版本，恢复前的修改已自动保存为备份。',true);}}
});
$('save').addEventListener('click',()=>{const r=calculate(state.costs);if(!r.valid){notify('请先补齐有效成本，再保存正式测算版本。当前草稿已自动保存。');return;}versions.unshift({id:'v'+Date.now(),label:'版本 '+(versions.filter(v=>v.state.productId===state.productId).length+1),time:stamp(),note:(currentProduct().demo||currentProduct().marketSample||selectedStore.includes('模拟'))?'含模拟数据，仅用于测试':'商品快照 + 手填 / 导入成本',state:structuredClone(state)});persist();renderHistory();if(!storageFailed)notify('测算版本已保存到当前浏览器，可在下方恢复。',true);});
$('template').addEventListener('click',()=>download('报价单模板-'+state.productId+'.csv',csv([['商品ID','币种','项目','金额','来源'],...fields.map(([key,label])=>[state.productId,'USD',label,state.costs[key],state.sources[key]||'请填写报价来源及日期'])])));
$('import').addEventListener('click',()=>$('quote-file').click());
$('quote-file').addEventListener('change',async event=>{const f=event.target.files[0];event.target.value='';if(!f)return;try{if(f.size>1024*1024)throw Error('报价单应小于 1 MB');pendingQuote=readQuote(await f.text(),state.productId);pendingQuote.productId=state.productId;importHeading('确认报价单','以下项目将覆盖当前成本卡，其他项目保持不变。');$('import-preview').innerHTML='<table><thead><tr><th>项目</th><th>金额</th><th>来源</th></tr></thead><tbody>'+Object.entries(pendingQuote.values).map(([k,v])=>`<tr><td>${fields.find(f=>f[0]===k)[1]}</td><td>${k==='feeRate'?v+'%':money(v)}</td><td>${escape(pendingQuote.sources[k])}</td></tr>`).join('')+'</tbody></table>';$('import-dialog').showModal();}catch(e){notify('导入失败：'+e.message);}});
$('confirm-import').addEventListener('click',()=>{
  if(!pendingQuote)return;
  if(pendingQuote.records){localSources=mergeSources(localSources,pendingQuote.records);const id=state.productId;sourceControls();choose(id);rememberSource();notify('预填数据已导入。选择对应店铺与周期，切换商品将自动匹配。',true);}
  else {if(pendingQuote.productId!==state.productId)return;Object.assign(state.costs,pendingQuote.values);state.autoFields||={};for(const [k,v] of Object.entries(pendingQuote.sources)){state.sources[k]=pendingQuote.mode==='source'?v:'报价单 · '+v;state.autoFields[k]=pendingQuote.mode==='source';}render();persist();notify('成本已更新，利润与方案比较已重新计算。',true);}
  pendingQuote=null;$('import-dialog').close();
});
$('export').addEventListener('click',()=>{
  const r=calculate(state.costs),results=state.scenarios.map(s=>compare(state.costs,s,state.window));
  const rows=[['单品利润测算',currentProduct().name],['商品ID',state.productId],['导出时间（北京时间）',stamp()],['币种','USD'],['数据属性',(currentProduct().demo||currentProduct().marketSample||selectedStore.includes('模拟'))?'公开价格或演示价格 + 模拟经营数据':'脱敏商品快照与用户输入'],['字段','数值','来源'],...fields.map(([k,label])=>[label,state.costs[k],state.sources[k]]),['窗口天数',state.window.days,state.windowSource],['日均销量',state.window.daily],['可售库存',state.window.stock],['单件贡献',r.valid?r.profit:'待补齐'],['保本售价',r.valid?Math.ceil((r.breakEven-1e-10)*100)/100:'待补齐'],['保本广告费上限',r.valid?r.adCapacity:'待补齐'],[],['方案','常规单件贡献','窗口需求','可售量','整批加急费','一次性投入','窗口贡献','相对原价净影响','日销假设','补货量','每件加急费',...fields.map(f=>f[1])]];
  results.forEach((r,i)=>{const s=state.scenarios[i];rows.push([s.name,...(r.valid?[r.unit.profit,r.demand,r.sold,r.rushCost,r.setup,r.total,results[0].valid?r.total-results[0].total:'基准待补齐']:Array(7).fill('待补齐')),s.daily??state.window.daily,s.extraUnits,s.surcharge,...fields.map(([k])=>s.overrides[k]??state.costs[k])]);});
  const budget=adBudget(state.costs,state.targetProfit??0,state.conversion);
  rows.push([],['目标单件利润',state.targetProfit??0],['假设广告转化率（%）',state.conversion],['保留目标利润后的广告预算',budget.valid?budget.budget:'待补齐'],['点击出价上限',budget.cpc??'待补齐'],['口径','贡献未扣公司固定费用。窗口销量受库存限制；全批加急费计入当前窗口，销量是假设。']);download('利润测算-'+state.productId+'.csv',csv(rows));
});
async function init(){
  try{const stored=JSON.parse(localStorage.getItem(storageKey)||'{}');if(stored.drafts&&typeof stored.drafts==='object')drafts=stored.drafts;if(Array.isArray(stored.versions))versions=stored.versions;}catch{notify('无法读取已有草稿，将使用新草稿。');}
  const [boardResult,stockResult]=await Promise.allSettled([fetch('/api/competitor/board').then(r=>{if(!r.ok)throw Error('商品接口不可用');return r.json();}),fetch('/api/replenish/board').then(r=>{if(!r.ok)throw Error('库存接口不可用');return r.json();})]);
  const stocks=stockResult.status==='fulfilled'?stockResult.value:null;
  if(boardResult.status==='fulfilled')products=(boardResult.value.asins||[]).filter(p=>p.isOurs&&p.site==='amazon.com').map(p=>{
    const row=stocks?.rows?.find(r=>r.asin===p.asin);
    // Do not infer fee rates or advertising costs from unstructured AI advice.
    return {id:p.asin,asin:p.asin,name:p.name,site:p.site,price:numeric(p.hi?.['到手价'])??numeric(p.hi?.['售价']),updated:p.hi?.['更新时间']?.slice(0,10),daily:row&&numeric(row.v7)!==null?Math.round(row.v7/7*100)/100:null,stock:row?numeric(row.fcl):null,stockDate:stocks?.snapshotDay};
  });
  try{
    const saved=JSON.parse(localStorage.getItem(sourceStorageKey)||'{}');
    if(saved.records?.length){const encode=rows=>rows.map(row=>row.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\n');localSources=parseSourceCSV(encode([sourceColumns.map(c=>c[1]),...saved.records.map(r=>sourceColumns.map(([k])=>r[k]))]));}
    selectedStore=saved.store||'';selectedPeriod=saved.period||'';
  }catch{sourceError='本地预填数据损坏，请重新导入';}
  await fetchSource();products.push(...sampleProducts,demo);$('product').innerHTML=products.map(p=>`<option value="${escape(p.id)}">${escape(p.name)}</option>`).join('');sourceControls();
  const preferred=new URLSearchParams(location.search).get('asin');choose(products.some(p=>p.id===preferred)?preferred:products.find(p=>p.marketSample)?.id||products.find(p=>!p.demo)?.id||demo.id);
  if(boardResult.status==='rejected')notify('商品快照读取失败，已提供视频演示样例。刷新页面可重新尝试读取。');
}
init().catch(e=>notify('页面初始化失败：'+e.message));

