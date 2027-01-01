import { parse, type DefaultTreeAdapterMap } from 'parse5'

const sitio = 'https://www.eventosgrupofenix.com'
type Nodo = DefaultTreeAdapterMap['node']
export type FichaCurso = { url:string; title:string; description:string; cover_image:string | null }

function* recorrer(n:Nodo): Generator<Nodo> {
  if ('tagName' in n && ['script','style','noscript','footer','nav','form'].includes(n.tagName)) return
  yield n
  if ('childNodes' in n) for (const hijo of n.childNodes) yield* recorrer(hijo)
}

const limpiar = (s:string) => s.replace(/\s+/g,' ').trim()
function texto(n:Nodo) {
  return limpiar(Array.from(recorrer(n), x=>'value' in x ? x.value : x.nodeName==='br' ? ' ' : '').join(''))
}

export function fichaPublica(url:string, html:string): FichaCurso {
  const partes:{titulo:boolean; valor:string}[]=[]
  let portada:string|null=null
  let nombre=''
  for(const n of recorrer(parse(html))){
    if(!('tagName' in n))continue
    if(n.tagName==='meta'){
      const atributo=(k:string)=>n.attrs.find(a=>a.name===k)?.value??''
      const valor=atributo('content')
      if(atributo('property')==='og:title')nombre=limpiar(valor.split('|')[0])
      if(atributo('property')==='og:image' && /^https:\/\/static\.wixstatic\.com\/media\//.test(valor))portada=valor
    }
    if(/^(h[1-6]|p)$/.test(n.tagName)){
      const valor=texto(n)
      if(valor)partes.push({titulo:n.tagName!=='p',valor})
    }
  }
  const inicio=partes.findIndex(p=>p.titulo && p.valor.toLowerCase()===nombre.toLowerCase())
  const resumen=partes[inicio+1]
  if(inicio<0 || !resumen || resumen.titulo || nombre.length>250)throw Error('Ficha de curso incompleta')
  const titulos=partes.slice(inicio+2).filter(p=>p.titulo).map(p=>p.valor)
  const corte=titulos.findIndex(t=>/^(beneficios para tu empresa|galer[ií]a|ponte en contacto|lo que dicen)/i.test(t))
  const secciones=titulos.slice(0,corte<0?undefined:corte)
  const certificacion=url.includes('/certificaciones/')
  const detalles=secciones.filter(t=>/^(100% en l[ií]nea|\d+ horas?)$/i.test(t))
  const temas=certificacion ? secciones.filter(t=>/^taller\s+\d+/i.test(t)) : corte>=0 ? secciones.slice(1) : []
  const description=[resumen.valor,detalles.join(' · '),temas.length?'Temario\n'+temas.map(t=>'• '+t).join('\n'):''].filter(Boolean).join('\n\n')
  return {url,title:nombre,description:description.slice(0,5000),cover_image:portada}
}

// Aceptar únicamente las rutas públicas esperadas. Nunca reenviar cookies ni credenciales.
function enlaces(xml:string, indice:boolean){
  const urls=new Set<string>()
  for(const [,valor] of xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)){
    try{
      const u=new URL(valor)
      if(u.origin!==sitio || u.username || u.password)continue
      const ruta=decodeURIComponent(u.pathname).normalize('NFC').replace(/\/$/,'')
      if(indice ? /^\/dynamic-(capacitaciones|certificaciones)[\w-]*-sitemap\.xml$/i.test(ruta)
        : /^\/(capacitaciones|certificaciones)\/[\p{L}\p{N}_-]+$/u.test(ruta)){
        urls.add(new URL(ruta,sitio).href)
      }
    }catch{continue}
  }
  return [...urls]
}

export async function leerCursosPublicos(request:typeof fetch=fetch){
  const limite=AbortSignal.timeout(40000)
  async function obtener(url:string){
    const r=await request(url,{redirect:'error',credentials:'omit',cache:'no-store',
      signal:AbortSignal.any([limite,AbortSignal.timeout(12000)])})
    if(!r.ok || !r.body)throw Error('No se pudo leer el catálogo público')
    const reader=r.body.getReader()
    const decoder=new TextDecoder()
    let bytes=0, contenido=''
    for(;;){
      const {done,value}=await reader.read()
      if(done)break
      bytes+=value.length
      if(bytes>6000000){await reader.cancel();throw Error('Ficha demasiado grande')}
      contenido+=decoder.decode(value,{stream:true})
    }
    return contenido+decoder.decode()
  }
  const mapas=enlaces(await obtener(sitio+'/sitemap.xml'),true)
  if(!mapas.length || mapas.length>20)throw Error('Índice de cursos no reconocido')
  const fallos:string[]=[]
  const paginas=new Set<string>()
  for(const mapa of mapas){
    try {
      const links=enlaces(await obtener(mapa),false)
      if(!links.length)fallos.push(mapa)
      links.forEach(u=>paginas.add(u))
    }catch{fallos.push(mapa)}
  }
  if(!paginas.size || paginas.size>200)throw Error('Revisar número de fichas públicas')
  const items:FichaCurso[]=[]
  const urls=[...paginas].sort()
  for(let i=0;i<urls.length;i+=3){
    await Promise.all(urls.slice(i,i+3).map(async url=>{
      try { items.push(fichaPublica(url,await obtener(url))) }
      catch { fallos.push(url) }
    }))
  }
  if(!items.length)throw Error('Ninguna ficha válida de cursos')
  return {items:items.sort((a,b)=>a.url.localeCompare(b.url)),fallos}
}
