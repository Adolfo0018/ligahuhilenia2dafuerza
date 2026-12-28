# Liga Huhileña · Segunda Fuerza

App web para seguir la liga: **Inicio**, **Partidos**, **Tabla** y **Estadísticas**, para la Liga y la Copa. El documento funcional y el plan por fases están en [docs/documento-funcional-mvp.md](docs/documento-funcional-mvp.md).

## Estado

**Fase 1 — Vista pública con datos de ejemplo.** Los datos se generan en `src/data/ejemplo.ts` con una semilla fija, así que salen iguales en cada recarga:

- **Liga · Apertura 2026** (en curso): 13 equipos, jornada 9 de 13. Incluye un partido por default, uno aplazado, uno en revisión, suspendidos y una sanción.
- **Copa · Primavera 2026** (terminada): 14 equipos y la liguilla completa, con una final que se define en penales.

La tabla, la liguilla y las estadísticas ya se calculan a partir de los partidos (`src/lib/`). En la fase 2 los datos vendrán de Firestore.

**Fase 2 — Firebase y panel del administrador** (en `/admin`): torneos, equipos, jugadores, partidos y captura de resultados. Mientras `src/lib/firebase.ts` no tenga la configuración del proyecto, el sitio sigue mostrando los datos de ejemplo.

## Firebase

| Colección | Qué guarda | Quién escribe |
|---|---|---|
| `torneos` | Un documento por torneo con sus equipos, jugadores, partidos, resultados y los anuncios publicados de cada jornada y ronda de liguilla (`anuncios`). Es público completo: nada reservado debe guardarse aquí | Solo el administrador; todos pueden leer |
| `privados` | Un documento por torneo (con su mismo id) con lo que el público no debe recibir: qué jugadores son menores de edad (`menores`) y los anuncios en borrador o retirados | Solo el administrador lee y escribe |
| `usuarios` | Un documento por cuenta, con el **UID** de Authentication como id y el campo `rol` (`admin`, `delegado` o `pendiente`) | El delegado crea la suya como `pendiente` al registrarse; el administrador le asigna equipo desde el panel. El rol `admin` solo se da a mano en la consola |
| `capturas` | Lo que captura cada delegado de su equipo en un partido | El delegado de ese equipo, hasta que se publica el resultado |
| `solicitudes` | Altas y bajas de jugadores pedidas por los delegados | El delegado las crea; el administrador las aprueba o rechaza |
| `envivo` | Marcador en vivo de los partidos que se están jugando (uno por partido): estado, inicio y goles de cada equipo; el que suma el administrador lleva un `id` interno para deshacer justo ese. Se borra al publicar el resultado | Cualquiera de los dos delegados del partido marca inicio, medio tiempo y final, y cada uno sus goles; el administrador todo |
| `cobros` | Un documento por torneo (con el id del torneo) con el importe acordado en MXN y si está pagado cada anuncio | Solo el administrador lee y escribe; el público no tiene acceso |
| `configuracion` | Un solo documento, `sitio`, con las secciones del sitio público que el administrador ocultó (sección **Sitio** del panel) | Solo el administrador; todos pueden leer |

### Delegados

Cada delegado entra a `/admin`, elige **Soy delegado: crear cuenta** y llena su nombre, correo, contraseña y equipo. El administrador ve la cuenta en **Pendientes** y le da acceso. Su panel tiene dos secciones. En **Partidos** ve el de hoy, los pendientes, los próximos y los publicados: puede llevar el marcador en vivo (toca al jugador que anotó) o capturar directamente cuando el partido terminó, revisa los goles y tarjetas de su equipo antes de enviarlos y puede corregirlos hasta que se publique el resultado. En **Plantel** busca jugadores y pide altas y bajas. El administrador revisa y publica; solo el administrador reabre un marcador terminado.

El panel del administrador tiene siete secciones, que se cambian desde **Secciones**: **Pendientes** (partidos por revisar, altas y bajas, cuentas), **Partidos** (calendario, captura, en vivo y publicación), **Disciplina**, **Equipos y jugadores**, **Publicidad**, **Torneo y liguilla** (datos del torneo, rondas y respaldo) y **Sitio**. Desde **Cuenta** se cambia de torneo, se crea uno nuevo o se sale. Sus estilos están en `src/admin/administrador.css` y no afectan al delegado ni al sitio público.

Las capturas a medias se guardan solo en la memoria de la página: se conservan al cambiar de sección y se pierden al recargar o salir (el panel avisa antes). Las pruebas del panel están en `pruebas/`.

### Sitio público

Sus estilos están en `src/publico.css`, todos bajo `.publico`; los paneles usan `src/styles.css` y los suyos.

**Qué jornada se abre** (`src/lib/situacion.ts`, siempre con la hora de Mérida, no la del teléfono): la que tiene un partido en vivo; si no, la del próximo partido por fecha; en liguilla, la ronda que falta; y si no hay nada por jugar, la última disputada. La que elige el visitante se respeta.

**Partidos sin resultado.** Si ya pasó la hora de un partido programado y no hay marcador en vivo, dice «Resultado pendiente». Aplazado y En revisión conservan su estado. No existe un estado de partido cancelado. Es solo presentación: el dato guardado no cambia.

**Marcador en vivo.** El minuto sale del periodo que marcó el delegado: hasta 45, luego 45+1 a 45+10 y «45+»; igual en el segundo tiempo. Un tiempo que lleva más de 2 horas abierto (45 minutos más 75 de margen, que cubren el tiempo extra y los penales de la final) o un descanso de más de 2 h 15 min desde el inicio dice «Marcador sin actualizar» y deja de contar como en vivo; no depende de los goles y nunca se da por terminado. Sin conexión, el reloj se detiene y se avisa la hora de la última actualización. La duración de cada tiempo está en `src/data/liga.json`.

**Secciones ocultas.** Mientras no se sabe qué ocultó el administrador (cargando o con error) no se muestra ninguna sección. Un enlace a algo oculto ofrece ir a una sección visible. Ocultar **Liguilla** la quita de Tabla, incluidos el campeón y el global de cada llave; sus partidos se siguen viendo en Partidos e Inicio, porque son de esa sección. Para ocultarlos hay que ocultar **Partidos**. Inicio aparece si está visible Partidos, la tabla general o los goleadores.

**Direcciones.** `?torneo=…&ver=inicio|partidos|clasificacion|estadisticas`, más `partido`, `jornada`, `ronda`, `apartado`, `fase` y `por`. Las anteriores (`ver` y `jornada`) siguen funcionando. La descripción y la imagen que muestran WhatsApp y las redes están en `index.html` y son iguales para todo el sitio: una por partido necesitaría generar páginas en el servidor. Si cambia el dominio, actualiza ahí la dirección de la imagen.

### Publicidad por jornada y por liguilla

En el panel, sección **Publicidad**: elige la jornada o la ronda de liguilla (cuartos, semifinales o final) y ve si el espacio de **patrocinador oficial** está libre u ocupado y qué **anuncios regulares** tiene. Cada anuncio se crea como borrador (negocio, tipo, logo, mensaje, enlace, vigencia, importe y estado de pago), se previsualiza y se publica aparte: marcar "Pagado" no lo publica. Solo se ven en el sitio los publicados dentro de su vigencia; el oficial va debajo del título de la jornada o de la ronda, en sus partidos y en Inicio cuando es la que toca; los regulares, después de los partidos, en cada partido y al final de Tabla y Estadísticas. La vista previa del panel enseña el contenido con el aspecto del panel. Cada ronda de liguilla es un espacio propio (la final se destaca un poco más) y se puede vender antes de generar la ronda: aparece cuando la ronda tiene partidos. Cada jornada o ronda solo puede tener un patrocinador oficial (se valida en una transacción, aunque dos administradores guarden a la vez). "Copiar a otra jornada o ronda" crea una copia como borrador con su propia vigencia y su pago pendiente.

Los logos son archivos WebP en [src/assets/publicidad](src/assets/publicidad/LEEME.md); agregar uno requiere desplegar. La publicidad no suma lecturas al sitio: viaja dentro del documento del torneo que ya se lee.

### Lecturas

El sitio público descarga solo el torneo en curso. Los terminados se descargan al tocar **Torneos → Ver torneos anteriores**, al abrir un enlace a uno de ellos o si no hay ninguno en curso. El panel del administrador los trae todos. Una visita abre tres escuchas (torneo, configuración y marcadores en vivo) y un conteo de terminados; Inicio, los partidos y las estadísticas se calculan con eso, sin leer más.

### Respaldo

En el panel, sección **Torneo y liguilla → Respaldo y restauración**: **Descargar respaldo** guarda un JSON con todas las colecciones. Desde ese archivo se restaura un torneo con sus datos reservados y sus cobros, aunque se haya borrado. Antes de escribir se revisa que el archivo no tenga referencias rotas (equipos, jugadores, sorteos, suspensiones y llaves de la liguilla) y se avisa qué cobros se borran o cambian; si se pierden, cambian o quedan a la vista datos reservados, se pide una segunda confirmación con las cantidades. Si el archivo no dice qué datos reservados había, los actuales se conservan; si el archivo no trae la colección `cobros`, los actuales se conservan. No se puede restaurar un torneo en curso mientras haya otro en curso. Las demás colecciones van en el archivo, pero no se restauran desde el panel, y las contraseñas no se incluyen. El archivo trae los correos de los delegados y los cobros: no lo subas al repositorio.

### Publicar las reglas

1. Consola de Firebase → **Firestore → Reglas**.
2. Pega el contenido de [firestore.rules](firestore.rules) y da clic en **Publicar**.

### Si algo falla después de publicar

1. En las reglas, cambia `cambiosAbiertos()` para que devuelva `false` y publica. Nadie puede cambiar torneos, datos reservados ni cobros; el sitio público y las capturas de los delegados siguen.
2. Corrige la app y despliégala. **No publiques reglas anteriores ni vuelvas a abrir la escritura a una versión anterior de la app**: guardaría a la vista de todos qué jugadores son menores de edad y los anuncios sin publicar.
3. Vuelve a `true`, publica y recarga el panel. Si aparece **Datos reservados por separar**, pulsa **Separar ahora**; termina solo cuando no queda ningún torneo pendiente.

### Dar de alta al administrador

1. **Authentication → Usuarios → Agregar usuario**: correo y contraseña. Copia el **UID** que aparece en la lista.
2. **Firestore → Datos → Iniciar colección**:
   - ID de la colección: `usuarios`
   - ID del documento: el **UID** copiado
   - Campo `rol` (string) con el valor `admin`

Para quitarle el acceso, borra su documento en `usuarios`.

## Cómo correrla

```bash
npm install
npm run dev
```

`npm run build` revisa los tipos y genera `dist/`, que es lo que publica Netlify.

## Personalizar

El nombre, la división, los logos, los colores, la zona horaria y los minutos por tiempo de la liga están en `src/data/liga.json`. Si cambias `public/img/logo.jpg`, genera también `logo-192.webp` (sitio público) e `icono-64.png` (pestaña del navegador).
