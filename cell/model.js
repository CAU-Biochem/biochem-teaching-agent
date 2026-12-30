/* 固定步长，时间单位为模型分钟。量用相对单位，电势为基质相对膜间隙的 mV。
   依据 Beard (2005) 的质子回路结构构造降阶教学模型。参数与速率律为课堂假设。 */
const CellModel = (() => {
  const RT = 2.577, F = 0.096485, dt = 1 / 600;
  // pH 7 下的中点电势 (mV) 与恒定供氧近似。Q 用电子对计，量为课堂相对单位。
  const eNad=-320, eQ=90, eOxygen=790, outerPH=7.2, qTotal=4;
  const clamp = (v, lo, hi) => Math.max(lo,Math.min(hi,v));
  const sat = (v,k) => v/(v+k);
  const ratio = (x,y) => y>1e-8 ? x/y : null;
  // 本原型相对量的课堂终止条件，非生理参考区间。与代谢速率律分离。
  const limits = [
    {zone:'胞质',h:'ch',n:'cn',low:0.01,high:0.25},
    {zone:'基质',h:'mh',n:'mn',low:0.1,high:10,lowWarning:true}
  ];
  function redoxFailure(s) {
    for(const [index,limit] of limits.entries()){
      const value=ratio(s[limit.h],s[limit.n]);
      if(value===null||!Number.isFinite(value)||(!limit.lowWarning&&value<limit.low)||value>limit.high)
        return {index,...limit,value};
    }
    return null;
  }
  const initial = () => ({
    t:0, synthesized:0, ch:0.8, cn:15.2, mh:10, mn:14, d:9, g:0.3, md:0, mg:0,
    pyr:2, mpyr:1, acetyl:1, lact:0, imported:0, co2:0, carbonIn:0,
    psi:-160, ph:0.45, atp:45, mat:14, qh:0.2*qTotal
  });
  const move = {h:['ch','mh',-2], n:['cn','mn',-1], p:['g','mg',-2]};
  // ATP/ADP 随负荷变化。Pi 及活度系数并入参考水解功。
  const referenceWork=46;
  function work(a,total) {
    return referenceWork + RT*Math.log(Math.max(1e-8,a)/Math.max(1e-8,total-a));
  }
  function transport(s,k,opt,force) {
    if(k==='l'){
      const j = [0,0.10,0.36,1.0][opt.level]*force;
      return {j, dg:-force*F, cost:0, total:-force*F, charge:1, ratio:10**(-s.ph), spent:0};
    }
    const [c,m,z]=move[k], out=s[c], inside=s[m]/0.4;
    const count=opt.atp||0, dir=count?opt.dir:1;
    const cost=count ? -count*work(s.atp,60):0;
    const chemical=(out<1e-8 || inside<1e-8)?null:RT*Math.log(inside/out);
    const dg=chemical===null?null:dir*(chemical+z*F*s.psi);
    const total=dg===null?null:dg+cost;
    // 空池极限仅用于计算通量，界面不呈现无定义的自由能。
    let drive=total===null ? (dir>0 ? inside-out : out-inside)*1e10 : total;
    let v = -Math.tanh(drive/8);
    // 主动运输为单向门控，不反向合成 ATP。
    if(count) v=Math.max(0,v)*sat(s.atp,1);
    const signed=v*dir, donor=signed>0?out:inside;
    const j=(k==='n'?10:13)*signed*sat(donor,0.7);
    return {j,dg,total,cost,charge:z,ratio:ratio(inside,out),spent:count*Math.abs(j)};
  }
  const pmf=s=>-s.psi+Math.LN10*RT/F*s.ph;
  // 复合体Ⅰ：NADH + Q + H⁺(基质) ⇌ NAD⁺ + QH₂，并耦合 4 H⁺ 外排。
  // rev/fwd = exp(ΔG/RT)。直接用两项相减，空池时无需取对数或添加虚假底物。
  function complexI(s,force,redQ) {
    const dg0=-2*F*(eQ-eNad)+RT*Math.LN10*(outerPH+s.ph-7);
    const fwd=s.mh*(1-redQ);
    const rev=s.mn*redQ*Math.exp((dg0+4*F*force)/RT);
    return (fwd-rev)/(5+fwd+rev);
  }
  // 合并Ⅲ、Ⅳ，每对电子外排 6 H⁺，常氧条件下只计向氧传递。
  function terminal(force,redQ) {
    const cost=6*F*force-2*F*(eOxygen-eQ);
    return Math.max(0,redQ-(1-redQ)*Math.exp(cost/RT));
  }
  // 汇总脱氢速率，NADH 对 NAD⁺ 的竞争性抑制为教学近似。
  const dehydrogenases=s=>sat(s.mn,4*(1+s.mh/5));
  // 整数教学近似。转运耗散不能用于驱动基质 ATP 的合成。
  const rotorH=3, exportH=1;
  const synthase=(s,force)=>sat(20-s.mat,3)*Math.tanh(Math.max(0,rotorH*F*force-work(s.mat,20))/26);
  const exchange=s=>sat(s.mat,5)*sat(60-s.atp,9)*clamp(-s.psi/155,0,1.2);
  const glycolysis=s=>13*sat(s.cn,2)*sat(s.d,3)*sat(60-s.atp,2);
  // 一次性用共同的供碳起点定标。基质丙酮酸和乙酰基都有有限初始量。
  const pdhGate=s=>sat(s.mpyr,.7)*dehydrogenases(s)/(1+s.acetyl/3);
  const tcaGate=s=>sat(s.acetyl,.7)*dehydrogenases(s)*(1-s.qh/qTotal)*sat(20-s.mat,1);
  const capacity=(()=>{
    const s=initial(), force=pmf(s), redQ=s.qh/qTotal;
    const cycle=4,ci=4*cycle, downstream=ci+cycle;
    const atp=(4*ci+6*downstream-0.04*force-exportH*cycle)/(rotorH+exportH);
    const output=atp+cycle;
    return {
      ci:ci/complexI(s,force,redQ),pdh:cycle/pdhGate(s),tca:cycle/tcaGate(s),
      downstream:downstream/terminal(force,redQ),
      synth:atp/synthase(s,force),ant:output/exchange(s),
      load:(output+glycolysis(s))/sat(s.atp,14)
    };
  })();
  function flux(s,config) {
    const force=pmf(s);
    const tr={};
    for(const k of ['h','n','p','l']) if(config[k]) tr[k]=transport(s,k,config[k],force);
    const h=tr.h?.j||0, n=tr.n?.j||0,p=tr.p?.j||0,leak=tr.l?.j||0;
    const spent=(tr.h?.spent||0)+(tr.p?.spent||0);
    // 一份三碳底物生成一份丙酮酸、一份 NADH 和一份净 ATP。
    const feed=10.6/(1+s.d/40);
    const glycol=glycolysis(s);
    const ldh=42*sat(s.ch,1.6)*sat(s.pyr,3.3);
    // 教学近似：仅葡萄糖供碳，优先为胞质还原当量预留等量丙酮酸。
    // 剩余的丙酮酸可经 MPC 进入基质，基质积累时净摄取减慢。
    const available=Math.max(0,s.pyr-s.ch);
    const mpc=10*sat(available,1.2)/(1+s.mpyr/4);
    const pdh=capacity.pdh*pdhGate(s);
    const matrix=config.c?.slot==='matrix';
    const [red,ox,dh,gl]=matrix?[s.mh,s.mn,s.md,s.mg]:[s.ch,s.cn,s.d,s.g];
    const cg=config.c ? 18*(red*dh-ox*gl/80)/((red+0.75+ox/80)*(dh+gl/5+1)):0;
    const inward=config.f?.flip;
    const redQ=s.qh/qTotal, oxQ=1-redQ;
    const fg=config.f ? 16*sat(inward?s.mg:s.g,1.5)*oxQ:0;
    // 每次 PDH 生成 1 NADH；每轮 TCA 生成 3 NADH、1 QH₂ 和 1 GTP 当量。
    const tca=capacity.tca*tcaGate(s);
    const matrixNadh=pdh+3*tca;
    const ci=capacity.ci*complexI(s,force,redQ);
    const q=tca+fg;
    const downstream=capacity.downstream*terminal(force,redQ);
    // At very low matrix ATP the log term is stiff. Bound only the synthase
    // increment by the ATP pool at equilibrium for this step's fixed force.
    const equilibriumATP=20/(1+Math.exp((referenceWork-rotorH*F*force)/RT));
    const synth=Math.min(capacity.synth*synthase(s,force),Math.max(0,equilibriumATP-s.mat)/dt);
    const ant=capacity.ant*exchange(s);
    const load=capacity.load*sat(s.atp,14);
    // 每份氧化磷酸化 ATP 计 3 个合酶质子 + 1 个 ANT/PiC 转运质子当量（共 4 H⁺）。
    const pumpI=4*ci, pumpIII=4*downstream, pumpIV=2*downstream;
    const balance=pumpI+pumpIII+pumpIV-rotorH*synth-exportH*ant-0.04*force-leak;
    const charge=balance+2*h+n+2*p;
    const atpNet=glycol+tca+synth-spent-load;
    return {tr,h,n,p,leak,feed,glycol,ldh,mpc,pdh,cg,matrix,fg,inward,tca,matrixNadh,ci,q,downstream,pumpI,pumpIII,pumpIV,synth,spent,ant,load,atpNet,balance,charge};
  }
  function step(s,cfg,a=flux(s,cfg)) {
    const cr=a.glycol-a.ldh-(a.matrix?0:a.cg), mr=a.matrixNadh-a.ci-(a.matrix?a.cg:0);
    s.ch+=(cr-a.h)*dt; s.cn+=(-cr-a.n)*dt;
    s.mh+=(mr+a.h)*dt; s.mn+=(-mr+a.n)*dt;
    s.qh+=(a.ci+a.q-a.downstream)*dt;
    const outer=(a.matrix?0:a.cg)-(a.inward?0:a.fg);
    const inner=(a.matrix?a.cg:0)-(a.inward?a.fg:0);
    s.d+=(a.feed-a.glycol-outer)*dt; s.g+=(outer-a.p)*dt;
    s.md-=inner*dt; s.mg+=(inner+a.p)*dt;
    s.pyr+=(a.glycol-a.ldh-a.mpc)*dt; s.lact+=a.ldh*dt;
    s.imported+=a.mpc*dt;
    s.mpyr+=(a.mpc-a.pdh)*dt; s.acetyl+=(a.pdh-a.tca)*dt;
    s.co2+=(a.pdh+2*a.tca)*dt; s.carbonIn+=3*a.feed*dt;
    s.mat+=(a.synth+a.tca-a.ant)*dt;
    // 仅供转子动画读取的累计合成量，不参与任何速率律。
    s.synthesized+=a.synth*dt;
    s.atp+=(a.ant+a.glycol-a.spent-a.load)*dt;
    // 有效电容、缓冲与离子松弛。电荷和化学梯度分别响应。
    // 电势与 ΔpH 之间重新分配质子动力势，不从固定静息电势补充能量。
    const relax=.65*(s.ph+.45/160*s.psi);
    s.psi+=(-1.45*a.charge-Math.LN10*RT/F*relax)*dt;
    s.ph+=(0.003*a.balance-relax)*dt;
    s.t++;
    return s;
  }
  function metrics(s,a,k) {
    const tr=a.tr[k];
    return {A:[s.ch,s.cn,s.ch+s.cn,s.mh,s.mn,s.mh+s.mn],
      B:[tr?.dg??null,tr?.cost??null,tr?.total??null,a.synth,a.spent,a.atpNet],
      C:[ratio(s.ch,s.cn),ratio(s.mh,s.mn),a.glycol,a.ldh,a.ci,a.q],
      D:[s.psi,s.ph,tr?.ratio??null,tr?.charge??null,tr?Math.sign(Math.abs(tr.j)<1e-5?0:tr.j):null,tr?Math.abs(tr.j):null],
      carbon:[a.glycol,a.ldh,a.mpc,s.mpyr,a.pdh,a.tca],
      energy:[a.glycol,a.tca,a.synth,a.spent,a.load,s.atp+s.mat]};
  }
  return {initial,step,flux,metrics,dt,limits,redoxFailure,qTotal};
})();
if(typeof module!=='undefined') module.exports=CellModel;
