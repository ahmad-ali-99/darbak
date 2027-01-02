#!/usr/bin/env bash
# Full map build: build.sh RELEASE(2026-12-16.0) SITE_DATA_DIR [skip-buildings]
set -euo pipefail; cd "$(dirname "$0")"; PY=${PY:-python3}; TIP=${TIP:-tippecanoe}; REL=$1; SITE=$2; D=${REL%.*}; export DARBAK_RAW=${DARBAK_RAW:-/home/user/raw} DARBAK_OUT=${DARBAK_OUT:-/home/user/out}; O=$DARBAK_OUT
mkdir -p "$O/gj"; pids=()
if [ "${FETCH:-}" ]; then R=$DARBAK_RAW; mkdir -p "$R"
  for a in "transportation segment" "places place" "base water" "base land_use" "base infrastructure" "divisions division" "divisions division_area" "buildings building"; do [ "$a" = "transportation segment" ] && [ -f "$R/osm_date.txt" ] || $PY fetch.py "$REL" $a "$R"; done; $PY clip.py; [ -f "$O/terrain.pmtiles" ] || $PY terrain.py; fi
[ -f "$DARBAK_RAW/osm_date.txt" ] && D=$(cat "$DARBAK_RAW/osm_date.txt")
$PY graph.py "${D//-/}" & pids+=($!); $PY search.py & pids+=($!); for w in roads water land; do $PY tiles_in.py $w 0 1 & pids+=($!); done
for p in "${pids[@]}"; do wait "$p"; done
[ "${3:-}" ] || { for i in 0 1 2; do $PY tiles_in.py buildings $i 3; done; }
G="$O/gj"; common=(-q -P -f -pk -pf -r1)
"$TIP" "${common[@]}" -o "$O/map.mbtiles" -Z4 -z14 --drop-densest-as-needed -M 700000 --simplification=4 --no-tiny-polygon-reduction-at-maximum-zoom -L road:$G/roads.0.json -L water:$G/water.0.json -L land:$G/land.0.json -L poi:$G/poi.json -L label:$G/label.json -L border:$G/border.json -L outside:$G/outside.json
[ "${3:-}" ] || "$TIP" "${common[@]}" -o "$O/bld.mbtiles" -Z14 -z14 -M 2000000 -l b --no-tiny-polygon-reduction $G/buildings.?.json
[ "${3:-}" ] || $PY far.py
$PY split.py map bld; $PY pack.py "$SITE" "$D"
