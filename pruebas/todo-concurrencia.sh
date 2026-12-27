#!/bin/sh
# Casos de OT-003-R01 (y con `identidad`, los de OT-003-R02) en tres grupos a la vez, cada uno con su base del emulador. Uso: sh todo-concurrencia.sh <liga-local> <carpeta de resultados> [interfaz|identidad]
mkdir -p "$2/capturas"; n=0
if [ "$3" = interfaz ]; then set -- "$1" "$2" UI; elif [ "$3" = identidad ]; then set -- "$1" "$2" R02-01,R02-02,R02-03 R02-UI; else set -- "$1" "$2" R1-01,R1-02,R1-03,R1-04a,R1-04b,R1-04c,R1-04d,R1-05 R2-01,R2-02,R2-03,R2-04a,R2-04b,R2-04c,R2-05 R3-01,R3-01b,R3-02,R3-03,R3-04,R3-05; fi
DIR=$1; SAL=$2; shift 2
for casos in "$@"; do n=$((n+1)); g=$(echo "$casos" | sed 's/,.*//; s/^\(R[1-3]\)-.*/\1/'); PROYECTO=demo-r01-$n UI=$((5230+n)) node concurrencia.mjs "$DIR" "$SAL/capturas" $casos > "$SAL/$g.txt" 2>&1 & done; wait
grep -h "FALLA\|comprobaciones correctas" "$SAL"/*.txt
