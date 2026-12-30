'use strict';
const $=id=>document.getElementById(id);
const M=CellModel;
const modelVersion='1.8.0';
const paths={
  log:'M3 11a9 9 0 1 1 2 7 M3 5v6h6 M12 7v5l3 2',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 5 2c-2 1-2 2-2 3 M12 17h.1',
  full:'M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6',
  zoom:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6 M6 10h8 M10 6v8',
  shrink:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6 M6 10h8',
  qr:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h3v3h4v4h-4 M14 20v1 M21 14v0',
  book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  eye:'M2 12 Q12 -3 22 12 Q12 27 2 12 M15 12 a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  role:'M4 20a8 7 0 0 1 16 0 M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0'
};
const icon=k=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[k]+'"/></svg>';
for(const id of ['log','help','full','zoom']) $(id).innerHTML=icon(id);
const groups={
 A:{name:'物质守恒',tone:'#59efcc',labels:['胞质 NADH','胞质 NAD⁺','胞质总量','基质 NADH','基质 NAD⁺','基质总量'],
  clue:'比较两侧辅酶总量，再打开碳流曲线。糖酵解产生的丙酮酸去了哪里？'},
 B:{name:'热力学',tone:'#ffca7b',labels:['运输 ΔG','水解 ΔG','总 ΔG','ATP 合酶','转运耗能','ATP 净变化'],
  clue:'总 ΔG 由运输与耦联水解两项相加。先确认参考方向，再看标尺的零点。对照 ATP 收支，合酶产量能否维持原有的 ATP 储量？'},
 C:{name:'氧化还原',tone:'#78c4ff',labels:['胞质比值','基质比值','NADH 生成','LDH 净氧化','经复合物 Ⅰ','绕过 Ⅰ 入 Q'],
  clue:'对照 NADH/NAD⁺、乳酸支路和两条电子入口。观察比值变化时，也请另一位同学核对辅酶总量。'},
 D:{name:'膜运输',tone:'#d8abff',labels:['内膜电势','ΔpH','浓度比','净电荷','净方向','净速率'],
  clue:'选中同一个蛋白，比较两侧浓度和粒子所带的电荷。基质相对外侧为负时，电场对负离子跨膜有什么影响？'}
};
const extraPlots={
 carbon:{name:'丙酮酸碳流',labels:['糖酵解产 Pyr','Pyr 转乳酸','Pyr 入基质','基质 Pyr 存量','基质 Pyr 氧化','TCA 周转']},
 energy:{name:'ATP 收支',labels:['糖酵解净产','TCA 底物水平产能','ATP 合酶产出','主动转运消耗','基础消耗','全细胞 ATP 储量']}
};
const proteins={
 h:{name:'NADH 转运蛋白',short:'NADH',info:'假想内膜蛋白 · 转运 NADH，水解域固定在膜间隙侧。'},
 n:{name:'NAD⁺ 转运蛋白',short:'NAD⁺',info:'假想内膜蛋白 · NAD⁺ 被动双向运输。'},
 l:{name:'H⁺ 泄漏通道',short:'H⁺',info:'假想内膜蛋白 · H⁺ 顺电化学势梯度通过内膜。'},
 c:{name:'NAD⁺ 依赖型磷酸甘油脱氢酶',short:'GPD1',info:'GPD1 · 可溶性酶 · DHAP + NADH + H⁺ ⇌ 甘油-3-磷酸 + NAD⁺'},
 f:{name:'FAD 依赖型磷酸甘油脱氢酶',short:'GPD2',info:'GPD2 · 内膜结合酶 · 甘油-3-磷酸 + Q → DHAP + QH₂（结合态 FAD）'},
 p:{name:'甘油-3-磷酸转运蛋白',short:'甘油-3-P',info:'假想内膜蛋白 · 单独转运甘油-3-磷酸，水解域朝膜间隙。'}
};
const params=new URLSearchParams(location.search);
const role=Object.hasOwn(groups,params.get('role'))?params.get('role'):'T';
const teacher=role==='T', visible=teacher?Object.keys(groups):[role];
const modeName=teacher?'教师端':role+' · '+groups[role].name;
document.title='数字孪生细胞 · '+modeName;
if(!teacher)document.body.classList.add('student');
$('role').innerHTML=icon('role')+modeName+' ﹀';
$('cards').innerHTML=teacher?icon('qr')+' 分发角色身份牌':icon('book')+' 查看我的线索卡';
$('role').title=teacher?'身份牌与入口':'查看角色线索';
$('tutorial').textContent=teacher?'四组线索':'线索卡';
let s=M.initial(), cfg={}, flux=M.flux(s,cfg), step2=false, edit=false, playing=false, pick='', focus='', inspected=false, monitor=false;
const ticksPerSecond=60, sampleStep=10;
const rangeText=l=>l.low+'–'+l.high;
const redoxRanges=M.limits.map(l=>l.zone+' '+rangeText(l)).join('，');
let labels=true, compare=true, runStart=0, runTick=0, frame, graph='', toastTimer, failure=null;
let sampleStride=sampleStep;
let samples=[],last=[],marks=[],lastMarks=[],log=[],volatile=false;
const key='cell-v1-records:'+role;
try{log=JSON.parse(localStorage.getItem(key)||'[]')}catch{volatile=true}
const fmt=n=>n==null||!Number.isFinite(n)?'—':Math.abs(n)<1e-5?'0':Math.abs(n)<.01?'<0.01':Math.abs(n)>9999?n.toExponential(1):String(+n.toFixed(2));
const clock=t=>Math.floor(t/600)+':'+String(Math.floor(t%600/10)).padStart(2,'0')+'.'+t%10;
const reference=k=>cfg[k]?.dir===-1 && cfg[k]?.atp?'向外':'向内';
function display(g,i,n){
 if(g==='D'&&i===4&&n!=null)return n>0?'向内':n<0?'向外':'无';
 if(g==='C'&&i<2&&n!==null){
   if(failure?.index===i)return failureText(failure);
   return String(+n.toFixed(3));
 }
 if(n!=null&&n<0&&fmt(n)==='<0.01')return '−<0.01';
 return fmt(n)+(g==='D'&&i===0?' mV':'');
}
function failureText(f){
 if(!Number.isFinite(f.value))return '比值无定义';
 const high=f.value>f.high, bound=high?f.high:f.low;
 const rounded=+f.value.toPrecision(5);
 return rounded===bound?(high?'＞':'＜')+bound:String(rounded);
}
const stopReason=f=>f.zone+(Number.isFinite(f.value)?'氧化还原失衡':'比值无法判读');
function showFailure(){
 const f=failure, detail=teacher||role==='C';
 const valid=Number.isFinite(f.value);
 const reason=valid?(f.value>f.high?'高于上限':'低于下限'):'无法判读';
 show((valid?'细胞氧化还原失衡':'辅酶比值无法判读')+' · 本轮模拟终止',
   '<p class="limit">'+f.zone+' NADH/NAD⁺ '+reason+
   (detail?'<br>终止读数 <strong>'+failureText(f)+'</strong>　允许范围 '+rangeText(f):'。请与氧化还原组员核对读数。')+'</p>'+
   '<p>本轮已停在模型时间 '+clock(s.t)+'。可回看曲线，点「恢复初始」后重新实验，已安装的蛋白会保留。</p>'+
   '<p>'+(valid?'该范围是课堂模型的运行边界。请结合辅酶总量和电子流，分析失衡原因。':'NAD⁺ 已低于模型的计算精度。请对照该区室的辅酶总量。')+'</p>'+
   '<button class="primary" id="review">回看实验</button>');
 $('modal').classList.add('failure');
 $('review').onclick=()=>$('modal').close();
}
function note(m){$('toast').textContent=m;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,2350)}
function show(title,html,wide=false){
 const d=$('modal');graph='';d.className=wide?'wide':'';
 d.querySelector('h2').textContent=title;$('content').innerHTML=html;
 if(!d.open)d.showModal();d.scrollTop=0;
}
$('close').onclick=()=>$('modal').close();
$('modal').onclose=()=>{graph=''};
$('modal').onclick=e=>{if(e.target===$('modal'))$('modal').close()};
function placement(k){
 let o=cfg[k];
 if(k==='c')return {cyto:'胞质',space:'膜间隙',matrix:'基质'}[o.slot];
 let v='内膜 '+(o.slot+1)+' · ';
 if(k==='l')return v+['关闭','低','中','高'][o.level];
 if(k==='f')return v+(o.flip?'基质侧':'膜间隙侧');
 return v+(o.atp?o.atp+' ATP '+reference(k):'被动');
}
function record(action,result=false){
 const config=Object.keys(cfg).map(k=>proteins[k].name+'（'+placement(k)+'）').join('、')||'未装配';
 const data=M.metrics(s,flux,focus);
 const readings=result?visible.map(g=>groups[g].labels.map((l,i)=>l+' '+display(g,i,data[g][i])).join(' · ')):[];
 if(result)for(const g of visible){
   const k={A:'carbon',B:'energy'}[g];
   if(k)readings.push(extraPlots[k].labels.map((l,i)=>l+' '+display(k,i,data[k][i])).join(' · '));
 }
 if(result&&(teacher||role==='C'))readings.push('乳酸累计生成量 '+fmt(s.lact)+(step2?' · 甘油-3-磷酸氧化速率 '+fmt(flux.fg):''));
 if(result&&step2&&(teacher||role==='A'))readings.push('DHAP（胞质 / 基质） '+fmt(s.d)+' / '+fmt(s.md)+' · 甘油-3-磷酸 '+fmt(s.g)+' / '+fmt(s.mg));
 log.push({action,config,version:modelVersion,model:clock(s.t),time:new Date().toLocaleTimeString('zh-CN'),readings,focus:proteins[focus]?.name||'',phase:step2?2:1});
 try{localStorage.setItem(key,JSON.stringify(log))}catch{if(!volatile)note('存储空间有限，本次记录暂留在页面内');volatile=true}
}
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
$('log').onclick=()=>{
 const items=log.slice().reverse().map((e,i)=>'<details '+(!i?'open':'')+'><summary>'+esc(e.action)+' · 模型 '+esc(e.model)+' · '+esc(e.time)+'</summary><p>'+(e.version?'v'+esc(e.version):'旧版记录')+' · 阶段 '+esc(e.phase)+'　'+esc(e.config)+'</p>'+(e.focus?'<p>选中 '+esc(e.focus)+'</p>':'')+e.readings.map(r=>'<p>'+esc(r)+'</p>').join('')+'</details>').join('');
 show('实验记录 · '+modeName,'<p>'+(volatile?'当前页面暂存':'仅保存在此浏览器')+'　共 '+log.length+' 条</p>'+(items||'<p>首次运行或修改配置后，记录会出现在这里。</p>'));
};
function clues(){
 show('角色线索',visible.map(g=>'<h3>'+g+'　'+groups[g].name+'</h3><p>'+groups[g].clue+'</p>').join('')+'<p>小组先约定同一套配置、起点与操作时刻。每台设备独立计算，口头交换各自的读数。</p>');
}
$('tutorial').onclick=clues;
function cards(){
 if(!teacher)return clues();
 const base=new URL(location.href);base.search='';base.hash='';
 const local=['localhost','127.0.0.1','[::1]'].includes(base.hostname)||base.protocol==='file:';
 show('角色身份牌','<p>每组四个角色。先在本机预览，分发时使用学生设备可访问的 HTTPS 地址。首次联网加载后，请用同一浏览器断网重开。</p>'+
 '<div class="links">'+['A','B','C','D'].map(g=>'<a class="btn" href="?role='+g+'">'+g+' '+groups[g].name+'</a>').join('')+'</div>'+
 '<form class="url"><input id="base" aria-label="部署网址" placeholder="https://…/index.html" type="url" required><button>生成身份牌</button></form><div id="qrcards"></div>',true);
 function make(e){
   e?.preventDefault();const box=$('qrcards');
   try{
     const address=new URL($('base').value);
     if(address.protocol!=='https:'||['localhost','127.0.0.1','[::1]'].includes(address.hostname)||address.username||address.password)throw Error('请使用学生手机可访问的 HTTPS 地址。');
     address.hash='';address.search='';
     box.innerHTML='<div class="qrs">'+visible.map(g=>{
       address.searchParams.set('role',g);
       return '<a href="'+esc(address.href)+'">'+qrSvg(address.href)+'<span><b>'+g+' · '+groups[g].name+'</b>数字孪生细胞<br>NADH 穿梭</span></a>';
     }).join('')+'</div><p>打印前，请逐一扫码核对身份和地址。</p><button id="print">打印身份牌</button>';
     $('print').onclick=()=>window.print();
   }catch(err){box.textContent=err.message}
 }
 $('content').querySelector('form').onsubmit=make;
 if(!local&&base.protocol==='https:'){$('base').value=base.href;make()}
 else $('qrcards').textContent='本机预览模式。部署后填入实际网页地址即可生成四张二维码。';
}
$('role').onclick=$('cards').onclick=cards;
$('help').onclick=()=>show('实验指南 · 课堂版',`
<h3>01　先观察一次</h3><p>点运行后持续模拟，每秒推进 6 个模型秒。可随时暂停。点面板放大曲线，横轴为模型分钟。点选转运蛋白查看相关数据。学生手机建议横屏使用。</p>
<h3>失衡与终止</h3><p>课堂 NADH/NAD⁺ 参考范围为 ${redoxRanges}。当基质比值低于 0.1，面板会提示偏低，仍可继续观察供能或暂停装配。胞质比值越界、基质比值超过 10 或任一区室比值无法判读时终止模拟。这些界限只用于教学。</p>
<h3>02　改变一个条件</h3><p>暂停后点 IF 设计，选择蛋白，再点高亮位点。点已安装蛋白可调节或移除。获取更多功能蛋白会保留现有装配。放大后左右滑动查看内膜。</p>
<p>工具箱中的螺旋束表示转运蛋白或通道，带凹槽的球状结构表示催化酶。转运蛋白交替开放，H⁺ 通道按设置改变孔径。金色附加结构表示 ATP 水解域。造型和开合为教学示意，同类图形不代表真实蛋白具有相同折叠。</p>
<h3>03　区分续跑和对照</h3><p>续跑保留系统状态。恢复初始保留蛋白与阶段，清零计时，留下上一轮曲线。请从同一起点、按相同模型时间做比较。虚线为上一轮，竖线标明干预。</p>
<h3>读数约定</h3><p>量采用相对单位，通量按模型分钟计。Δψ、ΔpH 均取基质减外侧，浓度比取基质除以外侧。向内指向基质，ΔG 单位为 kJ/mol，参照面板所标方向。零点左侧有利、右侧受阻。— 代表不适用或尚无可定义的比值。颜色和箭头表示变化，橙色读数提示留意。</p>
<h3>三个角的颜色</h3><p>同一角的底色越亮，当前反应越强。左上为糖酵解，右上「无氧呼吸」表示乳酸发酵支路的 LDH 净速率，右下 TCA 表示基质 TCA 周转速率。三处各用固定色阶，适合对照同一反应在不同方案下的变化。乳酸累计量保留在氧化还原面板。</p>
<h3>追踪糖酵解产物</h3><p>橙色小球为丙酮酸（Pyr）。Pyr 和 NADH 一同流向右上角，表示乳酸发酵。LDH 净速率越低，粒子出现得越少。图中另一条去路是 Pyr 经 VDAC 和内膜载体 MPC 进入基质，碳骨架流向 TCA。这里省略了入循环前的转化步骤。两条去路可以并存。</p>
<p>点「物质守恒」查看「丙酮酸碳流」。模型只考虑糖源供碳，优先为胞质 NADH 再生 NAD⁺ 预留等量 Pyr，其余部分可进入基质。这是课堂分流假设。粒子频率跟随相应通量，不能用屏上粒子数计算比例。黄色 NADH 和青色 NAD⁺ 只有通过相应的假想内膜转运蛋白才显示完整跨膜运动，方向随净通量改变。磷酸甘油穿梭传递还原当量，NADH 本身留在胞质。</p>
<h3>区室和膜</h3><p>从上到下依次为胞质、青绿色外膜、膜间隙、淡紫色内膜和基质。外膜的 VDAC 是电压依赖性阴离子通道，图中以开口的桶形结构示意。</p>
<h3>两种磷酸甘油脱氢酶</h3><p>GPD1 依赖 NAD⁺，GPD2 依赖 FAD。GPD2 氧化甘油-3-磷酸，复合物Ⅱ（琥珀酸脱氢酶）氧化琥珀酸。两者分别向 Q 传递电子。模型将复合物Ⅱ供电子计入 TCA 周转。</p>
<h3>粒子图例</h3><p>H⁺ 表示质子，白点示意电子传递。跨膜质子的发出频率取决于各泵累计转运量。膜间隙中漂浮的背景粒子不表示泵仍在工作。绿色小球表示甘油-3-磷酸。GPD2 内的白点表示电子交给邻近的 Q，带两个白点的金色载体表示 QH₂ 在内膜中移动。金色 Q 标记代表同一个辅酶 Q 池。动画示意净传递方向，实际的 Q 和 QH₂ 在膜内扩散。</p>
<p>点「热力学」查看「ATP 收支」。ATP 净变化等于糖酵解净产、TCA 底物水平产能和合酶产出之和，减去主动运输及基础消耗。本模型按 3 个质子当量驱动合酶，转运另计 1 个当量。基础消耗随 ATP 储量降低而减慢，净变化接近零时也要查看储量。外膜可交换池按快速平衡处理。氧化还原比值为 NADH/NAD⁺。粒子只示意通量，数量不代表真实分子数。</p>
<h3>呼吸链读数</h3><p>「经复合物 Ⅰ」显示净电子流，正值表示由 NADH 流向 Q，负值表示反向。「绕过 Ⅰ 入 Q」合计 TCA 经复合物Ⅱ传入的电子对和 GPD2 的贡献。Q 池可以暂存还原当量，因此进入 Q 池的总速率和下游氧化速率可以不同。</p>
<h3>呼吸链与 ATP 合酶</h3><p>点图例旁的「呼吸链」放大观察。复合物Ⅰ、Ⅲ、Ⅳ和 ATP 合酶分别采用 7QSD、1PPJ、5B1A、6ZPO 结构，位置和尺度作教学简化。膜间隙在上，基质在下。膜的起伏示意流动性。</p>
<p>点「ATP 合酶剖面」或主图中的「ATP 合酶」查看 6ZPO 结构。剖面隐去一个前侧亚基，露出珊瑚色的 γ 轴。粉色 H⁺ 经 F₀ 回到基质，c 环与 γ 轴一起转动，外周柄和催化头保持定位。粒子数与转速均为教学缩放。</p>
<h3>模型边界 · v${modelVersion}</h3><p>参考 Beard 2005 的呼吸链与质子回路，使用独立简化速率律。假想蛋白与课堂参数仅供探索，尚需教师核验。每台设备独立运行。请勿在公共设备上填写个人信息。</p>`);
$('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{note('该浏览器不支持网页全屏，请横屏观看')}};
$('zoom').onclick=()=>{
 const big=$('world').classList.toggle('big');$('zoom').innerHTML=icon(big?'shrink':'zoom');
 Scene.resize();if(big)note('左右滑动查看膜结构');
};
let entering=false;
function enter(){
 if(entering)return;entering=true;$('entry').classList.add('entering');
 setTimeout(()=>{$('entry').hidden=true;$('entry').classList.remove('entering');$('lab').hidden=false;entering=false;layout();Scene.resize()},340);
}
$('enter').onclick=$('hotspot').onclick=enter;
$('back').onclick=$('home').onclick=()=>{if(playing)pause();$('lab').hidden=true;$('entry').hidden=false};
if(location.protocol!=='file:'){
 const status=$('offline');
 function indicate(text,warn=false){
   status.textContent=text;status.classList.toggle('warn',warn);
 }
 if(!('serviceWorker' in navigator))indicate('仅在线',true);
 else{
   const sw=navigator.serviceWorker;
   let timeout;
   function verify(){
     clearTimeout(timeout);
     indicate('缓存中');
     timeout=setTimeout(()=>indicate('缓存未确认',true),15000);
     sw.controller?.postMessage('check-offline');
   }
   sw.addEventListener('message',e=>{
     if(e.source!==sw.controller||e.data?.type!=='offline-status')return;
     clearTimeout(timeout);
     if(e.data.version!=='twin-'+modelVersion)indicate('请刷新更新',true);
     else if(e.data.complete)indicate('可离线使用');
     else indicate('请联网刷新',true);
   });
   sw.addEventListener('controllerchange',verify);
   verify();
   sw.register('./sw.js').catch(()=>{if(!sw.controller){clearTimeout(timeout);indicate('缓存未完成',true)}});
 }
}

function context(g){
 if(g==='A')return 'Pyr 入基质 '+fmt(flux.mpc)+' · TCA '+fmt(flux.tca);
 if(g==='carbon')return '胞质 Pyr '+fmt(s.pyr)+' · 基质乙酰基 '+fmt(s.acetyl)+' · 累计 CO₂ '+fmt(s.co2);
 if(g==='energy')return 'ATP 净变化 '+fmt(flux.atpNet)+' · 胞质 ATP '+fmt(s.atp)+' · 基质 ATP '+fmt(s.mat);
 if(g==='C')return (s.mh<M.limits[1].low*s.mn?'基质比值偏低':'NADH/NAD⁺')+' · 乳酸累计 '+fmt(s.lact);
 if(!['B','D'].includes(g))return '';
 return !focus?'点选转运蛋白':proteins[focus].short+' · '+(flux.tr[focus]?(g==='B'?'按'+reference(focus)+'算 (kJ/mol)':'基质 / 外侧'):'酶促反应');
}
function initPanels(){
 for(const g of visible){
   const p=document.createElement('button');p.className='panel';p.id='panel'+g;p.style.setProperty('--tone',groups[g].tone);
   p.innerHTML='<span class="ptitle">'+groups[g].name+icon('full')+'</span>'+
    '<span class="context"></span>'+
    groups[g].labels.map((l,i)=>'<span class="reading"><span>'+l+'</span>'+(!teacher?'<svg class="mini" viewBox="0 0 120 32" preserveAspectRatio="none"></svg>':'')+
    '<b></b><em></em></span>'+(g==='B'&&i===2?'<span title="中心为零 · 左负右正" class="gauge"><span>−</span><span>0</span><span>+</span><i></i></span>':'')).join('');
   if(g==='B')p.querySelector('.ptitle svg').insertAdjacentHTML('beforebegin','<small id="atpStock"></small>');
   p.onclick=()=>openGraph(g);$(teacher&&'AB'.includes(g)?'left':'right').append(p);
 }
}
function savePoint(){
 const all={'':M.metrics(s,flux,'')};
 for(const k of Object.keys(flux.tr))all[k]=M.metrics(s,flux,k);
 const old=samples.at(-1);
 // Preserve the beginning and latest reading while bounding long-run chart costs.
 if(old&&(old.t===s.t||old.t%sampleStride!==0&&marks.at(-1)!==old.t))samples.pop();
 samples.push({t:s.t,all});
 if(samples.length>600){
   sampleStride*=2;
   samples=samples.filter(row=>row.t%sampleStride===0||row.t===s.t||marks.includes(row.t));
 }
}
function read(row,g,i){
 const k=(g==='B'&&i<3||g==='D'&&i>=2)?focus:'';
 return row?.all[k]?.[g][i]??null;
}
function lines(g,i,large){
 const width=large?400:120,height=large?94:32,pad=large?6:2;
 const maxT=Math.max(samples.at(-1)?.t||0,compare?last.at(-1)?.t||0:0,600);
 let lo=Infinity,hi=-Infinity;
 for(const arr of compare?[samples,last]:[samples])for(const row of arr){
    const v=read(row,g,i);if(v!=null){lo=Math.min(lo,v);hi=Math.max(hi,v)}
 }
 if(!isFinite(lo)){lo=0;hi=1}
 // A conserved pool may differ by a few ulps. Never magnify rounding noise.
 if(hi-lo<.01){const mid=(hi+lo)/2,margin=Math.max(.01,Math.abs(mid)*.025);lo=mid-margin;hi=mid+margin}
 const X=t=>(t/maxT*(width-2*pad)+pad).toFixed(2);
 const Y=v=>(height-pad-(v-lo)/(hi-lo)*(height-2*pad)).toFixed(2);
 const path=(arr,old)=>{
   let d='',pen=false;
   for(const row of arr){const v=read(row,g,i);if(v==null){pen=false;continue}
     d+=(pen?'L':'M')+X(row.t)+' '+Y(v);pen=true;
   }
   return '<path d="'+d+'" stroke="'+(old?'#94A3B8':'#002FA7')+'" '+(old?'stroke-dasharray="5 4"':'')+' fill="none" stroke-width="'+(large?2.6:2.2)+'"/>';
 };
 const ticks=(arr,clr)=>arr.map(t=>'<path d="M'+X(t)+' 0V'+height+'" stroke="'+clr+'" stroke-dasharray="4 4"/>').join('');
 let draw=(compare?path(last,true)+ticks(lastMarks,'#CBD5E1'):'')+ticks(marks,'#D97706')+path(samples,false);
 if(!large)return draw;
 return '<svg viewBox="0 0 400 94" preserveAspectRatio="none"><path d="M0 47H400M0 93H400" stroke="#E2E6ED"/>'+draw+'</svg><small>0 — '+fmt(maxT/600)+' 模型分　范围 '+fmt(lo)+' ~ '+fmt(hi)+'</small>';
}
function openGraph(g){
 const extra={A:'carbon',B:'energy'}[g];
 const tabs=extra?'<div class="seg plotTabs"><button data-plot="'+g+'">'+(g==='A'?'辅酶池':'热力学')+'</button><button data-plot="'+extra+'">'+extraPlots[extra].name+'</button></div>':'';
 show(groups[g].name+' · 观察',tabs+'<div id="legend"></div><div class="charts"></div><p id="desc"></p>',true);
 const switchPlot=k=>{
   graph=k;
   for(const button of $('content').querySelectorAll('[data-plot]')){
     button.classList.toggle('active',button.dataset.plot===k);
     button.setAttribute('aria-pressed',String(button.dataset.plot===k));
   }
   renderGraph();
 };
 for(const b of $('content').querySelectorAll('[data-plot]'))b.onclick=()=>switchPlot(b.dataset.plot);
 switchPlot(g);
}
function renderGraph(){
 if(!graph||!$('modal').open)return;
 const g=graph,data=M.metrics(s,flux,focus)[g];
 $('legend').textContent=[context(g),compare&&last.length?'灰虚线为上轮':'',marks.length?'金色竖线为干预时刻':''].filter(Boolean).join('　');
 $('content').querySelector('.charts').innerHTML=(groups[g]||extraPlots[g]).labels.map((l,i)=>
   '<div class="chart"><div>'+l+'<b>'+display(g,i,data[i])+'</b></div>'+lines(g,i,true)+'</div>').join('');
 $('desc').textContent={A:'各区室辅酶量采用相对单位。',B:'ΔG 单位 kJ/mol，左负右正。ATP 净变化计入全部产出与消耗，单位为相对量 / 模型分。',carbon:'除存量和累计量外，均按模型分计。胞质 Pyr 净变化等于糖酵解产量减去转乳酸和入基质两项。',energy:'储量为胞质与基质 ATP 总和。其余为速率，按模型分计。TCA 每轮计 1 份 GTP 的 ATP 当量。',C:'NADH/NAD⁺ 教学范围为 '+redoxRanges+'。基质比值偏低时可继续观察。电子流按电子对 / 模型分计。复合物 Ⅰ 正值表示 NADH → Q，负值表示反向。',D:'ΔpH 为基质减外侧。净方向编码为 +1 向内、−1 向外、0 无净通量。'}[g];
}
function panels(){
 const v=M.metrics(s,flux,focus), prev=samples.at(-2);
 for(const g of visible){
   const p=$('panel'+g),ct=p.querySelector('.context');if(ct)ct.textContent=context(g);
   p.querySelectorAll('.reading').forEach((r,i)=>{
     const n=v[g][i],was=read(prev,g,i),delta=n==null||was==null?0:n-was;
     const b=r.querySelector('b');b.textContent=display(g,i,n);
     b.classList.toggle('alert',(g==='C'&&(failure?.index===i||i===1&&n!=null&&n<M.limits[1].low))||n!=null&&((g==='A'&&[2,5].includes(i)&&n<4)||(g==='B'&&((i===2&&n>0)||(i===5&&n<-.01)))||(g==='D'&&i===0&&n>-105)));
     const arrow=r.querySelector('em');
     arrow.textContent=n==null?'':Math.abs(delta)<.001?'·':delta>0?'↑':'↓';arrow.className=delta<-.001?'down':'';
     if(!teacher)r.querySelector('svg').innerHTML=lines(g,i,false);
   });
   if(g==='B'){
     $('atpStock').textContent='ATP 储量 '+fmt(s.atp+s.mat);
     const mark=p.querySelector('.gauge i');mark.hidden=v.B[2]==null;
     mark.style.left=Math.max(1,Math.min(99,50+v.B[2]/2))+'%';
   }
 }
 const on=step2&&labels;
 const carbon=teacher||role==='A';
 $('upper').hidden=!on||!carbon;
 $('lower').hidden=!on||(!carbon&&role!=='C');
 const strip=(name,d,g)=>'<span>'+name+'</span><span>DHAP <b>'+fmt(d)+'</b></span><span>甘油-3-磷酸 <b>'+fmt(g)+'</b></span>';
 $('upper').innerHTML=strip('胞质',s.d,s.g);
 $('lower').innerHTML=(carbon?strip('基质',s.md,s.mg):'')+(teacher||role==='C'?'<span>氧化速率 <b>'+fmt(flux.fg)+'</b></span>':'');
 $('timer').textContent=(s.t/ticksPerSecond).toFixed(1)+' s';
 $('modelTime').textContent='模型 '+clock(s.t)+' 分:秒';
 renderGraph();
}
function inspector(){
 const box=$('inspector'), k=pick||focus;
 box.hidden=!(edit&&k&&(pick||inspected));
 if(box.hidden)return;
 const p=proteins[k],o=cfg[k];
 let html='<strong>'+p.name+'</strong>';
 const option=(key,value,name)=>'<button data-prop="'+key+'" data-value="'+value+'" class="'+(o[key]===value?'chosen':'')+'">'+name+'</button>';
 if(pick)html+='　请点选高亮位置';
 else{
   if(k==='h'||k==='p'){
     html+=[0,1,2].map(v=>option('atp',v,v?v+' ATP':'被动')).join('');
     if(o.atp)html+=option('dir',1,'向内')+option('dir',-1,'向外');
   }
   if(k==='l')html+=['关闭','低','中','高'].map((l,i)=>option('level',i,l)).join('');
   if(k==='f')html+='<button data-prop="flip">翻转 · 当前'+(o.flip?'基质侧':'膜间隙侧')+'</button>';
   html+='<button class="remove" data-prop="remove">移除</button>';
 }
 const hint=k==='c'&&o?.slot==='space'?'（外膜 VDAC 允许小分子快速平衡，膜间隙与胞质共享同一反应池）':'';
 box.innerHTML=html+'<button data-prop="close">'+(pick?'取消':'完成')+'</button><small>'+p.info+hint+'</small>';
}
function drawTray(fresh=false){
 $('tray').hidden=!edit;
 if(!edit)return;
 $('tray').innerHTML=(step2?['h','n','l','p','c','f']:['h','n','l']).map((k,i)=>
   '<button data-pick="'+k+'" '+(cfg[k]?'disabled':'')+' class="'+(pick===k?'chosen':fresh&&i>=3?'fresh':'')+'"><canvas class="molecule" width="112" height="112" aria-hidden="true"></canvas>'+proteins[k].name+(cfg[k]?' ✓':'')+'</button>').join('');
 for(const cv of $('tray').querySelectorAll('.molecule')){
   const k=cv.parentElement.dataset.pick,c=cv.getContext('2d');
   c.translate(56,56);c.scale(1.12,1.12);
   Proteins.draw(c,k,Scene.colors[k],false,null,Proteins.icon(k),true);
 }
}
Proteins.toolkit.addEventListener('load',()=>{if(edit)drawTray()});
function layout(fresh=false){
 $('lab').classList.toggle('editing',edit);
 $('layout').classList.toggle('monitor',monitor);
 $('design').classList.toggle('active',edit);$('observe').classList.toggle('active',!edit);
 $('design').disabled=playing||!!failure;
 $('stageLabel').textContent=step2?'阶段 02':'阶段 01';
 $('more').hidden=step2;$('labels').hidden=!step2||(!teacher&&!'AC'.includes(role));
 $('labels').classList.toggle('on',labels);
 $('compare').hidden=!last.length;$('compare').classList.toggle('on',compare);
 $('run').textContent=failure?'已终止':playing?'Ⅱ 暂停':s.t?'▶ 继续':'▶ 运行';
 $('run').disabled=!!failure;
 $('runState').textContent=failure?stopReason(failure):playing?'运行中':s.t?'已暂停':'待运行';
 $('run').parentElement.classList.toggle('ended',!!failure);
 $('reset').disabled=playing;
 $('mode').textContent=failure?'终止原因':edit?(teacher?'观察面板':monitor?'收起监测':'展开监测'):'修改方案';
 $('mode').disabled=playing;
 drawTray(fresh);inspector();Scene.layout(cfg,focus,pick,s,flux,step2);panels();
}
function change(action){
 if(s.t&&marks.at(-1)!==s.t)marks.push(s.t);
 flux=M.flux(s,cfg);savePoint();record(action);layout();
}
function select(k){
 if(pick)return;
 focus=k;inspected=true;
 layout();
 if(!edit)note(proteins[k].name+' · '+placement(k));
}
function install(slot){
 if(!edit||!pick||cfg[pick])return;
 const k=pick;cfg[k]={slot,atp:0,dir:1,level:1,flip:false};
 focus=k;pick='';inspected=true;
 change('安装 '+proteins[k].name);
}
$('inspector').onclick=e=>{
 const key=e.target.dataset.prop;
 if(!edit||!key)return;
 if(key==='close'){inspected=false;pick='';layout();return}
 const k=focus, o=cfg[k];if(!o)return;
 if(key==='remove'){
   delete cfg[k];focus='';inspected=false;change('移除 '+proteins[k].name);
 }else{
   if(key==='flip')o.flip=!o.flip;
   else o[key]=+e.target.dataset.value;
   change((key==='flip'?'翻转 ':'调节 ')+proteins[k].name+' · '+placement(k));
 }
};
$('tray').onclick=e=>{
 const k=e.target.closest('button')?.dataset.pick;
 if(!edit||!k||cfg[k])return;
 pick=pick===k?'':k;inspected=false;
 if(pick)$('scroll').scrollLeft=0;
 layout();
};
function setMode(next){
 if(playing||failure)return;
 edit=next;pick='';monitor=false;inspected=edit&&!!focus;layout();
}
$('mode').onclick=()=>{if(failure)showFailure();else if(edit&&!teacher){monitor=!monitor;layout()}else setMode(!edit)};
$('design').onclick=()=>setMode(true);$('observe').onclick=()=>setMode(false);
$('labels').onclick=()=>{labels=!labels;layout()};
$('compare').onclick=()=>{compare=!compare;layout();note(compare?'已显示上一轮灰色虚线':'已隐藏上一轮对照')};
$('more').onclick=()=>{
 step2=true;record('开放第二批蛋白');layout(true);
 note(edit?'第二批蛋白已加入工具箱':'第二批蛋白已开放，进入 IF 设计可装配');
};
$('reset').onclick=()=>{
 if(playing)return;
 if(s.t){last=samples;lastMarks=marks;compare=true}
 failure=null;sampleStride=sampleStep;
 samples=[];marks=[];s=M.initial();flux=M.flux(s,cfg);pick='';inspected=false;savePoint();
 record('恢复初始');layout();note('已恢复初始状态，保留装配和阶段');
};
function advance(target){
 while(s.t<target&&!failure){
   const previous=s.lact,imported=s.imported;
   const rates=M.flux(s,cfg);
   M.step(s,cfg,rates);
   Scene.recordTransport(s,previous,imported,rates);
   failure=M.redoxFailure(s);
   if(s.t%sampleStep===0){flux=M.flux(s,cfg);savePoint()}
 }
 flux=M.flux(s,cfg);
}
function animate(now){
 if(!playing)return;
 const before=s.t;
 const target=runTick+Math.max(0,Math.floor((now-runStart)*ticksPerSecond/1000));
 advance(target);
 if(failure){pause();showFailure();return}
 if(s.t!==before)Scene.update(s,flux);
 if(Math.floor(before/sampleStep)!==Math.floor(s.t/sampleStep))panels();
 frame=requestAnimationFrame(animate);
}
function pause(){
 cancelAnimationFrame(frame);playing=false;savePoint();
 record(failure?stopReason(failure)+' · 本轮模拟终止':'暂停',true);layout();
}
$('run').onclick=()=>{
 if(failure)return;
 if(playing){pause();return}
 edit=false;pick='';inspected=false;monitor=false;
 runTick=s.t;
 playing=true;record(s.t?'继续':'运行');layout();runStart=performance.now();frame=requestAnimationFrame(animate);
};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)pause()});
initPanels();savePoint();layout();
(()=>{
 const head=document.querySelector('header'),hint=$('topHint');
 let hideTimer=0;
 const open=()=>{clearTimeout(hideTimer);head.classList.add('peek')};
 const scheduleHide=()=>{clearTimeout(hideTimer);hideTimer=setTimeout(()=>head.classList.remove('peek'),220)};
 document.addEventListener('mousemove',e=>{
  if(e.clientY<=16)open();
  else if(head.classList.contains('peek')&&e.clientY>head.offsetHeight+16&&!head.matches(':hover'))scheduleHide();
 },{passive:true});
 head.addEventListener('mouseenter',open);
 head.addEventListener('mouseleave',scheduleHide);
 hint.addEventListener('click',open);
 document.addEventListener('pointerdown',e=>{if(head.classList.contains('peek')&&!head.contains(e.target)&&!hint.contains(e.target))head.classList.remove('peek')});
})();
