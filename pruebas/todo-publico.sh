#!/bin/sh
# Sitio público (OT-004) en grupos, tres navegadores a la vez, cada uno con su base del emulador. Uso: sh todo-publico.sh <liga-local> <carpeta de resultados>
mkdir -p "$2/capturas"; n=0
for casos in VIVO,JORNADA VISIBILIDAD NAVEGACION TABLA PUBLICIDAD VISTAS-320 VISTAS-375 VISTAS-1280,VISTAS-800; do
  n=$((n+1)); PROYECTO=demo-pub-$n UI=$((5230+n)) node publico.mjs "$1" "$2/capturas" $casos > "$2/pub-$n.txt" 2>&1 &
  [ $((n % 3)) -eq 0 ] && wait
done; wait
grep -ah "FALLA\|comprobaciones correctas" "$2"/pub-*.txt
