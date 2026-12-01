#!/usr/bin/env python3
"""
Generates responsive WebP variants for every project image and writes
images-manifest.json mapping each original filename to its available
srcset entries + intrinsic aspect ratio (used to avoid layout shift).

Run from repo root:  python3 scripts/optimize-images.py
"""
import json
import os
from PIL import Image

IMG_DIR = "images"
WIDTHS = [500, 900, 1400]
QUALITY = 76
SKIP_EXT = {".svg"}
# legacy webflow-generated variants we are replacing — ignored as sources
LEGACY_SUFFIX = "-p-"

manifest = {}

def is_legacy_variant(name):
    stem, ext = os.path.splitext(name)
    return LEGACY_SUFFIX in stem and stem.rsplit(LEGACY_SUFFIX, 1)[-1].isdigit()

for name in sorted(os.listdir(IMG_DIR)):
    stem, ext = os.path.splitext(name)
    ext = ext.lower()
    if ext in SKIP_EXT or is_legacy_variant(name):
        continue
    path = os.path.join(IMG_DIR, name)
    if not os.path.isfile(path):
        continue
    try:
        im = Image.open(path)
        im.load()
    except Exception as e:
        print(f"skip {name}: {e}")
        continue

    if im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info):
        im = im.convert("RGBA")
    else:
        im = im.convert("RGB")

    orig_w, orig_h = im.size
    entries = []
    made_widths = set()

    for w in WIDTHS:
        target_w = min(w, orig_w)
        if target_w in made_widths:
            continue
        made_widths.add(target_w)
        target_h = round(orig_h * (target_w / orig_w))
        resized = im.resize((target_w, target_h), Image.LANCZOS)
        out_name = f"{stem}-{target_w}w.webp"
        out_path = os.path.join(IMG_DIR, out_name)
        resized.save(out_path, "WEBP", quality=QUALITY, method=6)
        entries.append({"w": target_w, "file": out_name})
        if target_w == orig_w:
            break

    manifest[name] = {
        "width": orig_w,
        "height": orig_h,
        "ratio": round(orig_h / orig_w, 6),
        "variants": entries,
    }
    print(f"{name}: {orig_w}x{orig_h} -> {[e['file'] for e in entries]}")

with open("images-manifest.json", "w") as f:
    json.dump(manifest, f, separators=(",", ":"))

print(f"\nDone. {len(manifest)} images processed.")
