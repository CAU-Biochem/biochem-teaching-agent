// Node.js 18+. Only process locally reviewed, anonymized records.
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {parseQuestions,csvRead,stats,graph,exportRows,plan,prescribe,levels,nodes,pct}=require('./engine.js');
const [dest,...inputs]=process.argv.slice(2);
if(!dest||!inputs.length)throw Error('node batch.cjs 新建输出目录 已复核提问.csv [下一轮.csv ...]');
const rows=parseQuestions(inputs.flatMap(file=>{
 if(!/\.(csv|json)$/i.test(file)||/private_id_map/i.test(file)||fs.statSync(file).size>1e7)throw Error('仅接受人工脱敏的 CSV 和 JSON。');
 const raw=fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'');
 const a=/\.csv$/i.test(file)?csvRead(raw):JSON.parse(raw);
 return Array.isArray(a)?a:a.questions;
}));
const s=stats(rows);
if(fs.existsSync(dest))throw Error('已有同名目录，请选择新目录。');
fs.mkdirSync(dest,{recursive:true});
function write(name,content){
 const file=path.join(dest,name);fs.mkdirSync(path.dirname(file),{recursive:true});
 fs.writeFileSync(file,content,{encoding:'utf8',flag:'wx'});
}
function csv(file,data){
 const q=v=>'"'+String(v??'').replace(/^\s*[=+@-]/,m=>"'"+m).replaceAll('"','""')+'"';
 write(file,'\uFEFF'+[Object.keys(data[0]),...data.map(Object.values)].map(r=>r.map(q).join(',')).join('\r\n'));
}
const safe=t=>String(t).replace(/[\\<>[\]()!\x60*_#|~]/g,c=>'\\'+c).replace(/[\r\n]+/g,' ');
const lines=a=>a.map(q=>'- '+q.tags.map(id=>nodes[id]).join('、')+'　'+safe(q.text)).join('\n');
const current=exportRows(rows);
write('03_diagnosis_reports/questions.json',JSON.stringify({questions:current},null,2));
csv('03_diagnosis_reports/逐问评价.csv',current);
const report=['# 学情诊断 · 待教师审核',s.people.length+' 人、'+rows.length+' 问，'+s.hot.length+' 个知识点。尚未定位 '+s.missing+' 问。按主题去重，跨主题不能相加。','## 认知层级'];
for(const round of s.rounds){
 const g=stats(rows.filter(q=>q.round===round)),c=g.counts;
 report.push(safe(round)+'　'+g.people.length+' 人、'+g.rows.length+' 问　'+c.map((v,i)=>levels[i]+' '+v).join(' / ')+'　L3 + L4 占可评级问题 '+pct(c[3]+c[4],g.rows.length-c[0]));
}
report.push('## 高频关注主题',s.hot.slice(0,5).map(n=>'- '+n.label+'　'+n.n+' 人（'+pct(n.n,s.people.length)+'），'+n.count+' 问。'+safe(n.qs[0].text)).join('\n'),
 '## 引路与拓展候选',lines(rows.filter(q=>q.bridge||q.l>2).slice(0,5)),'## 来源待核',lines(rows.filter(q=>q.flag)),'问法和频次仅供初评。请核对问题语境，勿据此认定作弊或替代考试评价。');
write('03_diagnosis_reports/学情诊断报告.md',report.join('\n\n'));
csv('03_diagnosis_reports/候选题单.csv',s.people.map(sid=>{
 const a=prescribe(rows.filter(q=>q.sid===sid));
 return {匿名ID:sid,建议:a.group,方向:a.focus.map(id=>nodes[id]).join('、'),题号:a.picks.map(t=>t[0]).join(' '),题目主题:a.picks.map(t=>t[3]).join(' / '),待补:a.needed-a.picks.length};
}));
write('04_knowledge_network/knowledge_graph.json',JSON.stringify(graph(s),null,2));
write('05_lesson_plans/v1_AI初稿.md','# 下一课 · 待教师审核\n\n'+plan(s).map(([h,t])=>'## '+h+'\n\n'+safe(t)).join('\n\n')+'\n\n## 长尾问题\n\n'+lines(rows.filter(q=>!s.hot.slice(0,3).some(n=>q.tags.includes(n.id)))));
const saved=rows.filter(q=>q.saved&&q.review);
write('06_material_bank/biochem_question_bank.md','# 教师选入的素材\n\n'+(lines(saved)||'尚未选入，请复核后勾选。')+'\n\n## 候选 · 待审核\n\n'+lines(rows.filter(q=>!q.saved&&(q.l>=3||q.bridge)).slice(0,10)));
console.log(JSON.stringify({people:s.people.length,questions:rows.length,nodes:s.hot.length,levels:s.counts,selected:saved.length}));

