#!/bin/sh
# Corre la interfaz en seis grupos, tres a la vez, cada uno con su base del emulador. Uso: sh todo.sh <liga-local> <carpeta de resultados>
mkdir -p "$2/capturas"; n=0
for casos in P13 R01,R02 P01,P02,P03,P04 P05,P06,P07,P08 P09,P10,P11 P12,P14,P15; do
  n=$((n+1)); PROYECTO=demo-liga-$n UI=$((5190+n)) node interfaz.mjs "$1" "$2/capturas" $casos > "$2/g$n.txt" 2>&1 &
  [ $n -eq 3 ] && wait
done; wait
cat "$2"/g?.txt | grep -v "@firebase\|^$" > "$2/interfaz.txt"; rm "$2"/g?.txt
grep "comprobaciones correctas" "$2/interfaz.txt"
