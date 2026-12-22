#!/usr/bin/env bash
# Usage: build_geometry.sh statistical_areas_2022.geojson
set -euo pipefail
cd "$(dirname "$0")/.."
npx --no-install mapshaper-xl 6gb -i "$1" name=areas \
  -each 'id = YISHUV_STAT_2022, town = SEMEL_YISHUV, open = STAT_2022 === null || COD_TIFKUD === null' \
  -filter-fields id,town,open \
  -simplify weighted interval=10 keep-shapes \
  -clean \
  -filter '!open' + name=units \
  -filter-fields id,town target=units \
  -dissolve town target=units + name=towns \
  -points inner target=towns + name=labels \
  -points inner target=units + name=points \
  -dissolve target=areas + name=land \
  -o docs/data/areas.topo.json format=topojson target=units,points,towns,labels,land quantization=100000 force
