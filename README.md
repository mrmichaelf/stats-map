# stats-map

Every statistical area and locality in Israel by its percentile in the CBS socio-economic index for 2023, in 5% steps.

The 2,065 statistical areas (table C) and 992 regional council localities (table B) are ranked together by index value. The percentile is the share of units with a lower value.

Where CBS published a single value for a town, the whole town is shown as one unit. Places without data are left out.

## Run

```
npm install
npm run serve
```

## Rebuild the data

Download the CBS [2022 statistical areas](https://hub.arcgis.com/datasets/IsraelData::statistical-areas-2022/about) as GeoJSON (120 MB, not in the repo), then:

```
pip install openpyxl
python3 scripts/build_data.py statistical_areas_2022.geojson
scripts/build_geometry.sh statistical_areas_2022.geojson
```

The joined table is in `data/units.csv`.

## Sources

[CBS release 418/2026](https://www.cbs.gov.il/he/mediarelease/DocLib/2026/418/24_26_418b.pdf). Background map © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors. Map by [MapLibre GL JS](https://maplibre.org).
