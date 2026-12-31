# /// script
# requires-python = ">=3.13,<3.14"
# dependencies = []
# ///
"""Landmark procedure step D: compress, budget-check, hash and publish one landmark.
Run: uv run model/scripts/pack_landmark.py <slug> | --prune"""
import functools
import hashlib
import json
import struct
import subprocess
import sys

from common import DATA, LANDMARKS, ROOT

GLTFPACK = "gltfpack@1.3.0"  # zeux/meshoptimizer; `npm view gltfpack version` on 2026-10-02
KIB = 1024
BUDGET = {1: (150 * KIB, 60 * KIB), 2: (150 * KIB, None)}  # (whole file, geometry) per tier, contract C6
PUBLIC = ROOT / "public" / "models" / "landmarks"
MANIFEST = ROOT / "model" / "out" / "landmarks-manifest.json"
TREES = MANIFEST.with_name("landmark-trees.json")


def glb_json(data):
    return json.loads(data[20:20 + struct.unpack_from("<I", data, 12)[0]])


def glb_stats(data):
    j = glb_json(data)
    tris = 0
    for m in j.get("meshes", []):
        for p in m["primitives"]:
            acc = j["accessors"][p["indices"]] if "indices" in p else j["accessors"][p["attributes"]["POSITION"]]
            tris += acc["count"] // 3
    image_bytes = sum(j["bufferViews"][im["bufferView"]]["byteLength"] for im in j.get("images", []) if "bufferView" in im)
    return tris, len(data) - image_bytes


@functools.cache
def gltfpack_bin():
    """The packer's own path, found once: starting npx for every file costs about 2 s each."""
    return subprocess.run(["npx", "-y", "-p", GLTFPACK, "-c", "command -v gltfpack"], check=True, capture_output=True, text=True).stdout.strip()


def gltfpack(raw, out, *flags):
    subprocess.run([gltfpack_bin(), "-i", str(raw), "-o", str(out), *flags], check=True, capture_output=True)


def main(slug):
    reg = json.loads(LANDMARKS.read_text())[slug]
    raw = DATA / "out" / f"{slug}.raw.glb"
    packed = DATA / "out" / f"{slug}.packed.glb"
    gltfpack(raw, packed, "-cc", "-mi", "-km")  # -mi: repeated assets as GPU instances; -km: the app finds photo ground by name
    data = packed.read_bytes()
    lost = {m["name"] for m in glb_json(raw.read_bytes()).get("materials", [])} - {m.get("name") for m in glb_json(data).get("materials", [])}
    assert not lost, f"{slug}: materials lost in packing: {sorted(lost)}"
    tris, geometry = glb_stats(data)
    whole_cap, geom_cap = BUDGET[reg["tier"]]
    assert len(data) <= whole_cap, f"{slug}: {len(data)} bytes > {whole_cap}"
    assert geom_cap is None or geometry <= geom_cap, f"{slug}: geometry {geometry} bytes > {geom_cap}"
    sha = hashlib.sha256(data).hexdigest()
    PUBLIC.mkdir(parents=True, exist_ok=True)
    for old in PUBLIC.glob(f"{slug}.*.glb"):
        old.unlink()
    name = f"{slug}.{sha[:8]}.glb"
    (PUBLIC / name).write_bytes(data)
    lng, lat = reg["anchor"]
    entry = {"slug": slug, "lng": lng, "lat": lat, "url": f"/models/landmarks/{name}", "rotationDeg": 0, "altitudeM": 0,
             "triangles": tris, "bytes": len(data), "geometryBytes": geometry, "sha256": sha}
    manifest = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {"landmarks": []}
    manifest["landmarks"] = sorted([e for e in manifest["landmarks"] if e["slug"] != slug] + [entry], key=lambda e: e["slug"])
    MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n")
    keep = ("slug", "lng", "lat", "url", "rotationDeg", "altitudeM")
    (PUBLIC / "index.json").write_text(json.dumps({"landmarks": [{k: e[k] for k in keep} for e in manifest["landmarks"]]}, indent=2) + "\n")
    planted = json.loads(TREES.read_text()) if TREES.exists() else {}
    planted[slug] = json.loads((DATA / "out" / f"{slug}.trees.json").read_text())   # export_landmark.py; build_flora.py plants them
    TREES.write_text("{\n" + ",\n".join(f"{json.dumps(k)}: {json.dumps(planted[k])}" for k in sorted(planted) if planted[k]) + "\n}\n")
    print(f"PACK {slug}: {len(data):,} bytes (geometry {geometry:,}), {tris:,} triangles, {name}")


def prune():
    """Drop the published GLBs and manifest entries of slugs no longer in the registry (a regenerated district)."""
    reg = json.loads(LANDMARKS.read_text())
    manifest = json.loads(MANIFEST.read_text())
    gone = [e for e in manifest["landmarks"] if e["slug"] not in reg]
    for e in gone:
        (ROOT / "public" / e["url"].lstrip("/")).unlink(missing_ok=True)
    manifest["landmarks"] = [e for e in manifest["landmarks"] if e["slug"] in reg]
    MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n")
    keep = ("slug", "lng", "lat", "url", "rotationDeg", "altitudeM")
    (PUBLIC / "index.json").write_text(json.dumps({"landmarks": [{k: e[k] for k in keep} for e in manifest["landmarks"]]}, indent=2) + "\n")
    print(f"pruned {len(gone)}: {', '.join(e['slug'] for e in gone)}")


if __name__ == "__main__":
    prune() if sys.argv[1] == "--prune" else main(sys.argv[1])
