import json
from pathlib import Path

data = Path(__file__).resolve().parent.parent / "docs" / "data"
units = {u["id"]: u for u in json.loads((data / "units.json").read_text("utf-8"))}
meta = json.loads((data / "meta.json").read_text("utf-8"))
topo = json.loads((data / "areas.topo.json").read_text("utf-8"))

assert (meta["units"], meta["areas"], meta["localities"], meta["town_only"]) == (3057, 2065, 992, 109)

shapes = [g["properties"]["id"] for g in topo["objects"]["units"]["geometries"]]
assert sorted(shapes) == sorted(units)

for id_, rank in [(63000011, 2286), (74000531, 2574), (64000231, 2992)]:
    assert units[id_]["below"] + 1 == rank, units[id_]

ranked = sorted((u for u in units.values() if u["kind"] != "none"), key=lambda u: (u["below"], u["value"]))
assert all(a["value"] <= b["value"] and a["cluster"] <= b["cluster"] for a, b in zip(ranked, ranked[1:]))
print("data ok")
