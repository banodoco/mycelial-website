#!/usr/bin/env python3
"""Build the explicitly allowlisted static-site deployment directory."""

from __future__ import annotations

import argparse
import fnmatch
import json
import os
import re
import shutil
import sys
import hashlib
from pathlib import Path, PurePosixPath


ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "deploy" / "public-files.json"
REVISION_FILE = "release-revision.txt"
DEFAULT_ORIGIN = "https://mycelial.works"

# The only files ORIGIN substitution ever touches. Declared in DEPLOY.md's
# "Artifact-only origin substitution" section: the three page heads plus
# sitemap.xml plus 404.html. Every other selected file — including the JS
# comments that happen to spell "ORIGINAL" — ships byte-identical to the
# source checkout.
PLACEHOLDER_FILES = frozenset({
    "404.html",
    "index.html",
    "ownership/index.html",
    "sitemap.xml",
    "static/index.html",
})
DECK_PLACEHOLDER_FILES = frozenset({"mycelial/index.html", "mycelial/gate.html"})

STATIC_FROM = re.compile(
    r'''(?ms)^[ \t]*(?:import|export)\b(?:(?!;).)*?\bfrom\s*["']([^"']+)["']'''
)
SIDE_EFFECT_IMPORT = re.compile(
    r'''(?m)^[ \t]*import\s*["']([^"']+)["']'''
)
DYNAMIC_IMPORT = re.compile(
    r'''\bimport\s*\(\s*["']([^"']+)["']\s*\)'''
)


ASSET_GROUPS = ("three", "geom", "portraits")


def asset_paths(root: Path, group: str) -> set[str]:
    """Enumerate the complete group, including Three addons unused by today's graph."""
    if group == "three":
        return {"vendor/three/three.module.js"} | {
            path.relative_to(root).as_posix()
            for path in (root / "vendor/three/addons").rglob("*.js") if path.is_file()
        }
    if group == "geom":
        geometry = json.loads((root / "static/geom/manifest.json").read_text(encoding="utf-8"))
        paths = {"static/geom/manifest.json"}
        for chapter in geometry["chapters"].values():
            if not re.fullmatch(r"[^/\\]+\.bin", chapter["file"]):
                raise ValueError(f"invalid geometry file: {chapter['file']}")
            paths.add("static/geom/" + chapter["file"])
        return paths
    return {"assets/contributor-portraits/profile-sprite.jpg"}


def runtime_hash(checksums: dict[str, str], assets: dict[str, str]) -> str:
    digest = hashlib.sha256()
    for path, checksum in checksums.items():
        digest.update(path.encode() + b"\0" + checksum.encode() + b"\n")
    if assets:
        for group in ASSET_GROUPS:
            digest.update(f"@assets/{group}\0{assets[group]}\n".encode())
    return digest.hexdigest()


def verify_snapshot(directory: Path, *, pack: bool) -> tuple[dict[str, str], dict[str, str]]:
    if directory.is_symlink() or not directory.is_dir() or not re.fullmatch(r"[a-f0-9]{64}", directory.name):
        raise ValueError(f"unexpected runtime directory: {directory}")
    manifest = json.loads((directory / "manifest.json").read_text(encoding="utf-8"))
    if (manifest.get("version") != 1 or manifest.get("hash") != directory.name
            or not isinstance(manifest.get("files"), list) or not manifest["files"]):
        raise ValueError(f"invalid runtime manifest: {directory.name}")
    assets = manifest.get("assets", {})
    if "assets" in manifest:
        if (pack or not isinstance(assets, dict) or set(assets) != set(ASSET_GROUPS)
                or not all(isinstance(h, str) and re.fullmatch(r"[a-f0-9]{64}", h) for h in assets.values())):
            raise ValueError(f"invalid runtime asset references: {directory.name}")
    checksums = {}
    for entry in manifest["files"]:
        path = entry["path"]
        relative = PurePosixPath(path)
        if (relative.is_absolute() or "\\" in path or ".." in relative.parts or relative.as_posix() != path
                or path in checksums or path == "manifest.json" or path.startswith("@assets/")):
            raise ValueError(f"invalid runtime manifest path: {path}")
        if assets and (path.startswith(("vendor/three/", "static/geom/"))
                       or path == "assets/contributor-portraits/profile-sprite.jpg"):
            raise ValueError(f"duplicated runtime asset: {path}")
        data = (directory / relative).read_bytes()
        checksum = hashlib.sha256(data).hexdigest()
        if checksum != entry["sha256"] or (pack and entry.get("bytes") != len(data)):
            raise ValueError(f"modified immutable runtime: {directory.name}/{path}")
        checksums[path] = checksum
    # Release order is historical. Packs always use sorted repository paths.
    if pack and list(checksums) != sorted(checksums):
        raise ValueError(f"unsorted runtime asset pack: {directory.name}")
    if runtime_hash(checksums, assets) != directory.name:
        raise ValueError(f"runtime hash mismatch: {directory.name}")
    for item in directory.rglob("*"):
        path = item.relative_to(directory).as_posix()
        if item.is_symlink() or (not item.is_dir() and path != "manifest.json" and path not in checksums):
            raise ValueError(f"unexpected runtime file: {directory.name}/{path}")
    return checksums, assets


def verify_runtime_release(root: Path) -> dict:
    """Check committed release bytes without requiring Node in the host image."""
    bootstrap = (root / "runtime-release.js").read_text(encoding="utf-8")
    match = re.search(r'const base = "\./runtime/([a-f0-9]{64})/";', bootstrap)
    if not match:
        raise ValueError("invalid runtime release entry; run npm run runtime:build")
    current = match.group(1)
    compact = json.loads((root / "deploy/compact/manifest.json").read_text(encoding="utf-8"))
    if compact.get("version") != 1 or compact.get("hash") != current:
        raise ValueError("compact manifest disagrees with current runtime; run npm run runtime:build")
    runtime = root / "runtime"
    store = runtime / "assets"
    packs = {}
    if store.is_symlink():
        raise ValueError("unexpected runtime asset symlink")
    if store.exists():
        for directory in store.iterdir():
            packs[directory.name], _ = verify_snapshot(directory, pack=True)

    referenced = set()
    sources = {}
    for release in runtime.iterdir():
        if release == store:
            continue
        files, assets = verify_snapshot(release, pack=False)
        for group, key in assets.items():
            if key not in packs:
                raise ValueError(f"missing runtime asset pack: {group}/{key}")
            if packs[key].keys() != asset_paths(store / key, group):
                raise ValueError(f"invalid runtime asset pack: {group}/{key}")
            referenced.add(key)
        if release.name != current:
            continue
        # Shared chunks count in the release hash but have no source file of their own.
        for path in files:
            if not re.fullmatch(r"_build/shared/[A-Z0-9]+\.js", path):
                sources[path] = hashlib.sha256((root / path).read_bytes()).hexdigest()
        for group, key in assets.items():
            if packs[key].keys() != asset_paths(root, group):
                raise ValueError(f"runtime asset list is stale: {group}; run npm run runtime:build")
            for path, checksum in packs[key].items():
                if hashlib.sha256((root / path).read_bytes()).hexdigest() != checksum:
                    raise ValueError(f"runtime asset is stale: {path}; run npm run runtime:build")
                sources[path] = checksum
    if packs.keys() - referenced:
        raise ValueError("unreferenced runtime asset pack")
    if not (runtime / current / "main.js").is_file():
        raise ValueError("current runtime release is absent")
    if runtime_hash(dict(sorted(sources.items())), {}) != compact.get("sourceHash"):
        raise ValueError("runtime sources are stale; run npm run runtime:build")
    return compact["styles"]


def matches(path: str, patterns: list[str]) -> bool:
    name = PurePosixPath(path).name
    return any(fnmatch.fnmatch(path, pattern) or fnmatch.fnmatch(name, pattern)
               for pattern in patterns)


def selected_files(config: dict, styles: dict) -> list[tuple[Path, Path]]:
    selected: dict[str, Path] = {}
    for relative in config["files"]:
        selected[relative] = ROOT / relative

    for tree in config["trees"]:
        base = ROOT / tree["path"]
        includes = tree["include"]
        excludes = tree.get("exclude", [])
        if not base.is_dir():
            raise ValueError(f"allowlisted tree is missing: {tree['path']}")
        for source in base.rglob("*"):
            if not source.is_file():
                continue
            if source.is_symlink():
                raise ValueError(f"allowlisted trees may not contain symlinks: {source.relative_to(ROOT)}")
            within = source.relative_to(base).as_posix()
            if matches(within, includes) and not matches(within, excludes):
                relative = source.relative_to(ROOT).as_posix()
                selected[relative] = source

    missing = [relative for relative, source in selected.items() if not source.is_file()]
    if missing:
        raise ValueError("allowlisted files are missing: " + ", ".join(missing))
    # Import maps and fetch() URLs aren't covered by the relative module check.
    for source in (ROOT / "runtime/assets").rglob("*"):
        if source.is_file() and source.relative_to(ROOT).as_posix() not in selected:
            raise ValueError(f"runtime asset omitted from public selection: {source.relative_to(ROOT)}")
    # Only substitute checked, pre-built styles at already allowlisted URLs.
    # This preserves relative asset paths and the byte-for-byte copy check.
    if set(styles) != set(config["compactStyles"]):
        raise ValueError("compact stylesheet list is stale; run npm run runtime:build")
    for relative, entry in styles.items():
        if relative not in selected or not relative.endswith(".css"):
            raise ValueError(f"unexpected compact stylesheet: {relative}")
        output = ROOT / "deploy/compact" / relative
        if (output.is_symlink() or hashlib.sha256(output.read_bytes()).hexdigest() != entry["sha256"]
                or hashlib.sha256(selected[relative].read_bytes()).hexdigest() != entry["sourceSha256"]):
            raise ValueError(f"compact stylesheet is stale: {relative}; run npm run runtime:build")
        selected[relative] = output
    return [(source, Path(relative)) for relative, source in sorted(selected.items())]


def validate_placeholder_declaration(copied: list[tuple[Path, Path]]) -> None:
    """Fail closed if a declared ORIGIN placeholder file is not part of what
    the manifest actually selected — e.g. deploy/public-files.json renaming
    or dropping one of the five files DEPLOY.md documents as substituted.
    Without this, a rename would silently ship that file with an unresolved
    ORIGIN placeholder instead of failing the build."""
    selected = {relative.as_posix() for _, relative in copied}
    missing = sorted(PLACEHOLDER_FILES - selected)
    if missing:
        raise ValueError(
            "declared ORIGIN placeholder files are not in the selection: " + ", ".join(missing)
        )


def verify_relative_module_graph(destination: Path) -> None:
    """Fail when a shipped JavaScript module imports a file we did not ship."""
    missing: list[str] = []
    escaped: list[str] = []
    for module in destination.rglob("*.js"):
        source = module.read_text(encoding="utf-8")
        specifiers: set[str] = set()
        for pattern in (STATIC_FROM, SIDE_EFFECT_IMPORT, DYNAMIC_IMPORT):
            specifiers.update(pattern.findall(source))
        for specifier in sorted(specifiers):
            if not specifier.startswith("."):
                continue
            clean = specifier.split("?", 1)[0].split("#", 1)[0]
            target = (module.parent / clean).resolve()
            try:
                target.relative_to(destination)
            except ValueError:
                escaped.append(
                    f"{module.relative_to(destination).as_posix()} -> {specifier}"
                )
                continue
            if not target.is_file():
                missing.append(
                    f"{module.relative_to(destination).as_posix()} -> {specifier}"
                )
    if escaped:
        raise ValueError("module imports escape public artifact: " + ", ".join(escaped))
    if missing:
        raise ValueError("module imports are absent from public artifact: " + ", ".join(missing))


def version_runtime_entry(html: bytes, entry: Path) -> bytes:
    """Prevent Safari reusing a previous bootstrap when the runtime changes."""
    url = b'"./runtime-release.js"'
    if html.count(b'href=' + url) != 1 or html.count(b'src=' + url) != 1:
        raise ValueError("expected one runtime preload and one runtime script in index.html")
    version = hashlib.sha256(entry.read_bytes()).hexdigest()[:16]
    target = f'"./runtime-release.js?v={version}"'.encode("ascii")
    return html.replace(b'href=' + url, b'href=' + target).replace(b'src=' + url, b'src=' + target)


def verify(destination: Path, config: dict,
           copied: list[tuple[Path, Path]], origin: str, revision: str) -> None:
    missing = [path for path in config["required"] if not (destination / path).is_file()]
    if missing:
        raise ValueError("required public files are missing: " + ", ".join(missing))

    present = {path.relative_to(destination).parts[0]
               for path in destination.iterdir()}
    leaked = sorted(present.intersection(config["forbidden"]))
    if leaked:
        raise ValueError("repository-only paths entered the artifact: " + ", ".join(leaked))

    verify_relative_module_graph(destination)

    check_outputs = destination / "static" / "captures" / "_check"
    if check_outputs.exists():
        raise ValueError("capture check outputs entered the artifact")

    expected = {relative.as_posix() for _, relative in copied} | {REVISION_FILE}
    actual = {path.relative_to(destination).as_posix()
              for path in destination.rglob("*") if path.is_file()}
    unexpected = sorted(actual - expected)
    omitted = sorted(expected - actual)
    if unexpected or omitted:
        details = []
        if unexpected:
            details.append("unexpected: " + ", ".join(unexpected))
        if omitted:
            details.append("omitted: " + ", ".join(omitted))
        raise ValueError("artifact differs from allowlist (" + "; ".join(details) + ")")

    changed = []
    unresolved = []
    for source, relative in copied:
        key = relative.as_posix()
        source_bytes = source.read_bytes()
        artifact_bytes = (destination / relative).read_bytes()
        if key in PLACEHOLDER_FILES:
            expected_bytes = source_bytes.replace(b"ORIGIN", origin.encode("utf-8"))
            if key == "index.html" and "runtime-release.js" in expected:
                expected_bytes = version_runtime_entry(expected_bytes, destination / "runtime-release.js")
            if b"ORIGIN" in artifact_bytes:
                unresolved.append(key)
        elif key in DECK_PLACEHOLDER_FILES:
            deck_image = f"{origin}/deck/angel/mycelial-og.jpg".encode("utf-8")
            expected_bytes = source_bytes.replace(b"__OG_IMAGE_URL__", deck_image)
            if b"__OG_IMAGE_URL__" in artifact_bytes:
                unresolved.append(key)
        else:
            # Every other selected file — including the JS comments that
            # happen to spell "ORIGINAL" — must ship byte-identical to the
            # source checkout. ORIGIN substitution is declared, not implied.
            expected_bytes = source_bytes
        if expected_bytes != artifact_bytes:
            changed.append(key)
    if changed:
        raise ValueError("artifact files differ from substituted sources: " + ", ".join(changed))
    if unresolved:
        raise ValueError("unresolved ORIGIN placeholders: " + ", ".join(unresolved))
    if (destination / REVISION_FILE).read_text(encoding="utf-8") != revision + "\n":
        raise ValueError("release revision marker does not match requested revision")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path,
                        help="new, empty directory to populate")
    parser.add_argument("--origin", help=f"absolute deployment origin (defaults to PUBLIC_ORIGIN or {DEFAULT_ORIGIN})")
    parser.add_argument("--revision", required=True,
                        help="opaque deployed revision written to release-revision.txt")
    args = parser.parse_args()
    origin = (args.origin or os.environ.get("PUBLIC_ORIGIN") or DEFAULT_ORIGIN).rstrip("/")
    if not origin.startswith(("https://", "http://")):
        raise ValueError("origin must be an absolute http(s) URL")
    revision = args.revision.strip()
    if not revision or "\n" in revision or "\r" in revision:
        raise ValueError("revision must be one non-empty line")
    destination = args.destination.resolve()
    if destination == ROOT or ROOT in destination.parents:
        raise ValueError("destination must be outside the repository")
    if destination.exists() and any(destination.iterdir()):
        raise ValueError(f"destination is not empty: {destination}")
    destination.mkdir(parents=True, exist_ok=True)

    styles = verify_runtime_release(ROOT)
    config = json.loads(MANIFEST.read_text(encoding="utf-8"))
    copied = selected_files(config, styles)
    validate_placeholder_declaration(copied)
    for source, relative in copied:
        target = destination / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        data = source.read_bytes()
        if relative.as_posix() in PLACEHOLDER_FILES:
            data = data.replace(b"ORIGIN", origin.encode("utf-8"))
            if relative.as_posix() == "index.html":
                data = version_runtime_entry(data, ROOT / "runtime-release.js")
        elif relative.as_posix() in DECK_PLACEHOLDER_FILES:
            data = data.replace(b"__OG_IMAGE_URL__", f"{origin}/deck/angel/mycelial-og.jpg".encode("utf-8"))
        target.write_bytes(data)
        shutil.copystat(source, target)
    (destination / REVISION_FILE).write_text(revision + "\n", encoding="utf-8")
    verify(destination, config, copied, origin, revision)
    print(f"public artifact: {len(copied)} files copied to {destination}")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (OSError, ValueError, json.JSONDecodeError) as error:
        print(f"package-public: {error}", file=sys.stderr)
        raise SystemExit(1)
