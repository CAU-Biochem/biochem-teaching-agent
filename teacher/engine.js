'use strict';
const {nodes,links,bank,keys}=typeof module==='object'&&module.exports?require('./data.js'):course;
const levels=['待核','记忆复述','理解辨析','应用分析','评价探究'];
const regions=['糖代谢平原','中央环形盆地','北方琥珀高地','东方河谷林地','南部港湾半岛','遗传信息三岛'];
function area(id){
 const c=Number(id.split('_')[0]);
 return c===9&&!['9_8','9_9','9_10'].includes(id)?0:c<=9?1:Math.min(c-8,5);
}
const uniq=a=>Array.from(new Set(a));
const people=a=>uniq(a.map(q=>q.sid));
const roundsOf=a=>uniq(a.map(q=>q.round)).sort((a,b)=>a.localeCompare(b,'zh',{numeric:true}));
const pct=(a,b)=>b?(100*a/b).toFixed(1)+'%':'—';
const norm=s=>s.normalize('NFKC').replace(/\s/g,'').toUpperCase();
function keyword(s) {
 const text=norm(s);
 return Object.keys(nodes).filter(id=>[nodes[id],...keys[id].split('|')].some(w=>text.includes(norm(w))));
}
function grade(s){
 if(/如何(?:验证|评价|检验|设计)|能否.*证明|反例|证据|质疑|局限|是否合理|一定.*吗|可以断言|如何证明|怎样验证|是否总/.test(s))return [4,'要求评价主张或设计检验'];
 if(/假如|假设|如果|若|改变|推演|推断|预测|计算|比较|条件下|有什么影响|有何联系/.test(s))return [3,'涉及条件变化、应用或关联'];
 if(/为什么|为何|怎么|怎样|如何|意义|作用|区别|机制|原因|关系|不同|联系/.test(s))return [2,'要求理解或辨析'];
 if(/哪些|是什么|什么位置|什么是|定义|哪|几|多少|谁|何处|列举|全称/.test(s))return [1,'索取名称、事实或定义'];
 return [0,'缺少足够的判断线索'];
}
function csvRead(raw) {
 const data=[];let quoted=false,value='',row=[];
 raw=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
 for(let i=0;i<=raw.length;i++){
  const c=raw[i]??'\n';
  if(c==='"'){
   if(quoted&&raw[i+1]==='"'){value+='"';i++}else quoted=!quoted;
  }else if(!quoted&&(c===','||c==='\n')){
   row.push(value.trim());value='';
   if(c==='\n'){if(row.some(Boolean))data.push(row);row=[];}
  }else value+=c;
 }
 if(quoted)throw Error('CSV 引号不成对。');
 const h=data.shift()||[];
 if(!['轮次','匿名ID','提问原文'].every(x=>h.includes(x)))throw Error('缺少轮次、匿名ID 或提问原文列。请用 UTF-8 示例表。');
 return data.map((r,i)=>{if(r.length!==h.length)throw Error('第 '+(i+2)+' 行列数不一致。');return Object.fromEntries(h.map((k,j)=>[k,r[j]]))});
}
function parseQuestions(rows){
 if(!Array.isArray(rows)||!rows.length||rows.length>10000)throw Error('每批需要 1 至 10000 条匿名记录。');
 const out=[];
 rows.forEach((row,i)=>{
  const round=String(row['轮次']||'').trim(),sid=String(row['匿名ID']||'').trim(),original=String(row['提问原文']||'').trim();
  const error=msg=>{throw Error('记录 '+(i+1)+' · '+msg)};
  if(!/^Stu_\d{3,6}$/.test(sid)||!round||round.length>32||!original)error('须提供轮次、Stu_001 格式匿名编号和非空问题。');
  if(original.length>6000||/@|https?:|姓名|学号|电话|微信|\d{9,}/i.test(JSON.stringify(row)))error('可能含个人信息、链接或超长文本，请本地复核。');
  const tagged=row['等级']!=null&&row['等级']!=='';
  const parts=tagged?[original]:original.replace(/([?？])\s*/g,'$1\n').split(/\n+/).map(s=>s.trim()).filter(s=>s.length>1);
  if(!parts.length)error('问题为空。');
  for(const text of parts){
   let [l,why]=grade(text);
   if(tagged){l=Number(String(row['等级']).replace(/^L/,''));if(!Number.isInteger(l)||l<0||l>4)error('认知等级应为 L1 至 L4 或 0。');why=String(row['理由']||'导入标注，待复核');}
   const tags=row['节点']==null?keyword(text):uniq(String(row['节点']).split(/[，,、;\s|]+/).filter(Boolean));
   if(tags.some(id=>!Object.hasOwn(nodes,id)))error('知识节点不在课程目录中。');
   const flag=String(row['来源复核']||'')||(row['是否含附件']==='是'?'附件待核':'')||(/作为.*模型|AI回答|ChatGPT|以下是/i.test(text)||text.length>400?'来源待核':'');
   const bridge=row['引路']==null?null:({'是':true,'否':false,'待核':null,'':null})[row['引路']];
   if(bridge===undefined||typeof bridge==='function')error('引路应标为是、否或待核。');
   out.push({round,sid,text,l,why,tags,flag,bridge,saved:row['素材']==='是',review:row['复核']==='是',source:tagged?'导入':'规则'});
  }
 });
 if(out.length>10000)throw Error('拆分后超过 10000 问，请分批复核。');
 return out;
}
function stats(rows){
 const details=new Map(),pairs=new Map(),counts=[0,0,0,0,0],chosen=roundsOf(rows);
 for(const q of rows){
  counts[q.l]++;
  for(const id of q.tags){if(!details.has(id))details.set(id,[]);details.get(id).push(q)}
  const ids=q.tags.slice().sort();
  for(let i=0;i<ids.length;i++)for(const t of ids.slice(i+1)){
   const k=ids[i]+'|'+t;pairs.set(k,(pairs.get(k)||0)+1);
  }
 }
 const hot=Array.from(details,([id,qs])=>({id,label:nodes[id],n:people(qs).length,count:qs.length,qs,first:roundsOf(qs)[0]}))
 .sort((a,b)=>b.n-a.n||b.count-a.count||a.id.localeCompare(b.id,'en',{numeric:true}));
 const edges=links.filter(([a,b])=>details.has(a)&&details.has(b)).map(([a,b,label])=>({a,b,label,type:'课程关联'}));
 for(const [k,count] of pairs){const [a,b]=k.split('|');edges.push({a,b,count,type:'同问共现'})}
 return {rows,people:people(rows),rounds:chosen,counts,hot,edges,missing:rows.filter(x=>!x.tags.length).length};
}
function profile(qs){
 const rounds=roundsOf(qs),r=rounds.map(t=>qs.filter(q=>q.round===t));
 if(r.length<3||qs.some(q=>q.bridge==null))return ['待诊断',null];
 const rates=r.map(a=>a.filter(q=>q.bridge).length/a.length),mean=rates.reduce((s,v)=>s+v,0)/r.length;
 if(mean>=.3&&mean<=.65)return ['机制',mean];
 const high=mean>.65,end=v=>high?v>.65:v<.3;
 const consecutive=rates.some((v,i)=>i>0&&end(v)&&end(rates[i-1]));
 const signal=r.filter(arr=>arr.some(q=>high?q.l>=3:q.l===1||q.l===2)).length;
 return [consecutive&&signal>=2?(high?'拓展':'基础'):'待复核',mean];
}
function prescribe(qs){
 const [group,mean]=profile(qs),focus=stats(qs).hot.slice(0,3).map(n=>n.id);
 const nearby=new Set(links.flatMap(([a,b])=>focus.includes(a)?[b]:focus.includes(b)?[a]:[]));
 const score=t=>t[2].reduce((s,i)=>s+(focus.includes(i)?12-3*focus.indexOf(i):nearby.has(i)?1:0),0);
 const pool=bank.filter(b=>score(b)>0).sort((a,b)=>score(b)-score(a));
 const plan=group==='机制'?[2,2,3,3,3,4]:group==='拓展'?[2,2,3,3]:[1,1,1,1,2,2];
 const picks=[];
 for(const l of [...plan].sort((a,b)=>b-a)){
  const hit=pool.find(t=>!picks.includes(t)&&(l===4?uniq(t[2].map(id=>id.split('_')[0])).length>1:t[1]===l));
  if(hit)picks.push(hit);
 }
 return {group,mean,focus,picks,needed:plan.length};
}
function exportRows(rows){
 return rows.map(q=>({轮次:q.round,匿名ID:q.sid,提问原文:q.text,等级:q.l?'L'+q.l:'0',节点:q.tags.join(';'),引路:q.bridge==null?'待核':q.bridge?'是':'否',理由:q.why,来源复核:q.flag,复核:q.review?'是':'否',素材:q.saved?'是':'否'}));
}
function graph(s){
 return {rounds:s.rounds,counts:s.counts,nodes:s.hot.map(({qs,...n})=>({...n,type:'大纲节点',region:regions[area(n.id)]})).concat(s.rows.map((q,i)=>({id:'Q'+(i+1),type:'问题节点',label:q.text,round:q.round}))),
 edges:s.edges.concat(s.rows.flatMap((q,i)=>q.tags.map(b=>({a:'Q'+(i+1),b,type:'问题挂载'}))))};
}
function plan(s){
 const t=s.hot.slice(0,3),key=t[0],pair=s.edges.find(e=>e.type==='课程关联'&&(e.a===key?.id||e.b===key?.id))||s.edges.find(e=>e.type==='课程关联');
 const lead=s.rows.find(q=>q.bridge&&q.tags.length>0)||s.rows.find(q=>new Set(q.tags.map(id=>id.split('_')[0])).size>1);
 const deep=s.rows.find(q=>q.l===4)||s.rows.find(q=>q.l===3);
 return [
 ['15 分钟 · 回应共性疑惑',t.length?t.map(h=>h.label+'（'+h.n+' 人）').join('、')+'。先请学生独立解释“'+key.qs[0].text+'”，再请同伴指出解释所需的前提。':'暂无可定位的知识点，先核对问题归属。'],
 ['35 分钟 · 从问题进入新课',(lead?'以“'+lead.text+'”引入。':'请教师选定一条引路问题。')+(pair?'画出“'+pair.label+'”的联系，标出物质去向与能量变化，并写出一个可检验的预测。':'从已授概念向下一节延伸，写出可检验的预测。')],
 ['10 分钟 · 提出反例与追问',(deep?'讨论“'+deep.text+'”。':'请选择一个带条件的判断。')+'每组提交一个成立条件、一条反例线索和一个仍需验证的问题。']
 ];
}


if(typeof module==='object'&&module.exports)module.exports={parseQuestions,csvRead,stats,graph,exportRows,plan,prescribe,levels,nodes,pct};
