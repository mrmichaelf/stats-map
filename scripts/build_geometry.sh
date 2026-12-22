#!/usr/bin/env bash
# Usage: build_geometry.sh statistical_areas_2022.geojson
set -euo pipefail
cd "$(dirname "$0")/.."
npx --no-install mapshaper-xl 6gb -i "$1" name=areas \
  -each 'id = YISHUV_STAT_2022, town = SEMEL_YISHUV' \
  -filter-fields id,town \
  -simplify weighted interval=10 keep-shapes \
  -clean \
  -join docs/data/units.json keys=id,id fields=kind \
  -filter 'kind != null' + name=units \
  -filter-fields id,town target=units \
  -dissolve town target=units + name=towns \
  -points inner target=towns + name=labels \
  -points inner target=units + name=points \
  -o docs/data/areas.topo.json format=topojson target=units,points,towns,labels quantization=100000 force
