import json
from pathlib import Path

data = Path(__file__).resolve().parent.parent / "docs" / "data"
units = {u["id"]: u for u in json.loads((data / "units.json").read_text("utf-8"))}
meta = json.loads((data / "meta.json").read_text("utf-8"))
topo = json.loads((data / "areas.topo.json").read_text("utf-8"))

assert (meta["units"], meta["areas"], meta["localities"], meta["town_only"]) == (3057, 2065, 992, 109)

shapes = [g["properties"]["id"] for g in topo["objects"]["units"]["geometries"]]
assert sorted(shapes) == sorted(units)

for id_, rank, decile in [(63000011, 2286, 8), (74000531, 2574, 10), (64000231, 2992, 10)]:
    assert (units[id_]["below"] + 1, units[id_]["decile"]) == (rank, decile), units[id_]

ranked = sorted(units.values(), key=lambda u: (u["below"], u["value"]))
assert all(a["value"] <= b["value"] and a["decile"] <= b["decile"] and a["cluster"] <= b["cluster"] for a, b in zip(ranked, ranked[1:]))
print("data ok")
