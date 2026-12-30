// Coordinates match art-study/atlas.mjs.
const Layers=(()=>{
  const image=document.getElementById('molecularAtlas');
  const motorImage=document.getElementById('motorAtlas');
  const ready=()=>image.complete && image.naturalWidth===2048;
  const rects=[
    [968,0,576,480,276,154,2],
    [1552,0,336,376,168,148,2],
    [1784,552,264,296,120,152,2]
  ];
  function complex(c,id,x,y,unit,angle,turns=0,masks=null){
    if(!ready())return;
    const f=Math.floor(24*(turns%1));
    const [sx,sy,w,h,ox,oy,k]=id===3?
      [256*(f%8),864+352*Math.floor(f/8),240,352,104,76,1.4]:rects[id];
    c.save();c.imageSmoothingQuality='high';c.translate(x,y);c.rotate(angle);c.scale(unit/k,unit/k);
    const args=[image,sx,sy,w,h,-ox,-oy,w,h];
    c.drawImage(...args);
    if(masks)masks.push({transform:c.getTransform(),args});
    c.restore();
  }
  // Zoomed 6ZPO model. One foreground subunit is hidden to expose gamma.
  // Composite the rotating strip off-screen so transparent pixels clear correctly.
  let motorFrame=-1,motorCanvas;
  function motor(c,turns){
    if(motorImage.naturalWidth!==2040){
      complex(c,3,0,0,100/113,0,turns);return;
    }
    const frame=Math.floor(24*(turns%1));
    if(!motorCanvas){
      motorCanvas=document.createElement('canvas');
      motorCanvas.width=440;motorCanvas.height=660;
      motorCanvas.getContext('2d').drawImage(motorImage,0,0,440,660,0,0,440,660);
    }
    if(frame!==motorFrame){
      const buf=motorCanvas.getContext('2d');
      buf.clearRect(80,10,200,532);
      buf.drawImage(motorImage,440+200*(frame%8),532*Math.floor(frame/8),200,532,80,10,200,532);
      motorFrame=frame;
    }
    c.imageSmoothingQuality='high';
    c.drawImage(motorCanvas,-180/3.1,-130/3.1,440/3.1,660/3.1);
  }
  // Tint only the scenery. Keep the original highlights and every metabolite
  // colour. The transitions sit behind the gently moving bilayers.
  const backgrounds=new Map();
  function environment(c,W,H,mid,outer=0){
    if(!ready()){c.fillStyle='#08172b';c.fillRect(0,0,W,H);return}
    const key=mid+'-'+outer;
    if(!backgrounds.has(key)){
      const canvas=document.createElement('canvas');
      canvas.width=960;canvas.height=540;
      const bg=canvas.getContext('2d'),divider=540*mid;
      bg.fillStyle='#08172b';bg.fillRect(0,0,960,540);
      bg.drawImage(image,0,0,960,270,0,0,960,divider+1);
      bg.drawImage(image,0,270,960,270,0,divider,960,540-divider);
      const wash=bg.createLinearGradient(0,0,0,540);
      if(outer){
        wash.addColorStop(0,'#0a706c61');
        wash.addColorStop(outer-.034,'#167c7566');
        wash.addColorStop(outer+.034,'#15457842');
      }
      wash.addColorStop(mid-.04,'#15457842');
      wash.addColorStop(mid+.04,'#654a874e');
      wash.addColorStop(1,'#513c7445');
      bg.fillStyle=wash;bg.fillRect(0,0,960,540);
      backgrounds.set(key,canvas);
    }
    c.drawImage(backgrounds.get(key),0,0,W,H);
  }
  let outerStrip;
  function outerTexture(){
    if(outerStrip)return outerStrip;
    outerStrip=document.createElement('canvas');
    outerStrip.width=1776;outerStrip.height=240;
    const ctx=outerStrip.getContext('2d');
    const filter='filter' in ctx;
    if(filter)ctx.filter='hue-rotate(-56deg) saturate(115%)';
    ctx.drawImage(image,0,552,1776,240,0,0,1776,240);
    ctx.filter='none';
    ctx.globalCompositeOperation='source-atop';
    ctx.fillStyle=filter?'#59edcf30':'#65e1ce80';
    ctx.fillRect(0,0,1776,240);
    return outerStrip;
  }
  function slope(y,x,W){
    return Math.atan((y(x+.006)-y(x-.006))/(.012*W));
  }
  function membrane(c,W,d,y,outer=false){
    if(!ready())return;
    // Piecewise tangents carry the head groups, tails and back sheet together.
    const repeats=Math.max(1,Math.round(W/(d*43)));
    const period=Math.ceil(W/repeats),segments=Math.min(80,Math.ceil(period/9));
    const top=182*d/40,height=240*d/40;
    c.save();
    const texture=outer?outerTexture():image;
    if(outer)c.globalAlpha=.88;
    for(let start=0;start<W;start+=period){
      for(let i=0;i<segments;i++){
        const a=start+Math.round(i*period/segments);
        if(a>=W)break;
        const b=start+Math.round((i+1)*period/segments);
        const y0=y(a/W),y1=y(b/W),m=(y1-y0)/(b-a);
        const reverse=(start/period)%2===1;
        const sx=(reverse?period-b+start:a-start)*1776/period;
        c.save();c.translate(a,y0);c.transform(1,m,0,1,0,0);
        if(reverse){c.translate(b-a,0);c.scale(-1,1)}
        c.drawImage(texture,sx,outer?0:552,(b-a)*1776/period,240,0,-top,b-a+.22,height);
        c.restore();
      }
    }
    c.restore();
  }
  return {image,motorImage,ready,complex,motor,environment,membrane,slope};
})();
