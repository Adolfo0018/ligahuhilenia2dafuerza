#!/bin/sh
# Casos ADM en grupos, tres navegadores a la vez, cada uno con su base del emulador. Uso: sh todo-admin.sh <liga-local> <carpeta de resultados> [ronda 1|2|3]
mkdir -p "$2/capturas"; n=0
ronda() { [ -z "$R" ] || [ "$R" = "$1" ]; }
R=$3
lote() { for casos in "$@"; do n=$((n+1)); PROYECTO=demo-adm-$L$n UI=$((5200+n)) node administrador.mjs "$DIR" "$SAL/capturas" $casos > "$SAL/adm-$L$n.txt" 2>&1 & done; wait; n=0; }
DIR=$1; SAL=$2
L=a; ronda 1 && lote ADM-04a ADM-04b ADM-04c,ADM-04d,ADM-01,ADM-02,ADM-08
L=a4; ronda 1 && lote ADM-04e
L=b; ronda 2 && lote ADM-03,ADM-05,ADM-06,ADM-07,ADM-09,ADM-10 ADM-11,ADM-12,ADM-13,ADM-14,ADM-15,ADM-16 ADM-17,ADM-18,ADM-19,ADM-20,ADM-21,ADM-22
L=c; ronda 3 && lote ADM-23,ADM-24,ADM-25,ADM-26,ADM-27,ADM-28,ADM-29 ADM-30,ADM-31,ADM-32,ADM-33,ADM-34,ADM-35,ADM-36 ADM-37,ADM-38,ADM-39,ADM-40,ADM-41,ADM-42,ADM-43,ADM-44
grep -ah "FALLA\|comprobaciones correctas" "$SAL"/adm-$( [ -n "$R" ] && echo "$R" | tr 123 abc || echo "?" )*.txt
