// Copiar a pruebas/ junto a interfaz.mjs. Usa solamente los emuladores de la entrega OT-002.
import { readFileSync,writeFileSync,unlinkSync } from 'node:fs'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
let src=readFileSync('interfaz.mjs','utf8')
if(!src.includes('const CASOS = {'))throw Error('Se requiere el arnés de OT-002')
const caso=async function(){
 await torneo([par('p1',2,min(-dia))])
 await captura('p1',[gol('a1')])
 const p=await abrir('dA'),q=await abrir('dA')
 const revisar=async (pagina,ids)=>{
  await tocar(pagina,'Corregir mi captura')
  for(const j of ids){
   await tocar(pagina,'+ Gol')
   await hoja(pagina).getByLabel('Anotador').selectOption(j)
   await tocar(pagina,'Agregar gol');await cerrada(pagina)
  }
  await tocar(pagina,/Revisar captura/);await espera(400)
 }
 await revisar(p,['a2'])
 await revisar(q,['a3','a3'])
 await tocar(q,'Enviar corrección');await cerrada(q)
 const leer=async()=> (await emu.ver('capturas/T_p1_A')).eventos.map(e=>e.jugadorId).join(',')
 await espera(650)
 const antes=await leer()
 comprobar('A01','B confirmó tres goles',antes==='a1,a3,a3',antes)
 await foto(p,'A01-revision')
 const enviar=hoja(p).getByRole('button',{name:'Enviar corrección',exact:true})
 if(await enviar.isVisible() && await enviar.isEnabled())await enviar.click({timeout:2000})
 await espera(1500)
 const despues=await leer()
 comprobar('A01','La revisión antigua de A conserva los tres goles de B',despues==='a1,a3,a3',despues)
 await foto(p,'A01-despues')
 await q.cerrar();await p.cerrar()
}
src=src.replace('const CASOS = {','const CASOS = { A01: '+caso.toString()+',')
if(process.env.CHROMIUM_PATH)src=src.replace("channel: process.env.NAVEGADOR ?? 'msedge'","executablePath:process.env.CHROMIUM_PATH")
const f='prueba-A01-'+process.pid+'.mjs'
writeFileSync(f,src,{flag:'wx'})
try{
 const r=spawnSync(process.execPath,[f,'..','evidencia-A01','A01'],{stdio:'inherit',env:{...process.env,PROYECTO:'demo-liga-a01'}})
 process.exitCode=r.status??1
}finally{unlinkSync(f)}
