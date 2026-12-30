// QR version 6, level L, byte mode, mask 0. Inputs are URL.href (ASCII).
function qrMatrix(url) {
  const data=Array.from(new TextEncoder().encode(url));
  if(data.length>134) throw Error('地址过长，请使用较短的 HTTPS 站点路径（最多 134 字节，含角色标记）。');
  const bytes=[0x40 | data.length>>4];
  let b=data.length&15;
  for(const v of [...data,0]){ bytes.push((b<<4)|(v>>4)); b=v&15 }
  for(let i=0;bytes.length<136;i++)bytes.push(i%2?17:236);
  function mul(x,y){
    let z=0;
    while(y){ if(y&1)z^=x;y>>=1;x=(x<<1)^((x&128)?285:0) }
    return z;
  }
  // Two data blocks, each protected by 18 Reed–Solomon parity symbols.
  let gen=[1],alpha=1;
  for(let i=0;i<18;i++){
    const old=gen;gen=[...old,0];old.forEach((x,j)=>gen[j+1]^=mul(x,alpha));alpha=mul(alpha,2);
  }
  const blocks=[bytes.slice(0,68),bytes.slice(68)].map(block=>{
    const parity=Array(18).fill(0);
    for(const v of block){
      const factor=v^parity.shift();parity.push(0);
      for(let j=0;j<18;j++)parity[j]^=mul(factor,gen[j+1]);
    }
    return [...block,...parity];
  });
  const stream=blocks[0].flatMap((x,i)=>[x,blocks[1][i]]);
  const n=41, rows=Array.from({length:n},()=>Array(n).fill(null));
  for(const [x,y] of [[3,3],[37,3],[3,37],[34,34]]){
    const r=x===34?2:4;
    for(let i=-r;i<=r;i++)for(let j=-r;j<=r;j++){
      const d=Math.max(Math.abs(i),Math.abs(j));
      if(rows[y+i]&&x+j>=0&&x+j<n)rows[y+i][x+j]=r===2?d!==1:d!==2&&d!==4;
    }
  }
  for(let i=8;i<n-8;i++)rows[6][i]=rows[i][6]=!(i%2);
  for(let i=0;i<15;i++){
    const on=!!(0x77c4&(1<<i));
    rows[i<6?i:i<8?i+1:n-15+i][8]=on;
    rows[8][i<8?n-1-i:i===8?7:14-i]=on;
  }
  rows[n-8][8]=true;
  let pos=0,up=true;
  for(let x=n-1;x>0;x-=2){
    if(x===6)x--;
    for(let j=0;j<n;j++){
      let y=up?n-j-1:j;
      for(let col=x;col>=x-1;col--)if(rows[y][col]===null){
        const flag=(stream[pos>>3]>>(7-(pos&7)))&1;
        rows[y][col]=!!(flag^((y+col+1)%2));pos++;
      }
    }
    up=!up;
  }
  return rows;
}
function qrSvg(url){
  const d=qrMatrix(url).map((r,y)=>r.map((v,x)=>v?'M'+x+' '+y+'h1v1h-1Z':'').join('')).join('');
  return '<svg viewBox="-4 -4 49 49" shape-rendering="crispEdges"><rect x="-4" y="-4" width="49" height="49" fill="#fff"/><path d="'+d+'" fill="#000"/></svg>';
}
if(typeof module!=='undefined') module.exports=qrMatrix;
