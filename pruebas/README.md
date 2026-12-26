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
