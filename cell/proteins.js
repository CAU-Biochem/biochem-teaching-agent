// Schematic molecular surfaces in local units. Each entry describes a domain
// [x, y, half-width, half-height, pigment, depth]. Bake lighting once per part.
const Proteins=(()=>{
  const tau=2*Math.PI, cache=new Map();
  const mint='#83e0c8',teal='#38b4b3',ice='#abdafa',red='#f18354',amber='#ffc56b',rust='#dc693f';
  const shapes={
    one:[
      [-12,1,35,24,teal], [25,0,23,23,teal],
      ...Array.from({length:7},(_,i)=>[-38+13*i,Math.sin(i*4)*3,8,26,teal,18]),
      [-14,34,22,22,mint,10],[-33,50,21,24,mint,2],[-30,78,20,22,mint],
      [-43,69,12,17,mint,12],[-11,65,17,19,mint,8],[-23,46,12,15,'#5ac8b4',21]
    ],
    etc:[ [0,0,25,38,rust], ...[-1,1].flatMap(i=>[
      [i*16,-21,16,20,red],[i*24,1,12,25,rust,6],[i*16,21,17,26,red],
      [i*12,43,14,15,red],[i*10,6,10,30,red,12],[i*26,29,12,11,'#ff9b6e',13]
    ])],
    iv:[[0,-2,32,35,'#659bbe'],[-24,4,12,37,ice],[-11,-8,12,32,ice,12],
      [4,1,11,42,'#7bc0dd',14],[18,0,14,36,ice,10],[28,21,10,19,ice],
      [-17,32,14,14,ice,14],[13,25,16,14,ice,15]],
    f:[[4,-21,18,26,amber],[15,-9,11,13,amber,6],[-17,-56,25,25,amber],
      [14,-51,26,23,'#ffdb72'],[-10,-35,20,17,'#efa947',13],[6,-54,15,17,amber,16]],
    c:[[-18,0,24,27],[17,3,25,24],[6,-16,20,16,null,13],[-7,14,19,18,null,10]],
    vdac:[[0,0,39,31,teal], ...Array.from({length:6},(_,i)=>[(i-2.5)*13,3,9,30,'#5bd6d2',17])],
    coupling:[[0,-40,12,14],[-13,-57,20,15],[13,-57,19,15],[2,-47,14,12,null,10]],
    carrier:[ ...[-1,1].flatMap(i=>[
      [i*25,-13,14,24],[i*18,6,12,27],[i*24,24,16,15],
      [i*15,-26,10,17,null,12],[i*29,5,10,19,null,9],[i*15,24,10,20,null,12]
    ])],
  };
  function bake(name,paint){
    const domains=shapes[name], scale=2;
    const bound=(idx,sign)=>Math.ceil(Math.max(...domains.map(d=>sign*d[idx]+d[idx+2]))+7);
    const left=bound(0,-1),top=bound(1,-1);
    const canvas=document.createElement('canvas');
    const w=canvas.width=(left+bound(0,1))*scale, h=canvas.height=(top+bound(1,1))*scale;
    const ctx=canvas.getContext('2d'), image=ctx.createImageData(w,h);
    const z=new Float32Array(w*h).fill(-100), pigment=new Uint32Array(w*h);
    let seed=587;
    const random=()=>((seed=seed*16807%2147483647)/2147483647);
    function ellipsoid(x,y,depth,rx,ry,rz,color){
      const x0=Math.max(0,Math.ceil(x-rx)),x1=Math.min(w-1,x+rx);
      for(let j=Math.max(0,Math.ceil(y-ry));j<=Math.min(h-1,y+ry);j++){
        const row=1-((j-y)/ry)**2;
        for(let i=x0;i<=x1;i++){
          const k=j*w+i,v=row-((i-x)/rx)**2;
          if(v<=0)continue;
          const front=depth+rz*Math.sqrt(v);
          if(front>z[k]){z[k]=front;pigment[k]=color}
        }
      }
    }
    for(const [cx,cy,a,b,tone,depth=0] of domains){
      const color=parseInt((tone||paint).slice(1),16);
      const x=(cx+left)*scale,y=(cy+top)*scale,d=depth*scale,A=a*scale,B=b*scale,C=Math.min(A,B);
      ellipsoid(x,y,d,A,B,C,color);
      // Vary the surface at two scales, keeping the same relief on every redraw.
      for(const radius of [3.2,1.5]){
        for(let n=0;n<a*b*1.45/(radius*radius);n++){
          const phi=random()*tau,u=random(),v=Math.sqrt(1-u*u),r=radius*scale*(.5+random()*.75);
          ellipsoid(x+A*v*Math.cos(phi),y+B*v*Math.sin(phi),d+C*u-r*.42,r,r,r,color);
        }
      }
    }
    // Diffuse key light, soft crevice shadow and a cool rim from the depth field.
    for(let k=w+1;k<z.length-w-1;k++){
      if(z[k]===-100)continue;
      const dx=(z[k+1]-z[k-1])*.5,dy=(z[k+w]-z[k-w])*.5;
      const nz=1/Math.hypot(dx,dy,1);
      const light=Math.max(0,(.42*dx+.58*dy+.7)*nz);
      const shadow=Math.max(0,z[k-5]-z[k],z[k-5*w]-z[k],z[k-4*w-4]-z[k]);
      const shade=(.49+.61*light)*Math.max(.58,1-shadow*.043);
      const shine=48*light**7+15*(1-nz);
      const rgb=pigment[k],i=k*4;
      image.data[i]=(rgb>>16)*shade+shine;
      image.data[i+1]=((rgb>>8)&255)*shade+shine;
      image.data[i+2]=(rgb&255)*shade+shine+8;
      image.data[i+3]=255;
    }
    ctx.putImageData(image,0,0);
    return [canvas,-left,-top,w/scale,h/scale];
  }
  function part(c,name,paint='',masks){
    const key=name+paint;
    if(!cache.has(key))cache.set(key,bake(name,paint));
    const args=cache.get(key);
    c.drawImage(...args);
    if(masks)masks.push({transform:c.getTransform(),args});
  }
  // The six toolbox models share two silhouettes. Coordinates match art-study/toolkit.mjs.
  const toolkit=document.getElementById('toolkitAtlas');
  const rows={h:0,n:1,l:2,p:3,c:4,f:5,vdac:6};
  const icon=k=>k==='l'?2:0;
  function draw(c,kind,color,coupled,masks,frame=0,thumbnail=false){
    if(Object.hasOwn(rows,kind)&&toolkit.naturalWidth===1792){
      const sprite=(row,col,y)=>{
        const args=[toolkit,224*col,224*row,224,224,-56,y-56,112,112];
        c.drawImage(...args);
        if(masks)masks.push({transform:c.getTransform(),args});
      };
      c.save();c.imageSmoothingQuality='high';
      if(coupled)sprite(6,0,-54);
      sprite(rows[kind],kind==='vdac'?1:frame,kind==='f'&&!thumbnail?-40:0);
      c.restore();return;
    }
    if(thumbnail&&kind==='f')c.translate(0,40);
    part(c,shapes[kind]?kind:'carrier',color,masks);
    if(coupled)part(c,'coupling',color,masks);
    if(kind==='vdac'){
      c.beginPath();c.ellipse(0,-26,32,10,0,0,tau);c.fillStyle='#00262d';c.fill();
      c.lineWidth=4;c.strokeStyle='#a5fff0';c.stroke();
    }
  }
  return {draw,icon,toolkit};
})();
