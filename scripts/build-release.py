#!/usr/bin/env python3
"""Empaqueta releases de EclipseTV por target sin incluir archivos secretos (*.local.*)."""
import argparse
import json
import pathlib
import zipfile

EXCLUDE_SUFFIXES = (".local.js", ".local.json", ".log")
EXCLUDE_NAMES = {".env", ".env.local", "wrangler.jsonc", "wrangler.toml"}


def build_web_modern(repo_root: pathlib.Path, out_dir: pathlib.Path, version: str):
    src = repo_root / "targets" / "web-modern"
    out_zip = out_dir / f"EclipseTV-web-modern-v{version}.zip"
    count = 0
    with zipfile.ZipFile(out_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for p in sorted(src.rglob("*")):
            if not p.is_file():
                continue
            if p.name in EXCLUDE_NAMES or p.name.endswith(EXCLUDE_SUFFIXES):
                continue
            rel = p.relative_to(src)
            zf.write(p, arcname=str(rel))
            count += 1
    print(f"[web-modern] {out_zip} ({count} archivos, {out_zip.stat().st_size} bytes)")
    return out_zip


def main():
    parser = argparse.ArgumentParser(description="Build EclipseTV release artifact")
    parser.add_argument("--target", default="web-modern", choices=["web-modern"])
    args = parser.parse_args()

    repo_root = pathlib.Path(__file__).resolve().parent.parent
    manifest = json.loads((repo_root / "releases" / "manifest.json").read_text(encoding="utf-8"))
    target_info = manifest["targets"][args.target]
    version = target_info["version"].replace("-web", "")

    out_dir = repo_root / "dist"
    out_dir.mkdir(parents=True, exist_ok=True)

    if args.target == "web-modern":
        build_web_modern(repo_root, out_dir, version)


if __name__ == "__main__":
    main()
