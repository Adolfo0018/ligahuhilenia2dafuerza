// Prueba complementaria. Usar solo en el emulador local de pruebas de OT-002-R01.
// Ejecutar desde pruebas/ con node A01-Primera-Captura.mjs ..
// Sustituye los datos ficticios del proyecto demo-r01-extra.
process.env.PROYECTO='demo-r01-extra'
const {comprobar,cuentas,definido,emu,fin,intento,sesion}=await import('./arnes.mjs')
const [a,b]=await Promise.all([sesion('dA'),sesion('dA')])
const [A,B]=await Promise.all([a.usar('lib/delegados.ts'),b.usar('lib/delegados.ts')])
const datos=(...ids)=>({torneoId:'T',partidoId:'p1',equipoId:'A',enviadoPor:'dA',eventos:ids.map(jugadorId=>({tipo:'gol',equipoId:'A',jugadorId}))})
const leer=()=>emu.ver('capturas/T_p1_A')
const goles=async()=>(await leer()).eventos.map(x=>x.jugadorId).join(',')
const min=m=>new Date(Date.now()+m*60000).toISOString().slice(0,16)
const base = () => { const t = definido(3, { jugadores: [['a1', 'A'], ['a2', 'A'], ['a3', 'A'], ['b1', 'B']].map(([id, equipoId], i) => ({ id, equipoId, nombre: 'Ficticio ' + id, numero: i + 1 })), publicados: ['p2', 'p3'] }); Object.assign(t.partidos[0], { estado: 'programado', eventos: [], fecha: min(-5) }); return t }
await emu.limpiar()
await cuentas()
await emu.poner('torneos/T',base())
const tres=datos('a1','a3','a3')
let intercalado=false
globalThis.fallo={[a.n]:async op=>{
 if(op!=='confirmar'||intercalado)return
 intercalado=true
 await B.guardarCaptura(tres)
 const resultado=await goles()
 comprobar('I1','B guarda los tres goles antes del commit de A',resultado==='a1,a3,a3',resultado)
}}
const estado=await intento(()=>A.guardarCaptura(datos('a1','a2')))
globalThis.fallo={}
const final=await goles()
comprobar('I2','A no reemplaza la primera captura de B',intercalado&&estado!=='ok'&&final==='a1,a3,a3',{estado,final})
const version=async()=>{const d=await a.fs.getDocFromServer(a.fs.doc(a.db,'capturas/T_p1_A'));return A.versionDeCaptura(A.aCaptura(d.id,d.data()))}
const v=await version()
const correccion=datos('a2','a3')
await A.guardarCaptura(correccion,v)
const v1=await version()
await new Promise(r=>setTimeout(r,100))
const repetido=await intento(()=>A.guardarCaptura(correccion,v))
comprobar('I3','Un reintento idéntico conserva la versión ya confirmada',v1===await version(),{repetido,goles:await goles()})
await fin()
