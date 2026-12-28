# Pruebas

Todo corre en la máquina local contra el emulador de Firebase, con proyectos `demo-` y datos ficticios que cada prueba crea y borra. Ninguna usa la configuración ni las credenciales del proyecto real.

Requisitos: Node 22 o posterior, Java (lo pide el emulador) y Edge o Chrome instalado. `playwright-core` se instala solo en esta carpeta; no es dependencia de la app.

1. En la raíz: `npm ci`. En esta carpeta: `npm ci`.
2. Encender el emulador, desde esta carpeta, y dejarlo abierto: `npx firebase-tools emulators:start --only firestore,auth --project demo-liga`. Arranca con todo cerrado; cada prueba publica las reglas del proyecto.
3. En otra terminal, desde esta carpeta:

| Comando | Qué prueba |
|---|---|
| `node servicios.mjs ..` | Lógica y servicios del panel de delegados con sesiones independientes |
| `sh todo.sh .. resultados` | P01 a P15, R01 y R02 en navegador (menos de un minuto; deja capturas en `resultados/capturas`) |
| `node interfaz.mjs .. capturas P04,P05` | Solo los casos indicados. `NAVEGADOR=chrome` usa Chrome en lugar de Edge |
| `sh todo-admin.sh .. resultados` | ADM-01 a ADM-44, el panel del administrador (tres rondas de un minuto; con `1`, `2` o `3` al final corre solo una). Deja capturas en `resultados/capturas` y medidas en `resultados/mediciones-*.json` |
| `node administrador.mjs .. capturas ADM-20,ADM-22` | Solo los casos indicados |
| `sh todo-concurrencia.sh .. resultados` | R1-01 a R3-05 (OT-003-R01): deshacer un gol, publicidad con cobros y Sitio con varias sesiones a la vez. Deja en `resultados/capturas` las capturas y el documento final de cada caso. Con `interfaz` al final revisa esas vistas en tres anchos y dos temas |
| `node identidad.mjs ..` | OT-003-R02: un ID de gol repetido, ausente o ambiguo no suma dos veces ni borra goles ajenos. Sin navegador |
| `sh todo-concurrencia.sh .. resultados identidad` | R02-01 a R02-03: lo mismo con los botones reales y dos sesiones, y sus avisos en tres anchos y dos temas |
| `SIN_EMULADOR=1 node situacion.mjs ..` | OT-004: jornada vigente, resultado pendiente, reloj en vivo, señal perdida, direcciones y registros incompletos. Sin navegador ni emulador |
| `sh todo-publico.sh .. resultados` | OT-004: el sitio público (unos dos minutos). Los casos llevan el identificador del hallazgo; deja capturas en `resultados/capturas` |
| `node publico.mjs .. capturas VIVO,TABLA` | Solo esos grupos: VIVO, JORNADA, VISIBILIDAD, NAVEGACION, TABLA, PUBLICIDAD, VISTAS-320, VISTAS-375, VISTAS-800 y VISTAS-1280 |
| `node prioritarios.mjs <copia> <carpeta>` | OT-004: hallazgos de gravedad alta y de confianza en vivo, con los mismos datos en la base y en la entrega |
| `SIN_ESTRICTO=1 node consumo.mjs <copia> <carpeta>` | OT-004: escuchas y documentos recibidos en un mismo recorrido. Sirve con la base y con la entrega |
| `node comparar.mjs <copia> <carpeta>` | ADM-47: retrata Delegado y sitio público. Correrla con la base y con la entrega y comparar las dos carpetas (desde OT-004 el sitio público es distinto a propósito). Con `inicial` al final mide también Pendientes de la base (solo con la base) |
| `node A01.mjs` | Prueba de la auditoría: una revisión vieja no reemplaza la captura que guardó otra sesión |
| `node interfaz.mjs .. capturas R01` | A01.1 a A01.4 en navegador. `servicios.mjs` cubre los mismos casos sin interfaz |
| `node A01-Primera-Captura.mjs ..` | Prueba de la auditoría R02: I1, I2 e I3 |
| `node primera.mjs ..` | Primera captura simultánea, reintento idéntico, permisos y red, comparando el documento completo |
| `node interfaz.mjs .. capturas R02` | I2 e I3 en navegador, con dos sesiones |
| `node logica.mjs ..`, `integracion`, `permisos`, `importar`, `respaldos` | Regresión de R02 |
| `node transicion.mjs .. <copia>` | Regresión del paso de formato. `<copia>` es el código tal como quedó en la entrega OT-001 (antes de R01), con sus dependencias. No es un commit del repositorio |

Las pruebas de regresión y `servicios.mjs` usan la base `demo-liga`: córrelas una tras otra, o a la vez dando a cada una su propia base (`PROYECTO=demo-1 node logica.mjs ..`).

Datos sintéticos: están en los propios scripts (`definido` en `arnes.mjs`; `CORTO`, `LARGO` y `torneo` en `interfaz.mjs`).

La primera captura se envía por la API de Firestore y no por `runTransaction`. En el arnés, su punto `confirmar` se activa justo antes de esa escritura real, así que las pruebas que intercalan otra sesión siguen funcionando sin cambios.
