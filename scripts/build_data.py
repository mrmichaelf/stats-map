#!/usr/bin/env python3
"""Join the CBS index tables to the 2022 statistical areas."""
import argparse
import csv
import json
from bisect import bisect_left
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "source"

# Sha'ar Shomron was formed after the 2022 boundaries, from these two localities.
MERGED = {3720: 3826, 3778: 3826}


def rows(name):
    wb = openpyxl.load_workbook(SRC / name, read_only=False, data_only=True)
    return list(wb.worksheets[0].iter_rows(values_only=True))


def text(v):
    return " ".join(str(v).split()).replace(" ,", ",").replace(" -", "-").strip(" ,*") if v else ""


def load_tables():
    towns, regional = {}, {}
    for r in rows("24_26_418t1.xlsx"):
        if isinstance(r[5], (int, float)) and isinstance(r[6], (int, float)):
            rec = dict(name=text(r[2]), pop=r[4], value=r[5], cluster=r[8])
            if r[1]:
                towns[int(r[1])] = rec
            else:
                regional[int(r[0])] = rec
    localities = {}
    for r in rows("24_26_418t3.xlsx"):
        if isinstance(r[6], (int, float)) and isinstance(r[11], (int, float)):
            localities[int(r[6])] = dict(name=text(r[7]), council=text(r[1]), pop=r[10],
                                         value=r[11], cluster=r[14])
    areas = {}
    for r in rows("24_26_418t4.xlsx"):
        if isinstance(r[6], (int, float)) and isinstance(r[8], (int, float)):
            areas[int(r[1]), int(r[6])] = dict(name=text(r[2]), pop=r[7], value=r[8],
                                               cluster=r[11])
    key = {}
    for r in rows("רחובות עיקריים ושכונות לאס 2022.xlsx")[1:]:
        if r[2] is not None and r[3] is not None:
            key[int(r[2]), int(r[3])] = (text(r[4]), text(r[5]))
    return towns, regional, localities, areas, key


def build(geojson):
    towns, regional, localities, areas, key = load_tables()
    axis = sorted([a["value"] for a in areas.values()] + [l["value"] for l in localities.values()])
    n = len(axis)

    def place(rec):
        below = bisect_left(axis, rec["value"])
        return below, 100 * below / n

    divided = {t for t, _ in areas}
    out, mapped = [], set()
    for f in json.load(open(geojson, encoding="utf-8"))["features"]:
        p = f["properties"]
        town, stat = p["SEMEL_YISHUV"], p["STAT_2022"]
        if stat is None or p["COD_TIFKUD"] is None:
            continue
        streets, hoods = key.get((town, stat), ("", ""))
        u = dict(id=p["YISHUV_STAT_2022"], town=town, area=stat, name=text(p["SHEM_YISHUV"]),
                 kind="none", council="", hoods=hoods, streets=streets)
        if (town, stat) in areas:
            rec, u["kind"] = areas[town, stat], "area"
            mapped.add(("a", town, stat))
        elif town in localities:
            rec, u["kind"] = localities[town], "locality"
            u["council"] = rec["council"]
            mapped.add(("l", town))
        elif (code := MERGED.get(town, town)) in towns and code not in divided:
            rec, u["kind"] = towns[code], "town"
            mapped.add(("t", code))
            if code != town:
                u["part_of"] = rec["name"]
        else:
            rec = None
        if rec:
            below, pct = place(rec)
            u.update(value=round(rec["value"], 3), pop=round(rec["pop"]), below=below,
                     pct=round(pct, 2), bin=min(int(pct // 5), 19),
                     cluster=int(rec["cluster"]))
        out.append(u)

    unmapped = (
        [dict(kind="area", town=t, area=s, **{k: a[k] for k in ("name", "value")})
         for (t, s), a in areas.items() if ("a", t, s) not in mapped]
        + [dict(kind="locality", town=t, name=l["name"], value=l["value"])
           for t, l in localities.items() if ("l", t) not in mapped]
        + [dict(kind="town", town=t, name=l["name"], value=l["value"])
           for t, l in towns.items() if t not in divided and ("t", t) not in mapped])

    meta = dict(units=n, areas=len(areas), localities=len(localities),
                town_only=sum(k == "t" for k, *_ in mapped),
                unmapped=unmapped)
    return out, meta


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("geojson", help="CBS statistical_areas_2022.geojson")
    out, meta = build(ap.parse_args().geojson)
    lines = ",\n".join(json.dumps(u, ensure_ascii=False, separators=(",", ":")) for u in out)
    (ROOT / "docs/data/units.json").write_text("[\n" + lines + "\n]\n", encoding="utf-8")
    (ROOT / "docs/data/meta.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    cols = ["id", "kind", "town", "name", "area", "council", "value", "pct", "below", "bin",
            "cluster", "pop", "hoods", "streets"]
    with open(ROOT / "data/units.csv", "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.DictWriter(fh, cols, extrasaction="ignore")
        w.writeheader()
        w.writerows(out)
    print(json.dumps(meta, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
