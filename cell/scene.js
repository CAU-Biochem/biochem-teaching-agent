// Trace selected paths through the existing fluxes. No extra reaction in CellModel.
const CellRoutes=(()=>{
  const slots=[.052,.142,.232,.322,.412],mpc=.489;
  function pores(cfg){
    // Sort by installation site rather than insertion order so the paths cannot cross.
    const keys=['h','n'].filter(k=>cfg[k]).sort((a,b)=>cfg[a].slot-cfg[b].slot);
    const x=[.145,.32,.55],index={};
    keys.forEach((k,i)=>{
      const site=slots[cfg[k].slot],j=keys.length===1&&site>.22?1:i;
      index[k]=j;
      x[j]=j?Math.max(x[0]+.125,site):Math.max(.14,site);
    });
    return {x,index};
  }
  // A single parameter traverses both membrane centres, in either direction.
  function crossing(x,outer,yo,yi,cyto){
    return [[0,cyto,.135],[.16,outer,yo-.081],[.25,outer,yo],[.34,outer,yo+.081],
      [.55,x,yi-.097],[.68,x,yi],[.83,x,yi+.1],[1,x,.844]];
  }
  function pyrCrossing(outer,yo,yi){
    return [[0,.16,.086],[.17,outer-.025,.09],[.22,outer,yo-.073],[.28,outer,yo],
      [.35,outer,yo+.081],[.44,mpc,yi-.097],[.53,mpc,yi],[.62,mpc,yi+.1],
      [.74,.528,.908],[1,.914,.951]];
  }
  function point(path,u){
    const end=path.length-1;
    let j=1;
    while(j<end&&u>path[j][0])j++;
    const [t,x,y]=path[j-1],[next,X,Y]=path[j];
    const v=Math.max(0,Math.min(1,(u-t)/(next-t)));
    return [x+(X-x)*v*v*(3-2*v),y+(Y-y)*v];
  }
  // Both views sample the same integrated H+ throughput. A tracer represents
  // 2.5 relative units. Its travel time does not set the pump rate.
  function pumpTracers(){
    const life=96, packet=2.5;
    const lanes=['pumpI','pumpIII','pumpIV'].map(key=>({key,flights:[]}));
    function clear(){
      for(const lane of lanes){
        lane.flights.length=0;
        lane.remainder=0;
        lane.direction=0;
        lane.serial=0;
      }
    }
    clear();
    function record(tick,rates,dt){
      for(const lane of lanes){
        const v=rates[lane.key], direction=Math.sign(v), list=lane.flights;
        while(list.length && tick-list[0].start>=life)list.shift();
        if(!direction)continue;
        if(direction!==lane.direction){
          list.length=0;
          lane.direction=direction;
          lane.remainder=0;
        }
        lane.remainder+=Math.abs(v)*dt;
        // Include exact packet boundaries after hundreds of floating-point additions.
        while(lane.remainder>=packet-1e-12){
          lane.remainder=Math.max(0,lane.remainder-packet);
          list.push({start:tick,i:lane.serial++%60,direction});
        }
      }
    }
    return {clear,record,lanes,life};
  }
  return {slots,mpc,pores,crossing,pyrCrossing,point,pumpTracers};
})();

// Animated bilayers, fixed respiratory complexes and a foreground reaction layer.
const Scene=(()=>{
  const colors={h:'#b48dff',n:'#4fdfbe',l:'#ff8d80',c:'#77d75c',f:'#f0bd54',p:'#4ad7ed'};
  const {slots,mpc}=CellRoutes, rows={cyto:.14,space:.46,matrix:.845};
  const outerY=.31,innerY=.63;
  let w,h,base,fx,tissue,lastTick=-1,config={},state,flow,focus='',pick='',tick=0;
  const el=id=>document.getElementById(id);
  // The canvas and its key share a single palette, including both electron entry routes.
  const beads={h:'#ffca47',n:'#42f4d6',pyr:'#ff8661',l:'#ff74bd',electron:'#ffffff',atp:'#aa91ff',p:'#a3f668',qh:'#d38e26'};
  const names={h:'NADH',n:'NAD⁺',pyr:'Pyr',l:'H⁺',electron:'e⁻',atp:'ATP',p:'甘油-3-磷酸',qh:'QH₂'};
  // Fixed display ranges, so the same flux keeps its colour across runs.
  const pathways=Object.entries({glycol:10,ldh:10,tca:5}).map(([key,limit])=>({key,limit,node:el(key)}));
  function shadePathways(){
    for(const p of pathways){
      const level=Math.round(100*Math.max(0,Math.min(1,flow[p.key]/p.limit)));
      if(level===p.level)continue;
      p.level=level;
      p.node.style.setProperty('--level',level/100);
    }
  }
  const occluders=[];
  const legend=el('legendBar');
  for(const [key,label] of Object.entries(names)){
    const item=document.createElement('span');
    item.setAttribute('role','listitem');item.style.setProperty('--bead',beads[key]);
    const swatch=document.createElement('canvas');
    swatch.width=swatch.height=40;swatch.setAttribute('aria-hidden','true');
    dot(swatch.getContext('2d'),20,20,17,beads[key]);
    item.append(swatch,label);item.dataset.bead=key;legend.append(item);
    if(key==='pyr')item.title='丙酮酸（Pyr）';
  }
  const etc=[.604,.768,.847,.935],qX=.696;
  const resting=(x,inner)=>h*((inner?innerY:outerY)+.016*Math.sin(11*x)+.008*Math.cos(24*x));
  const phase=()=>Math.floor(tick/2)*2/ticksPerSecond*Math.PI/3;
  function wave(x,anchors){
    let weight=1;
    for(const a of anchors)weight=Math.min(weight,Math.abs(a-x)*24);
    return weight*weight*(.122*Math.sin(17*x-phase())+.048*Math.sin(35*x+2*phase()));
  }
  let outerSites=[],innerSites=etc,tracks={};
  const pumps=CellRoutes.pumpTracers();
  const yMem=(x,inner)=>resting(x,inner)+halfMembrane()*wave(x,inner?innerSites:outerSites);
  const solubleX=slot=>slot==='cyto'?.38:.26;
  const where=(k,o)=>k==='c'?[solubleX(o.slot)*w,h*rows[o.slot]]:[w*slots[o.slot],yMem(slots[o.slot],true)];
  const proteinSize=()=>Math.min(.088*w,.225*h,105);
  const halfMembrane=()=>Math.min(h*.04,w*.024,34);
  const unit=()=>Math.min(w*.000565,h*.00144);
  function drawMembranes(force=false){
    // Reuse the previous environmental frame at 60 Hz. Pause and replay use model time.
    if(!force&&lastTick===Math.floor(tick/2))return;
    lastTick=Math.floor(tick/2);
    Layers.environment(tissue,w,h,innerY,outerY);
    if(!Layers.ready())return;
    Layers.membrane(tissue,w,halfMembrane()*.86,x=>yMem(x,false),true);
    Layers.membrane(tissue,w,halfMembrane(),x=>yMem(x,true));
  }
  function dot(ctx,x,y,r,c,glow=0) {
    const g=ctx.createRadialGradient(x-r*.28,y-r*.4,.05*r,x,y,r);
    g.addColorStop(0,'#fff');g.addColorStop(.32,c);g.addColorStop(1,c+'95');
    if(glow){ctx.shadowBlur=glow;ctx.shadowColor=c}
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill();ctx.shadowBlur=0;
    if(c===beads.qh){
      ctx.fillStyle='#fff';
      for(const side of [-1,1]){
        ctx.beginPath();ctx.arc(x+side*r*.43,y,r*.24,0,2*Math.PI);ctx.fill();
      }
    }
  }
  // Volumetric 3D H+ sphere: depth z in [0 (far/deep), 1 (near/front)] controls size,
  // directional key light, atmospheric IMS haze, rim bounce and subtle bokeh glow.
  function protonDot(ctx,x,y,baseR,z,alpha=1){
    const d=Math.max(0,Math.min(1,z));
    const r=baseR*(.44+.82*d);
    const a=alpha*(.24+.76*d);
    if(a<=.01||r<=.4)return;
    ctx.save();
    ctx.globalAlpha=a;
    // Soft volumetric halo for depth-of-field feel (stronger diffuse bloom in far layer, crisp glow in front)
    const haloR=r*(2.25-.45*d);
    const halo=ctx.createRadialGradient(x,y,r*.3,x,y,haloR);
    halo.addColorStop(0,`rgba(255,116,189,${(.16+.18*d).toFixed(3)})`);
    halo.addColorStop(1,'rgba(255,116,189,0)');
    ctx.fillStyle=halo;
    ctx.beginPath();ctx.arc(x,y,haloR,0,2*Math.PI);ctx.fill();
    // 3D sphere shading: upper-left key light + cool deep-blue/magenta atmospheric tint in back
    const lx=x-r*(.30+.08*d), ly=y-r*(.34+.08*d);
    const g=ctx.createRadialGradient(lx,ly,r*.06,x+r*.08,y+r*.1,r*1.08);
    const hi=Math.round(215+40*d), midR=Math.round(185+70*d), midG=Math.round(88+32*d), midB=Math.round(168+24*d);
    const shR=Math.round(72+64*d), shG=Math.round(38+16*d), shB=Math.round(108+28*d);
    g.addColorStop(0,`rgb(${hi},${Math.round(hi*.94)},${hi})`);
    g.addColorStop(.28+(.1*(1-d)),`rgb(${midR},${midG},${midB})`);
    g.addColorStop(.82,`rgb(${shR},${shG},${shB})`);
    g.addColorStop(1,`rgba(${Math.round(shR*.65)},${Math.round(shG*.75)},${Math.round(shB*1.12)},.88)`);
    ctx.fillStyle=g;
    ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill();
    // Subtle specular pinpoint on mid-to-front spheres
    if(d>.42){
      ctx.fillStyle=`rgba(255,255,255,${((d-.35)*.85).toFixed(3)})`;
      ctx.beginPath();ctx.arc(x-r*.28,y-r*.31,r*(.14+.07*d),0,2*Math.PI);ctx.fill();
    }
    ctx.restore();
  }
  // Deterministic 3D proton sea particles distributed throughout the IMS volume
  const seaParticles=Array.from({length:56},(_,i)=>{
    const h1=Math.sin(i*12.9898+78.233)*43758.5453;
    const h2=Math.sin(i*39.3468+11.135)*24634.6345;
    const h3=Math.sin(i*73.156+52.719)*19283.4123;
    const f1=h1-Math.floor(h1), f2=h2-Math.floor(h2), f3=h3-Math.floor(h3);
    return {
      x:(i+.15+f1*.7)/56,
      y:.12+.76*f2,
      z:f3,
      vx:.0045+.007*f3,
      ph1:f1*6.283,
      ph2:f2*6.283,
      ph3:f3*6.283,
      ampY:.06+.08*f1,
      ampZ:.12+.14*f2
    };
  });
  function drawProtonSea(ctx,W,H,t,baseR,topFn,botFn,phRatio){
    const density=Math.max(.22,Math.min(1.15,phRatio));
    const count=Math.max(14,Math.round(seaParticles.length*Math.min(1,density)));
    const items=[];
    for(let i=0;i<count;i++){
      const p=seaParticles[i];
      // Gentle lateral drift + 3D Brownian-like breathing across (x, y, z)
      const ux=(p.x+t*p.vx+.008*Math.sin(t*.85+p.ph1))%1;
      const x=ux*W;
      const top=topFn(ux), bot=botFn(ux);
      const span=Math.max(8,bot-top);
      const uy=Math.max(.04,Math.min(.96,p.y+p.ampY*Math.sin(t*(.9+p.z*.6)+p.ph2)));
      const y=top+uy*span;
      const z=Math.max(.04,Math.min(.98,p.z+p.ampZ*Math.sin(t*.65+p.ph3)));
      // Soft edge fade near left/right viewport boundaries so wrap-around is seamless
      const edge=Math.min(1,ux*18,(1-ux)*18);
      items.push({x,y,z,alpha:edge*(.65+.35*Math.min(1,density))});
    }
    items.sort((a,b)=>a.z-b.z);
    for(const it of items)protonDot(ctx,it.x,it.y,baseR,it.z,it.alpha);
  }
  function caption(txt,x,y,clr='#e4fffb',align='center',scale=1){
    const c=base;
    c.font='600 '+Math.max(11,Math.min(w/38,h/21,27)*scale)+'px "Calibri","KaiTi","STKaiti","Kaiti SC","楷体",serif';
    c.textAlign=align;c.textBaseline='middle';c.shadowColor='#001418';c.shadowBlur=5;
    c.lineWidth=3;c.strokeStyle='#021c21b0';c.strokeText(txt,x,y);c.fillStyle=clr;c.fillText(txt,x,y);c.shadowBlur=0;
  }
  function fixedProtein(x,y,size,color,kind){
    // The membrane thickness and the horizontal slot spacing scale independently.
    const span=kind==='vdac'?32:0;
    const sy=span?Math.max(size/100,halfMembrane()/span):size/100;
    base.save();base.translate(x,y);
    base.rotate(Layers.slope(t=>resting(t,kind!=='vdac'),x/w,w));
    base.scale(size/100,sy);
    const mask=config.f && x>slots[config.f.slot]*w && x<qX*w && y>.5*h;
    Proteins.draw(base,kind,color,false,mask?occluders:null);
    base.restore();
  }
  // Time is derived from model ticks, so changing the view cannot advance the animation.
  const active=v=>Math.abs(v)>.001;
  const transitPhase=(k,t)=>k==='h'||k==='n'?(t*.38+(k==='h'?.06:.19))%1:(t*.72+slots[config[k].slot]*2)%1;
  const enzymePhase=(k,t)=>k==='f'?(t*.46*carrierCount())%1:(t*.72)%1;
  function toolFrame(k,o,t){
    if(k==='l')return o.level;
    if(k==='c'||k==='f'){
      if(!active(k==='c'?flow.cg:flow.fg))return 0;
      return Math.round(4*Math.sin(Math.PI*enzymePhase(k,t))**2);
    }
    const j=flow.tr[k].j;
    if(!active(j))return 3;
    const phase=transitPhase(k,t);
    const u=k==='h'||k==='n'?(phase+(j>0?.76:.12))%1:phase;
    // Bind on the donor side, occlude, release and reset empty.
    const progress=u<.76?(u-.22)/.44:(1-u)/.24;
    const i=Math.round(6*Math.min(1,Math.max(0,progress)));
    return j>0?i:6-i;
  }
  function drawTools(t){
    const size=proteinSize()/100;
    for(const [k,o] of Object.entries(config)){
      const [x,y]=where(k,o);
      fx.save();fx.translate(x,y);
      if(k!=='c')fx.rotate(Layers.slope(t=>resting(t,true),x/w,w));
      fx.scale(size,o.flip?-size:size);
      Proteins.draw(fx,k,colors[k],o.atp,null,toolFrame(k,o,t));
      fx.restore();
    }
  }
  const atpX=etc[3], motorSize=()=>unit()*113;
  const detail=el('atpDetail');
  let detailMode='';
  function setDetail(mode){
    detailMode=mode;
    detail.classList.toggle('motor',mode==='motor');
    detail.hidden=!mode;el('scroll').inert=!!mode;el('zoom').hidden=!!mode;
    el('chain').setAttribute('aria-expanded',String(!!mode));
    el('chain').textContent=mode==='chain'?'ATP 合酶剖面':'呼吸链';
    el('chain').setAttribute('aria-label',mode==='chain'?'查看 ATP 合酶剖面':'放大呼吸链');
    el('section').setAttribute('aria-label',mode==='chain'?'线粒体内膜上的复合物Ⅰ、Ⅲ、Ⅳ和 ATP 合酶':'ATP 合酶剖面，H⁺ 经 F₀ 回流，c 环带动 F₁ 中的 γ 轴旋转');
    if(mode)el('closeDetail').focus({preventScroll:true});
    else drawMembranes(true);
    drawFlow();
  }
  el('chain').onclick=()=>setDetail(detailMode==='chain'?'motor':'chain');
  el('closeDetail').onclick=()=>setDetail('');
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!detail.hidden&&!el('modal').open)setDetail('');
  });
  // Turn the rotor by the integrated synthase flux. Particles are illustrative,
  // not a count of ions. A proton leaves F0 on the matrix side, clear of F1.
  function synthase(c,x,y,size,large){
    c.save();c.translate(x,y);c.scale(size/100,size/100);
    const turns=state.synthesized/3;
    if(large)Layers.motor(c,turns);
    else Layers.complex(c,3,0,0,100/113,Layers.slope(t=>resting(t,true),atpX,w),turns);
    if(flow.synth>.001){
      const transit=turns*1.25;
      const baseR=large?4.1:5.1;
      for(let i=0;i<5;i++){
        const u=(transit+i/5)%1;
        const spread=(i%2?1:-1)*(16+14*(i%3));
        const seaZ=.36+.48*((i*37%10)/10);
        if(u<.36){
          // Drawn smoothly out of the IMS proton sea into the F0 entrance
          const k=u/.36, ease=k*k*(3-2*k);
          const sx=25+spread*(1-ease)*(1-ease) - (large?0:18*(1-ease));
          const sy=-128*(1-ease)-57*ease + Math.sin(k*Math.PI)*(-8);
          const z=seaZ+(0.86-seaZ)*ease;
          const alpha=Math.min(1,k*2.4);
          protonDot(c,sx,sy,baseR,z,alpha);
        }else{
          // Flowing through F0 channel into the matrix
          const k=(u-.36)/.64;
          const px=large?26-7*Math.sin(k*Math.PI)+7*k**4:25+7*Math.sin(k*Math.PI);
          const py=-57+114*k;
          const alpha=k>.82?(1-k)/.18:1;
          protonDot(c,px,py,baseR,.86-.14*k,alpha);
        }
      }
      for(let i=0;i<3;i++){
        const t=(turns+i/3)%1;
        dot(c,-42-74*t,108+18*Math.sin(t*2.5),large?4.4:5,beads.atp,4);
      }
    }
    c.restore();
  }
  function drawDetail(){
    const canvas=el('section'),c=canvas.getContext('2d'),W=detail.clientWidth,H=detail.clientHeight;
    if(!W||!H)return;
    const ratio=Math.min(2,window.devicePixelRatio||1);
    if(canvas.width!==Math.round(W*ratio))canvas.width=Math.round(W*ratio);
    if(canvas.height!==Math.round(H*ratio))canvas.height=Math.round(H*ratio);
    const u=Math.min(H/242,W/338),x=W*.49,y=H*.26;
    c.setTransform(ratio,0,0,ratio,0,0);
    if(detailMode==='chain'){drawChain(c,W,H);return}
    Layers.environment(c,W,H,y/H);
    Layers.membrane(c,W,22*u,()=>y);
    synthase(c,x,y,u*100,true);
    const font=Math.max(11,Math.min(26,W/30,H/17));
    function label(txt,X,Y,color,align='left'){
      c.textAlign=align;c.textBaseline='middle';c.fillStyle=color;
      c.font='600 '+font+'px "Calibri","KaiTi","STKaiti","Kaiti SC","楷体",serif';
      c.shadowColor='#02161f';c.shadowBlur=4;c.fillText(txt,X,Y);c.shadowBlur=0;
    }
    function leader(txt,side,offset,start,dy,color){
      const end=x+side*83*u,Y=y+offset*u;
      c.beginPath();c.moveTo(x+start*u,y+dy*u);c.lineTo(x+side*75*u,Y);c.lineTo(end,Y);
      c.lineWidth=1.3;c.strokeStyle=color;c.stroke();
      label(txt,end+side*6,Y,color,side<0?'right':'left');
    }
    label('膜间隙',W*.03,H*(W<440?.053:.09),'#bddcf7');
    label('内膜',W*.03,y,'#e2dcff');
    label('基质',W*.03,H*.91,'#ebd7ff');
    leader('H⁺ 回流',1,-39,26,-38,beads.l);
    leader('F₀ · c 环',-1,-32,-13,-8,'#ffe3a0');
    leader('外周柄',1,44,50,48,'#ffbf92');
    leader('F₁ 催化头',1,113,44,111,'#ffdf98');
    leader('γ 轴旋转',-1,63,-5,76,'#ffb6a4');
    label('ATP',x-108*u,y+104*u,'#d1c1ff','center');
  }
  // Same state and same phase as the assembly view. No second simulation clock.
  function drawChain(c,W,H){
    const u=Math.min(W/820,H/390),mid=.435*H, t=tick/ticksPerSecond;
    const pos=[.192,.467,.654,.822],q=.382;
    const y=x=>mid+u*(11*Math.sin(12*x+.4)+6*Math.sin(20*x)+20*wave(x,pos));
    const r=Math.max(2.2,4.9*u),font=Math.max(11,Math.min(25,H/18,W/32));
    const label=(text,x,py,color,align='center')=>{
      c.font='600 '+font+'px "Calibri","KaiTi","STKaiti","Kaiti SC","楷体",serif';
      c.textAlign=align;c.textBaseline='middle';c.shadowColor='#030918';c.shadowBlur=5;
      c.fillStyle=color;c.fillText(text,x,py);c.shadowBlur=0;
    };
    Layers.environment(c,W,H,.435);
    Layers.membrane(c,W,20*u,y);
    label('膜间隙',.03*W,.09*H,'#bddcf7','left');
    label('基质',.03*W,.90*H,'#ebd7ff','left');
    const colors=['#95dfff','#dfccff','#ffb3b9','#ffdc96'];
    for(const [i,x] of pos.entries()){
      const k=Layers.slope(y,x,W);
      Layers.complex(c,i,W*x,y(x),u,k,state.synthesized/3);
      label(['Ⅰ','Ⅲ','Ⅳ','ATP 合酶'][i],W*x,Math.max(i===3?31:13,y(x)-u*81-font*.62),colors[i]);
    }
    dot(c,W*q,y(q),Math.max(9,15*u),'#ffcb55',6);
    c.fillStyle='#392500';c.font='bold '+Math.max(11,18*u)+'px sans-serif';c.fillText('Q',W*q,y(q));
    const stream=(v,color,n,point)=>{
      if(Math.abs(v)<.001)return;
      const count=Math.max(1,Math.min(n,Math.ceil(n*Math.abs(v)/5)));
      for(let i=0;i<count;i++){
        const f=(t*.65+i/count)%1;
        const [x,py]=point(v>0?f:1-f);dot(c,x,py,r,color,3);
      }
    };
    // Volumetric 3D proton sea filling the IMS above the inner membrane
    drawProtonSea(c,W,H,t,r*1.02,()=>H*.03,ux=>y(ux)-28*u,Math.max(.25,state.ph/.45));
    // Pumped H+ emerge from complexes I, III, IV and disperse seamlessly into the proton sea
    for(const [idx,x] of [pos[0]+.062,pos[1],pos[2]].entries()){
      for(const {i,start,direction} of pumps.lanes[idx].flights){
        const phase=(tick-start)/pumps.life;
        const f=direction>0?phase:1-phase;
        const fan=((i%2?1:-1)*(.028+.022*(i%3))+.026);
        const targetZ=.28+.54*((i*29+idx*13)%10)/10;
        if(f<.56){
          const k=f/.56;
          const px=W*x, py=y(x)+(66-126*k)*u;
          const alpha=k<.16?k/.16:1;
          protonDot(c,px,py,r*1.04,.84,alpha);
        }else{
          const k=(f-.56)/.44, ease=1-(1-k)*(1-k);
          const px=W*(x+fan*ease);
          const py=y(x)-60*u-(58+28*(i%3))*u*ease;
          const z=.84+(targetZ-.84)*ease;
          const alpha=k>.68?(1-k)/.32:1;
          protonDot(c,px,py,r*1.04,z,alpha);
        }
      }
    }
    for(const [start,end,v] of [[pos[0],q-.019,flow.ci],[q+.019,pos[1],flow.downstream],[pos[1],pos[2],flow.downstream]]){
      stream(v,beads.electron,3,f=>{
        const x=start+f*(end-start);
        return [x*W,y(x)-(start===pos[1]?u*(20+21*Math.sin(f*Math.PI)):0)];
      });
    }
    stream(flow.ci,beads.h,2,f=>[pos[0]*W+u*(64-104*f),y(pos[0])+u*(146-39*f)]);
    if(flow.synth>.001){
      const x=pos[3]*W,py=y(pos[3]),turns=state.synthesized/3;
      for(let i=0;i<5;i++){
        const f=(turns*1.25+i/5)%1;
        const spread=(i%2?1:-1)*(24+18*(i%3))-20;
        const seaZ=.35+.5*((i*31%10)/10);
        if(f<.36){
          const k=f/.36, ease=k*k*(3-2*k);
          const px=x+u*(30+spread*(1-ease)*(1-ease));
          const ppy=py-u*(138*(1-ease)+52*ease);
          protonDot(c,px,ppy,r*1.04,seaZ+(.86-seaZ)*ease,Math.min(1,k*2.4));
        }else{
          const k=(f-.36)/.64;
          const px=x+u*(30+9*Math.sin(k*Math.PI));
          const ppy=py+(110*k-52)*u;
          protonDot(c,px,ppy,r*1.04,.86-.14*k,k>.82?(1-k)/.18:1);
        }
      }
      for(let i=0;i<3;i++){
        const f=(turns+i/3)%1;
        dot(c,x-u*(40+109*f),py+u*(126+19*Math.sin(f*2.8)),r,beads.atp,4);
      }
    }
  }
  function drawBase(){
    if(!w||!h)return;
    occluders.length=0;
    const pores=CellRoutes.pores(config);
    outerSites=pores.x;
    innerSites=etc.concat(mpc,Object.values(config).map(o=>slots[o.slot]).filter(Number.isFinite));
    tracks={};
    for(const [k,i] of Object.entries(pores.index)){
      const x=slots[config[k].slot],p=outerSites[i];
      tracks[k]=CellRoutes.crossing(x,p,yMem(p,false)/h,yMem(x,true)/h,i===0?.125:.262);
    }
    const p=outerSites[2];
    tracks.pyr=CellRoutes.pyrCrossing(p,yMem(p,false)/h,yMem(mpc,true)/h);
    drawMembranes(true);
    base.clearRect(0,0,w,h);
    const size=proteinSize();
    for(const x of outerSites)fixedProtein(w*x,yMem(x,false),size*.86,'#39cacf','vdac');
    caption('VDAC',w*outerSites[0]-.40*size,yMem(outerSites[0],false),'#dcfffa','right',.74);
    const py=yMem(mpc,true);
    base.save();base.translate(w*mpc,py);base.rotate(Layers.slope(t=>resting(t,true),mpc,w));
    base.scale(size*.0065,size*.0088);
    Proteins.draw(base,'l',beads.pyr,false,config.f?occluders:null,2);
    base.restore();
    caption('MPC',w*mpc+Math.max(.026*w,.28*size),py-.43*size-3,'#ffbca4','left',.64);
    for(const [i,x] of etc.slice(0,3).entries()){
      const y=yMem(x,true),u=unit()*(i===0?1:1.08);
      if(Layers.ready())Layers.complex(base,i,x*w,y,u,Layers.slope(t=>resting(t,true),x,w),0,i===0&&config.f?occluders:null);
      else fixedProtein(x*w,y,size,'',['one','etc','iv'][i]);
      caption(['Ⅰ','Ⅲ','Ⅳ'][i],w*x,y-u*76-Math.max(8,.022*h),['#b7eaff','#e1cfff','#ffb7b8'][i]);
    }
    dot(base,w*qX,yMem(qX,true),Math.min(.021*w,size*.28),'#ffcb55',8);
    const layer=el('sites');layer.replaceChildren();
    const btn=(cls,x,y,text,name,act)=>{
      const b=document.createElement('button');b.className=cls;b.style.left=x+'px';b.style.top=y+'px';b.innerHTML=text;b.title=name;
      b.setAttribute('aria-label',name);b.onclick=act;layer.append(b);return b;
    };
    const motor=motorSize(),left=Math.min(atpX*w,w-40);
    const labelGap=Math.max(23,motor*.32)+(w<480?18:0);
    const link=btn('atpLink',left,yMem(atpX,true)+.50*motor-labelGap/2,'<span>ATP 合酶</span>','放大 ATP 合酶剖面',()=>setDetail('motor'));
    link.style.height=(1.76*motor+labelGap)+'px';
    link.style.width=Math.max(60,motor)+'px';
    const occupied=Object.values(config).map(o=>o.slot);
    if(pick==='c'){
      Object.entries(rows).forEach(([s,y],i)=>btn('slot',w*solubleX(s),h*y,'＋ '+['胞质','膜间隙','基质'][i],'放入'+['胞质','膜间隙','基质'][i],()=>install(s)));
    }else if(pick)slots.forEach((x,i)=>{
      if(!occupied.includes(i))btn('slot',w*x,yMem(x,true),'＋','安装到内膜 '+(i+1),()=>install(i));
    });
    for(const [k,o] of Object.entries(config)){
      const [x,y]=where(k,o);
      const compact=w<570;
      const name=compact&&k==='p'?'G3P':proteins[k].short;
      const b=btn('target'+(k===focus?' selected':''),x,y,'<span>'+name+'</span>',proteins[k].name,()=>select(k));
      b.classList.toggle('compact',compact);
      if(k==='h'||k==='n')b.firstElementChild.style.top=(.917*h-y+Math.max(size,34)/2)+'px';
      if(k==='c')b.classList.add('beside');
      if(k==='f'){
        // Follow the catalytic lobe while keeping its legend across the membrane.
        const offset=.36*size;
        b.style.top=(y+(o.flip?offset:-offset))+'px';
        if(o.flip)b.classList.add('above');
        b.firstElementChild.style[o.flip?'top':'bottom']=-offset+'px';
      }
      b.style.width=size+'px';b.style.height=size+'px';b.dataset.k=k;
      b.style.setProperty('--identity',colors[k]);
    }
    drawFlow();
  }
  function carrierCount(){
    const span=qX*w-where('f',config.f)[0]-.24*proteinSize();
    return flow.fg>.001?Math.min(Math.ceil(span/(proteinSize()*1.5)),Math.ceil(flow.fg*.7)):0;
  }
  function fadTransfer(t,r){
    const c=fx, f=config.f, size=proteinSize(), side=f.flip?1:-1;
    const [x,y]=where('f',f), dock=x+.24*size, dy=yMem(dock/w,true);
    const d=halfMembrane(), rad=Math.min(d*.50,size*.15);
    const span=qX*w-dock;
    const count=carrierCount();
    if(count){
      // A local Q accepts the pair. Only reduced Q travels laterally in the bilayer.
      for(let i=0;i<count;i++){
        const u=(t*.46+i/count)%1, px=dock+span*u;
        const py=yMem(px/w,true)+d*.38*Math.min(1,6*u,6*(1-u));
        dot(c,px,py,rad,beads.qh);
      }
      c.save();c.resetTransform();c.globalCompositeOperation='destination-out';
      for(const {transform,args} of occluders){c.setTransform(transform);c.drawImage(...args)}
      c.restore();
    }
    // The membrane carrier passes behind the newly drawn moving protein surfaces.
    drawTools(t);
    const qr=Math.min(size*.205,d*.82);
    dot(c,dock,dy,qr,'#ffcb55',4);
    c.fillStyle='#422908';c.textAlign='center';c.textBaseline='middle';
    c.font='bold '+Math.max(9,qr*1.48)+'px sans-serif';c.fillText('Q',dock,dy);
    if(!count)return;
    // Electron markers remain inside the enzyme up to its membrane contact.
    const u=enzymePhase('f',t);
    const progress=Math.min(1,Math.max(0,(u-.34)*1.8)), start=x-.07*size, end=dock-qr*.65;
    for(const sign of [-1,1]){
      const px=start+progress*(end-start)+sign*.069*size;
      const py=y+side*size*(.56-.42*progress);
      dot(c,px,py,Math.min(.062*size,r),beads.electron,3);
    }
  }
  // All routes use the same unadorned particles as the legend. Only geometry,
  // direction and the timing of release vary between reactions.
  function along(c,point,phase,key,r){
    const [x,y]=point(phase);
    dot(c,w*x,h*y,r,beads[key]);
  }
  // Emit both three-carbon tracers at equal intervals of model throughput.
  // Once released a particle can finish travelling even as the source slows.
  const lactate=[],imported=[],interval=.55;
  function recordTransport(s,previousLact,previousImport,rates){
    pumps.record(s.t,rates,CellModel.dt);
    if(s.t===1){lactate.length=0;imported.length=0}
    function record(queue,total,previous){
      if(Math.floor((total-.07)/interval)>Math.floor((previous-.07)/interval)){
        queue.push(s.t);
        if(queue.length>10)queue.shift();
      }
    }
    record(lactate,s.lact,previousLact);
    record(imported,s.imported,previousImport);
  }
  function traffic(c,a,t,r){
    for(const k of ['h','n']){
      const j=a[k];
      if(!tracks[k]||!active(j))continue;
      const u=transitPhase(k,t);
      along(c,f=>CellRoutes.point(tracks[k],f),j>0?u:1-u,k,r);
    }
    if(tick>0){
      const top=u=>[.175+u*.665,.052-.012*Math.sin(Math.PI*u)];
      for(const launch of lactate){
        const u=(tick-launch)/(1.75*ticksPerSecond);
        if(u<0||u>=1)continue;
        along(c,top,u,'pyr',r);
        along(c,top,Math.max(0,u-.044),'h',r);
      }
    }
    if(config.c?.slot==='cyto'&&a.cg>.001){
      const target=solubleX('cyto');
      along(c,u=>[.177+(target-.177)*u,.117+(rows.cyto-.117)*u+.055*Math.sin(u*Math.PI)],
        (t*.72+.53)%1,'h',r);
    }
    if(config.c?.slot==='space'&&a.cg>.001){
      const pore=outerSites[1]||.32,yo=yMem(pore,false)/h,target=solubleX('space');
      const route=[[0,.177,.117],[.36,pore,yo-.065],[.52,pore,yo],[.68,pore,yo+.065],[1,target,rows.space]];
      along(c,u=>CellRoutes.point(route,u),(t*.72+.53)%1,'h',r);
    }
    if(tick>0)for(const launch of imported){
      const u=(tick-launch)/(3.1*ticksPerSecond);
      if(u>=0&&u<1)along(c,f=>CellRoutes.point(tracks.pyr,f),u,'pyr',r);
    }
  }
  function drawFlow(){
    if(!state||!w||!h)return;
    shadePathways();
    if(!detail.hidden){drawDetail();return}
    drawMembranes();
    const c=fx,a=flow,t=tick/ticksPerSecond,r=Math.min(7,Math.max(2.4,h/110));
    c.clearRect(0,0,w,h);
    if(config.f)fadTransfer(t,r);else drawTools(t);
    function route(x1,y1,x2,y2,v,color,num=4,rad=r){
      if(Math.abs(v)<.001)return;
      let count=Math.min(num,Math.ceil(Math.abs(v)*num/5));
      for(let i=0;i<count;i++){
        let f=(t*.72+i/count)%1;if(v<0)f=1-f;
        dot(c,w*(x1+(x2-x1)*f),h*(y1+(y2-y1)*f),rad,color);
      }
    }
    const size=proteinSize(), dMem=halfMembrane();
    // 3D volumetric H+ proton sea filling the entire intermembrane space (outer membrane to inner membrane)
    drawProtonSea(c,w,h,t,r*1.02,ux=>yMem(ux,false)+dMem*1.08,ux=>yMem(ux,true)-dMem*1.08,Math.max(.25,state.ph/.45));
    const e=beads.electron;
    // ETC pumped H+ rise from matrix across inner membrane and fan out seamlessly into the 3D proton sea
    for(const [idx,[pos,offset]] of [[etc[0],.30],[etc[1],-.14],[etc[2],-.1]].entries()){
      const x=pos+offset*size/w;
      const yExit=yMem(x,true)-dMem*1.12, yTop=yMem(x,false)+dMem*1.2;
      const imsSpan=Math.max(14,yExit-yTop);
      for(const {i,start,direction} of pumps.lanes[idx].flights){
        const u=(tick-start)/pumps.life;
        const f=direction>0?u:1-u;
        const fan=((i%2?1:-1)*(.022+.018*(i%3))+.024);
        const targetZ=.24+.6*((i*37+idx*17)%10)/10;
        const targetY=yExit-imsSpan*(.28+.58*((i*19+idx*7)%10)/10);
        if(f<.56){
          // Phase 1: crossing inner membrane from matrix to IMS exit
          const k=f/.56;
          const px=w*x, py=h*.84+(yExit-h*.84)*k;
          const alpha=k<.15?k/.15:1;
          protonDot(c,px,py,r*1.02,.85,alpha);
        }else{
          // Phase 2: curving and dispersing into the volumetric proton sea (matching its 3D depth & lighting)
          const k=(f-.56)/.44, ease=1-(1-k)*(1-k);
          const px=w*(x+fan*ease);
          const py=yExit+(targetY-yExit)*ease;
          const z=.85+(targetZ-.85)*ease;
          const alpha=k>.66?(1-k)/.34:1;
          protonDot(c,px,py,r*1.02,z,alpha);
        }
      }
    }
    synthase(c,w*atpX,yMem(atpX,true),motorSize(),false);
    route(.861,.887,etc[0]-.48*size/w,(yMem(etc[0],true)+90*unit())/h,a.matrixNadh,beads.h,2);
    const lane=x=>(yMem(x,true)-.33*halfMembrane())/h;
    route(etc[0],lane(etc[0]),qX-.018,lane(qX),a.ci,e,3);
    route(qX+.018,lane(qX),etc[1],lane(etc[1]),a.downstream,e,2);
    route(etc[1],.583,etc[2],.567,a.downstream,e,3);
    if(config.c&&active(a.cg)){
      const u=enzymePhase('c',t),[x,y]=where('c',config.c);
      const f=a.cg>0?Math.max(0,(u-.47)/.53):Math.max(0,1-u/.47);
      // The product leaves below the GPD1 label, towards the central pore.
      if(config.c.slot==='cyto'){
        const arc=Math.sin(Math.PI*f)*Math.min(.088*h,1.06*size);
        dot(c,x+.17*w*f,y+.02*h*f+arc,r,beads.p,3);
      }else dot(c,x+.09*w*f,y-.08*size,r,beads.p,3);
    }
    if(config.f){
      const x=slots[config.f.slot],side=config.f.flip?1:-1;
      const end=(yMem(x,true)+side*proteinSize()*.69)/h;
      if(!config.f.flip)route(.55,.16,.55,.415,a.fg,beads.p,2);
      route(config.f.flip?x:.55,config.f.flip?.90:.415,x,end,a.fg,beads.p,3);
    }
    for(const [k,tr] of Object.entries(a.tr)){
      if(k==='h'||k==='n'||!active(tr.j))continue;
      const x=slots[config[k].slot],y=yMem(x,true);
      const slope=Layers.slope(v=>resting(v,true),x,w);
      const channel=k==='l',n=channel?Math.min(5,Math.ceil(Math.abs(tr.j)/5)):1;
      for(let i=0;i<n;i++){
        const u=(transitPhase(k,t)+i/n)%1;
        if(!channel&&u>.86)continue;
        const f=channel?u:u<.36?.48*u/.36:u<.53?.48+(u-.36)*.24:.52+.48*(u-.53)/.33;
        const dist=(f-.5)*h*.425*Math.sign(tr.j);
        const dx=-Math.sin(slope)*Math.max(-size*.46,Math.min(size*.46,dist));
        dot(c,x*w+dx,y+dist,r,beads[k],3);
      }
    }
    traffic(c,a,t,r);
    c.font='bold '+Math.max(11,proteinSize()*.4)+'px sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillStyle='#422908';c.fillText('Q',w*qX,yMem(qX,true));
  }
  function resize(){
    const box=el('world');w=box.clientWidth;h=box.clientHeight;
    if(w<1||h<1)return;
    const field=el('field'),viewWidth=field.clientWidth;
    field.style.setProperty('--path-font',Math.max(12,Math.min(viewWidth*.03,h*.055,29))+'px');
    field.classList.toggle('panning',w>viewWidth);
    rows.cyto=w>viewWidth?.163:.14;
    const scale=Math.min(2,window.devicePixelRatio||1);
    [tissue,base,fx]=['bilayers','membrane','dots'].map(id=>{
      let cv=el(id);cv.width=Math.round(w*scale);cv.height=Math.round(h*scale);
      const ctx=cv.getContext('2d');ctx.scale(scale,scale);return ctx;
    });
    drawBase();
  }
  function update(s,a){state=s;flow=a;tick=s.t;drawFlow()}
  function layout(c,f,p,s,a,stage2){
    if(!s.t)pumps.clear();
    if(!detail.hidden && (el('lab').classList.contains('editing')||el('lab').hidden))setDetail('');
    legend.querySelector('[data-bead=p]').hidden=!stage2;
    legend.querySelector('[data-bead=qh]').hidden=!c.f;
    // Apply new geometry and fluxes together, including when a transporter is removed.
    config=c;focus=f;pick=p;state=s;flow=a;tick=s.t;drawBase();
  }
  Layers.image.addEventListener('load',drawBase);
  Layers.motorImage.addEventListener('load',()=>{if(detailMode==='motor')drawDetail()});
  Proteins.toolkit.addEventListener('load',drawBase);
  const geometry=new ResizeObserver(resize);
  geometry.observe(el('world'));geometry.observe(el('field'));
  new ResizeObserver(()=>{if(!detail.hidden)drawDetail()}).observe(detail);
  return {layout,update,resize,colors,recordTransport};
})();
