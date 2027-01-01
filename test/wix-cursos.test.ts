import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fichaPublica, leerCursosPublicos } from '../src/lib/wix-cursos-publicos.ts'

const site='https://www.eventosgrupofenix.com'
const ficha=site+'/certificaciones/tanatolog%C3%ADa'
const mapa=site+'/dynamic-certificaciones_p_abc_0_5000-sitemap.xml'
const xml=(urls:string[])=>urls.map(url=>'<loc>'+url+'</loc>').join('')
const html='<meta property="og:title" content="Tanatología | Grupo Fénix">'+
  '<meta property="og:image" content="https://static.wixstatic.com/media/test.jpg">'+
  '<h6>Tanatología</h6><p>Estudia <span>en línea</span>.</p><h6>24 HORAS</h6>'+
  '<h6>TALLER 1: Duelo</h6><h6>LO QUE DICEN NUESTROS ALUMNOS</h6><p>Testimonio</p>'

test('extrae la ficha sin testimonios ni asignar un precio',()=>{
  assert.deepEqual(fichaPublica(ficha,html),{url:ficha,title:'Tanatología',
    description:'Estudia en línea.\n\n24 HORAS\n\nTemario\n• TALLER 1: Duelo',
    cover_image:'https://static.wixstatic.com/media/test.jpg'})
  assert.throws(()=>fichaPublica(ficha,'<p>Sin datos</p>'))
})

test('deduplica URLs, ignora otros dominios y aísla una página rota',async()=>{
  const leidas:string[]=[]
  const resultado=await leerCursosPublicos(async (path,options)=>{
    const url=String(path)
    leidas.push(url)
    assert.equal(options?.credentials,'omit')
    assert.equal(options?.redirect,'error')
    assert.equal(options?.headers,undefined)
    if(url===site+'/sitemap.xml')return new Response(xml([mapa,mapa,'https://otro.test/dynamic-capacitaciones-sitemap.xml']))
    if(url===mapa)return new Response(xml([ficha,decodeURI(ficha)+'/?v=1',site+'/certificaciones/rota',
      'https://otro.test/certificaciones/otra',site+'/cuentas/otra']))
    return url===ficha?new Response(html):new Response('',{status:404})
  })
  assert.equal(leidas.length,4)
  assert.equal(resultado.items.length,1)
  assert.deepEqual(resultado.fallos,[site+'/certificaciones/rota'])
})

test('un índice vacío se reporta como fallo',async()=>{
  await assert.rejects(leerCursosPublicos(async()=>new Response('<sitemapindex/>')),/Índice/)
})
