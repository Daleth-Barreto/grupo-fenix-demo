// Detector local de símbolos de butacas sobre un plano. Sin red ni dependencias.
const median = v => v.sort((a,b)=>a-b)[Math.floor(v.length/2)]
const clamp = (n,a,b) => Math.max(a,Math.min(b,n))

/** @param {{width:number,height:number,data:ArrayLike<number>}} image */
export function detectSeats({width:w,height:h,data}, {contrast=45,minSize=5,maxSize=100}={}) {
  const n=w*h
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||n>4000000||data.length!==4*n) throw new RangeError('Imagen RGBA inválida o mayor que 4 MP')
  // Estimate local background around each pixel using a summed-area table.
  const mask=new Uint8Array(n), integral=new Float64Array((w+1)*(h+1)), queue=new Int32Array(n)
  const lum=i=>{
    const j=4*i
    return 255+(0.299*data[j]+0.587*data[j+1]+0.114*data[j+2]-255)*data[j+3]/255
  }
  const stride=w+1, radius=clamp(Math.round(Math.min(w,h)/16),14,84)
  for(let y=0;y<h;y++){
    let sum=0
    for(let x=0;x<w;x++){
      sum+=lum(y*w+x)
      integral[(y+1)*stride+x+1]=sum+integral[y*stride+x+1]
    }
  }
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const l=Math.max(0,x-radius), r=Math.min(w,x+radius+1)
    const t=Math.max(0,y-radius), b=Math.min(h,y+radius+1)
    const mean=(integral[b*stride+r]-integral[t*stride+r]-integral[b*stride+l]+integral[t*stride+l])/((r-l)*(b-t))
    const diff=lum(y*w+x)-mean
    mask[y*w+x]=diff>contrast?1:diff< -contrast?2:0
  }
  const bg=median(Array.from({length:Math.min(n,2048)},(_,i)=>lum(Math.floor(i*n/Math.min(n,2048)))))
  const candidates=[]
  for(let i=0;i<n;i++){
    const tone=mask[i]
    if(!tone)continue
    let l=w,r=0,t=h,b=0,count=1
    mask[i]=0;queue[0]=i
    const push=j=>{if(mask[j]===tone){mask[j]=0;queue[count++]=j}}
    for(let k=0;k<count;k++){
      const j=queue[k],x=j%w,y=Math.floor(j/w)
      l=Math.min(x,l);r=Math.max(x,r);t=Math.min(y,t);b=Math.max(y,b)
      if(x)push(j-1)
      if(x+1<w)push(j+1)
      if(y)push(j-w)
      if(y+1<h)push(j+w)
    }
    const a=r-l+1,d=b-t+1, size=(a+d)/2
    if(size<minSize||size>maxSize||a/d<0.65||a/d>1.55||count/(a*d)<0.29)continue
    if(Math.abs(lum(i)-bg)<contrast*.85)continue
    candidates.push({x:(l+r)/2,y:(t+b)/2,size,tone})
    if(candidates.length>40000)throw Error('Demasiados detalles. Aumenta el contraste mínimo o recorta la foto.')
  }
  if(!candidates.length)return []
  // Keep the dominant scale. Concentric rings count as a single seat.
  const bins=new Map()
  for(const p of candidates){
    const key=p.tone*100+Math.round(Math.log2(p.size)*3)
    bins.set(key,(bins.get(key)||0)+1)
  }
  const winner=[...bins].sort((a,b)=>b[1]-a[1])[0][0]
  const mode=2**((winner%100)/3), polarity=Math.floor(winner/100)
  const out=[],cells=new Map()
  for(const p of candidates.filter(p=>p.tone===polarity&&p.size>=mode*.68&&p.size<=mode*1.5).sort((a,b)=>b.size-a.size)){
    const x=Math.floor(p.x/mode),y=Math.floor(p.y/mode)
    let duplicate=false
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
      const nearby=cells.get((x+dx)+','+(y+dy))||[]
      if(nearby.some(q=>Math.hypot(q.x-p.x,q.y-p.y)<mode*.72))duplicate=true
    }
    if(duplicate)continue
    const key=x+','+y
    if(!cells.has(key))cells.set(key,[])
    cells.get(key).push(p)
    out.push({x:p.x,y:p.y,size:p.size})
  }
  return out.sort((a,b)=>a.y-b.y||a.x-b.x)
}

export function groupRows(points,tolerance) {
  if(!points.length)return []
  const dy=tolerance??median(points.map(p=>p.size))*.7
  const rows=[]
  for(const p of [...points].sort((a,b)=>a.y-b.y)){
    let row=rows.at(-1)
    if(!row||p.y-row.y>dy){row={y:p.y,points:[]};rows.push(row)}
    row.points.push(p)
    row.y+=(p.y-row.y)/row.points.length
  }
  return rows.map(r=>r.points.sort((a,b)=>a.x-b.x))
}

/** Ajuste manual sobre el plano, en las coordenadas originales de la imagen. */
export function toggleSeat(points,x,y,diameter=12){
  const size=points.length?median(points.map(p=>p.size)):diameter
  let best=-1,distance=size*.72
  points.forEach((p,i)=>{const d=Math.hypot(x-p.x,y-p.y);if(d<distance){distance=d;best=i}})
  return best<0?[...points,{x,y,size}]:points.filter((_,i)=>i!==best)
}
