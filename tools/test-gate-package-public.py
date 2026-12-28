#!/usr/bin/env python3
"""Regression coverage for tools/package-public.py's declared-placeholder
ORIGIN substitution (R4).

Before this suite, package-public.py had no dedicated test at all: its only
"coverage" was its own verify(), which computed its expectation with the
identical broad byte-replace the copy loop used -- so the packager's defect
(every one of the ~224 selected files byte-replaced for the literal token
`ORIGIN`, not just the five files DEPLOY.md's "Artifact-only origin
substitution" section declares) was invisible to `npm run check`. The gate
defined the corruption as expected, rather than catching it. Five shipped
comments (each spelling "ORIGINAL ...") were mangled into
"https://www.banodoco.aiAL ..." in every production deploy, silently, with
nothing red.

This suite is that first coverage. It proves, independent of the production
manifest:
  - a declared placeholder file (PLACEHOLDER_FILES) gets its ORIGIN token
    substituted and none survives afterward;
  - a file that merely contains the substring "ORIGIN" as part of other text
    (the "ORIGINAL" comment class) ships byte-identical to source;
  - verify() actively rejects the pre-fix behaviour (a negative case that
    reproduces the old broad replace and confirms the current verify()
    refuses the corrupted artifact it produces), so the fix is enforced, not
    just exercised on the happy path;
  - validate_placeholder_declaration() fails closed when a declared
    placeholder file is missing from the manifest's selection (e.g. a
    rename), rather than silently shipping it unsubstituted.

tools/package-public.py has a hyphen in its name, so it is loaded via
importlib.util.spec_from_file_location rather than a bare import (the
pattern tools/test_capture_check.py already uses for the same reason).
Its `if __name__ == "__main__":` guard means importing it never touches the
filesystem beyond executing module-level definitions.

All fixtures live in temp directories only (tempfile.mkdtemp, removed on
exit via addCleanup) -- the convention tools/test_capture_check.py already
uses. Nothing here reads or writes this repository's real
deploy/public-files.json, its real source tree, or anywhere else in the
checkout; the end-to-end tests copy package-public.py into a throwaway
fixture "repository" so `ROOT`/`MANIFEST`, which package-public.py resolves
from `__file__`, point at the fixture rather than the real repo.

Usage: python3 tools/test-gate-package-public.py
"""

import importlib.util
import json
import hashlib
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = os.path.dirname(os.path.abspath(__file__))
PACKAGE_PUBLIC_PY = os.path.join(HERE, "package-public.py")

# A comment string in the shape of the five real files DEPLOY.md's
# substitution section does not cover: a wording choice that happens to
# spell "ORIGINAL", not the ORIGIN placeholder itself.
COMMENT_TEXT = (
    "// same-name registration IN ITS ORIGINAL Map slot, so re-parking\n"
    "// keeps this callback discoverable under the name it was added with.\n"
)


def load_package_public():
    spec = importlib.util.spec_from_file_location(
        "package_public_under_test", PACKAGE_PUBLIC_PY)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)  # safe: main() is import-guarded, no I/O here
    return mod


class DeclaredPlaceholderUnitTests(unittest.TestCase):
    """Exercises verify() and validate_placeholder_declaration() directly
    against synthetic fixtures. Neither function reads the module's
    ROOT/MANIFEST globals, so these need no fixture "repository" -- just
    temp-dir source files and a temp-dir destination."""

    def setUp(self):
        self.mod = load_package_public()
        self.source_dir = Path(tempfile.mkdtemp(prefix="pkgpub-src-"))
        self.dest_dir = Path(tempfile.mkdtemp(prefix="pkgpub-dest-"))
        self.addCleanup(shutil.rmtree, self.source_dir, ignore_errors=True)
        self.addCleanup(shutil.rmtree, self.dest_dir, ignore_errors=True)

        # One declared placeholder file with a real ORIGIN token...
        self.placeholder_source = self.source_dir / "index.html"
        self.placeholder_source.write_text(
            '<link rel="canonical" href="ORIGIN/">\n', encoding="utf-8"
        )
        # ...and one non-declared JS file whose comment happens to spell
        # "ORIGINAL" -- the exact corruption class the five shipped files
        # named in the R4 task exhibit today.
        self.comment_source = self.source_dir / "journey" / "journey.js"
        self.comment_source.parent.mkdir(parents=True, exist_ok=True)
        self.comment_source.write_text(COMMENT_TEXT, encoding="utf-8")

        self.copied = [
            (self.placeholder_source, Path("index.html")),
            (self.comment_source, Path("journey/journey.js")),
        ]
        self.origin = "https://www.example-origin.test"
        self.revision = "deadbeef"
        self.config = {
            "required": ["index.html", "journey/journey.js"],
            "forbidden": [],
        }

    def _write_correct_artifact(self):
        """Reproduce the fixed copy loop from package-public.py's main():
        substitute only PLACEHOLDER_FILES, ship everything else untouched."""
        for source, relative in self.copied:
            target = self.dest_dir / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            data = source.read_bytes()
            if relative.as_posix() in self.mod.PLACEHOLDER_FILES:
                data = data.replace(b"ORIGIN", self.origin.encode("utf-8"))
            target.write_bytes(data)
        (self.dest_dir / self.mod.REVISION_FILE).write_text(
            self.revision + "\n", encoding="utf-8"
        )

    def test_declared_placeholder_file_is_substituted(self):
        self._write_correct_artifact()
        out = (self.dest_dir / "index.html").read_bytes()
        self.assertIn(self.origin.encode("utf-8"), out)
        self.assertNotIn(b"ORIGIN", out)

    def test_non_declared_file_is_byte_identical(self):
        self._write_correct_artifact()
        out = (self.dest_dir / "journey" / "journey.js").read_bytes()
        self.assertEqual(out, self.comment_source.read_bytes())
        # Unmangled: still spells ORIGINAL, never <origin>AL.
        self.assertIn(b"ORIGINAL", out)

    def test_verify_passes_the_correctly_built_artifact(self):
        self._write_correct_artifact()
        self.mod.verify(self.dest_dir, self.config, self.copied, self.origin, self.revision)

    def test_verify_rejects_old_broad_replace_corruption(self):
        """Negative case: reproduce the pre-R4 behaviour (every selected
        file byte-replaced for ORIGIN, not just the declared five) and
        confirm today's verify() refuses the artifact it produces -- proving
        the fix is actively enforced by the gate, not merely exercised on
        the happy path."""
        for source, relative in self.copied:
            target = self.dest_dir / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            # THE OLD BEHAVIOUR: broad, unconditional replace on every file.
            target.write_bytes(
                source.read_bytes().replace(b"ORIGIN", self.origin.encode("utf-8"))
            )
        (self.dest_dir / self.mod.REVISION_FILE).write_text(
            self.revision + "\n", encoding="utf-8"
        )

        corrupted = (self.dest_dir / "journey" / "journey.js").read_bytes()
        # Confirm the corruption this reproduces is real before asserting
        # verify() catches it.
        self.assertNotIn(b"ORIGINAL", corrupted)
        self.assertIn(self.origin.encode("utf-8") + b"AL", corrupted)

        with self.assertRaises(ValueError) as ctx:
            self.mod.verify(self.dest_dir, self.config, self.copied, self.origin, self.revision)
        message = str(ctx.exception)
        self.assertIn("differ from substituted sources", message)
        self.assertIn("journey/journey.js", message)

    def test_no_origin_placeholder_survives_declared_files(self):
        self._write_correct_artifact()
        for relative in self.mod.PLACEHOLDER_FILES:
            candidate = self.dest_dir / relative
            if candidate.is_file():
                self.assertNotIn(b"ORIGIN", candidate.read_bytes())

    def test_validate_placeholder_declaration_accepts_full_selection(self):
        # validate_placeholder_declaration only checks the *set* of relative
        # paths selected, never file contents, so reusing one source file
        # for all five declared names is fine here.
        full_selection = [
            (self.placeholder_source, Path(name))
            for name in sorted(self.mod.PLACEHOLDER_FILES)
        ]
        self.mod.validate_placeholder_declaration(full_selection)  # must not raise

    def test_validate_placeholder_declaration_fails_closed_on_rename(self):
        """If deploy/public-files.json renamed 404.html to something else,
        the packager must refuse to build rather than silently shipping the
        renamed file with an unresolved ORIGIN placeholder."""
        renamed_selection = [
            (self.placeholder_source, Path(name))
            for name in sorted(self.mod.PLACEHOLDER_FILES)
            if name != "404.html"
        ]
        renamed_selection.append((self.placeholder_source, Path("error.html")))
        with self.assertRaises(ValueError) as ctx:
            self.mod.validate_placeholder_declaration(renamed_selection)
        self.assertIn("404.html", str(ctx.exception))


class PackagePublicEndToEndTests(unittest.TestCase):
    """Runs package-public.py as a real subprocess -- exactly how
    Dockerfile and tools/check.sh invoke it -- against a throwaway
    fixture repository copied into a temp dir. Never touches the real
    deploy/public-files.json or this repository's own working tree."""

    def setUp(self):
        self.fixture_root = Path(tempfile.mkdtemp(prefix="pkgpub-fixture-"))
        self.addCleanup(shutil.rmtree, self.fixture_root, ignore_errors=True)
        self.out_dir = Path(tempfile.mkdtemp(prefix="pkgpub-out-"))
        self.addCleanup(shutil.rmtree, self.out_dir, ignore_errors=True)
        # package-public.py requires its destination to not yet exist (or be
        # empty); mkdtemp already created it non-empty-capable, so remove it
        # and let the script recreate it, matching its own precondition.
        self.out_dir.rmdir()

        tools_dir = self.fixture_root / "tools"
        tools_dir.mkdir(parents=True)
        shutil.copy(PACKAGE_PUBLIC_PY, tools_dir / "package-public.py")

        deploy_dir = self.fixture_root / "deploy"
        deploy_dir.mkdir(parents=True)
        # All five declared placeholder paths must be present so
        # validate_placeholder_declaration() (a hard-coded invariant, not
        # config-driven) does not refuse the fixture itself -- plus one
        # non-declared comment file, the corruption-class fixture.
        manifest = {
            "compactStyles": ["hero.css"],
            "files": [
                "hero.css",
                "404.html",
                "index.html",
                "ownership/index.html",
                "sitemap.xml",
                "static/index.html",
                "journey/journey.js",
                "main.js",
                "runtime-release.js",
            ],
            "trees": [{"path": "runtime", "include": ["*.js", "*.json", "*.jpg", "*.bin"]}],
            "required": [
                "404.html",
                "index.html",
                "ownership/index.html",
                "sitemap.xml",
                "static/index.html",
                "journey/journey.js",
            ],
            "forbidden": [],
        }
        (deploy_dir / "public-files.json").write_text(
            json.dumps(manifest), encoding="utf-8"
        )

        for relative in ("404.html", "index.html", "ownership/index.html",
                          "sitemap.xml", "static/index.html"):
            path = self.fixture_root / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text('<link rel="canonical" href="ORIGIN/">\n', encoding="utf-8")
        with (self.fixture_root / "index.html").open("a", encoding="utf-8") as home:
            home.write('<link rel="preload" href="./runtime-release.js" as="script">\n'
                       '<script src="./runtime-release.js"></script>\n')

        journey_dir = self.fixture_root / "journey"
        journey_dir.mkdir(parents=True, exist_ok=True)
        (journey_dir / "journey.js").write_text(COMMENT_TEXT, encoding="utf-8")
        (self.fixture_root / "main.js").write_text("export const fixture = 1;\n", encoding="utf-8")
        entries = []
        digest = hashlib.sha256()
        sources = hashlib.sha256()
        for name in ("journey/journey.js", "main.js"):
            data = (self.fixture_root / name).read_bytes()
            sources.update(name.encode() + b"\0" + hashlib.sha256(data).hexdigest().encode() + b"\n")
            checksum = hashlib.sha256(data.replace(b" = ", b"=")).hexdigest()
            entries.append({"path": name, "sha256": checksum})
            digest.update(name.encode() + b"\0" + checksum.encode() + b"\n")
        release_hash = digest.hexdigest()
        release = self.fixture_root / "runtime" / release_hash
        for entry in entries:
            path = release / entry["path"]
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes((self.fixture_root / entry["path"]).read_bytes().replace(b" = ", b"="))
        (release / "manifest.json").write_text(json.dumps({"version": 1, "hash": release_hash, "files": entries}), encoding="utf-8")
        (self.fixture_root / "runtime-release.js").write_text(f'const base = "./runtime/{release_hash}/";\n', encoding="utf-8")

        compact = deploy_dir / "compact"
        compact.mkdir()
        source_css = b"/* omitted */ body { color: red; }"
        self.compact_css = b"body{color:red}"
        (self.fixture_root / "hero.css").write_bytes(source_css)
        (compact / "hero.css").write_bytes(self.compact_css)
        metadata = {
            "version": 1, "hash": release_hash, "sourceHash": sources.hexdigest(),
            "styles": {"hero.css": {
                "sourceSha256": hashlib.sha256(source_css).hexdigest(),
                "sha256": hashlib.sha256(self.compact_css).hexdigest(),
            }},
        }
        (compact / "manifest.json").write_text(json.dumps(metadata), encoding="utf-8")

    def _run(self, origin="https://example.test", revision="cafef00d", env=None):
        return subprocess.run(
            [sys.executable, str(self.fixture_root / "tools" / "package-public.py"),
             str(self.out_dir), "--origin", origin, "--revision", revision],
            cwd=str(self.fixture_root), capture_output=True, text=True, timeout=30, env=env,
        )

    def _add_packed_release(self, geometry=b"\x00\xff"):
        """Keep the original legacy snapshot alongside a current release with packs."""
        root = self.fixture_root
        groups = {
            "three": {"vendor/three/three.module.js": b"export const three = 1;",
                      "vendor/three/addons/loaders/File.js": b"export const addon = 2;"},
            "geom": {"static/geom/manifest.json": b'{"chapters":{"one":{"file":"one.bin"}}}',
                     "static/geom/one.bin": geometry},
            "portraits": {"assets/contributor-portraits/profile-sprite.jpg": b"sprite"},
        }

        def checksum(data):
            return hashlib.sha256(data).hexdigest()

        def fingerprint(records):
            return checksum(b"".join(f"{name}\0{digest}\n".encode() for name, digest in records))

        def snapshot(parent, files, assets=None):
            records = [(name, checksum(data)) for name, data in files.items()]
            refs = [(f"@assets/{group}", key) for group, key in (assets or {}).items()]
            key = fingerprint(records + refs)
            manifest = {"version": 1, "hash": key, "files": []}
            if assets:
                manifest["assets"] = assets
            for name, digest in records:
                target = parent / key / name
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(files[name])
                entry = {"path": name, "sha256": digest}
                if not assets:
                    entry["bytes"] = len(files[name])
                manifest["files"].append(entry)
            (parent / key / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
            return key

        sources = {"main.js": (root / "main.js").read_bytes()}
        packs = {}
        for group, files in groups.items():
            for name, data in files.items():
                target = root / name
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(data)
                sources[name] = data
            packs[group] = snapshot(root / "runtime/assets", dict(sorted(files.items())))
        current = snapshot(root / "runtime", {
            "main.js": b"export const fixture=1;",
            "_build/shared/ABC123.js": b"// generated",
        }, packs)
        (root / "runtime-release.js").write_text(f'const base = "./runtime/{current}/";\n', encoding="utf-8")
        compact = root / "deploy/compact/manifest.json"
        metadata = json.loads(compact.read_text(encoding="utf-8"))
        metadata["hash"] = current
        metadata["sourceHash"] = fingerprint((name, checksum(sources[name])) for name in sorted(sources))
        compact.write_text(json.dumps(metadata), encoding="utf-8")
        return root / "runtime" / current, root / "runtime/assets" / packs["geom"]

    def test_packed_and_legacy_snapshots_ship_together(self):
        # Two releases share Three and portraits but pin different geometry.
        self._add_packed_release(geometry=b"old")
        self._add_packed_release()
        proc = self._run()
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        for source in (self.fixture_root / "runtime").rglob("*"):
            if source.is_file():
                shipped = self.out_dir / source.relative_to(self.fixture_root)
                self.assertEqual(source.read_bytes(), shipped.read_bytes())

    def test_packs_reject_tampering_and_stale_sources(self):
        release, geom = self._add_packed_release()
        manifest = json.loads((geom / "manifest.json").read_text())
        manifest["files"][0]["bytes"] += 1
        snapshot = json.loads((release / "manifest.json").read_text())
        snapshot["assets"]["geom"] = "0" * 64
        cases = [
            (geom / "static/geom/one.bin", b"xx", "modified immutable"),
            (geom / "manifest.json", json.dumps(manifest).encode(), "modified immutable"),
            (geom / "extra.bin", b"extra", "unexpected runtime file"),
            (release / "manifest.json", json.dumps(snapshot).encode(), "hash mismatch"),
            (self.fixture_root / "static/geom/one.bin", b"xx", "stale"),
            (self.fixture_root / "vendor/three/addons/new.js", b"// new addon", "stale"),
        ]
        for path, data, error in cases:
            with self.subTest(path=path):
                original = path.read_bytes() if path.exists() else None
                path.write_bytes(data)
                proc = self._run()
                if original is None:
                    path.unlink()
                else:
                    path.write_bytes(original)
                self.assertNotEqual(proc.returncode, 0)
                self.assertIn(error, proc.stderr)

    def test_missing_pack_is_rejected(self):
        _, geom = self._add_packed_release()
        shutil.rmtree(geom)
        proc = self._run()
        self.assertNotEqual(proc.returncode, 0)
        self.assertIn("missing runtime asset pack", proc.stderr)

    def test_orphan_pack_is_rejected(self):
        older, _ = self._add_packed_release(geometry=b"old")
        self._add_packed_release()
        shutil.rmtree(older)
        proc = self._run()
        self.assertNotEqual(proc.returncode, 0)
        self.assertIn("unreferenced runtime asset pack", proc.stderr)

    def test_public_selection_cannot_skip_packed_bins(self):
        self._add_packed_release()
        config = self.fixture_root / "deploy/public-files.json"
        data = json.loads(config.read_text())
        data["trees"][0]["include"].remove("*.bin")
        config.write_text(json.dumps(data))
        proc = self._run()
        self.assertNotEqual(proc.returncode, 0)
        self.assertIn("runtime asset omitted", proc.stderr)

    def test_empty_build_origin_uses_public_default(self):
        proc = self._run(origin="", env={**os.environ, "PUBLIC_ORIGIN": ""})
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertIn(b"https://mycelial.works", (self.out_dir / "index.html").read_bytes())

    def test_end_to_end_declared_files_substituted_verify_passes(self):
        proc = self._run()
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        for relative in ("404.html", "index.html", "ownership/index.html",
                          "sitemap.xml", "static/index.html"):
            out = (self.out_dir / relative).read_bytes()
            self.assertIn(b"https://example.test", out, relative)
            self.assertNotIn(b"ORIGIN", out, relative)

    def test_runtime_preload_and_script_follow_bootstrap_bytes(self):
        source = (self.fixture_root / "index.html").read_bytes()
        entry = self.fixture_root / "runtime-release.js"
        for change in (b"", b"// next build\n"):
            entry.write_bytes(entry.read_bytes() + change)
            proc = self._run()
            self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
            version = hashlib.sha256(entry.read_bytes()).hexdigest()[:16]
            html = (self.out_dir / "index.html").read_text()
            url = f'./runtime-release.js?v={version}'
            self.assertIn(f'href="{url}"', html)
            self.assertIn(f'src="{url}"', html)
            self.assertEqual((self.fixture_root / "index.html").read_bytes(), source)
            shutil.rmtree(self.out_dir)

    def test_compact_css_keeps_its_url(self):
        proc = self._run()
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertEqual((self.out_dir / "hero.css").read_bytes(), self.compact_css)
        self.assertFalse((self.out_dir / "deploy").exists())

    def test_compact_checks_stale_inputs_and_outputs(self):
        for relative in ("hero.css", "deploy/compact/hero.css", "main.js"):
            with self.subTest(relative=relative):
                path = self.fixture_root / relative
                original = path.read_bytes()
                path.write_bytes(original + b"/* changed */")
                proc = self._run()
                self.assertNotEqual(proc.returncode, 0)
                self.assertIn("stale", proc.stderr)
                path.write_bytes(original)

    def test_end_to_end_comment_file_untouched(self):
        proc = self._run()
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        out = (self.out_dir / "journey" / "journey.js").read_bytes()
        self.assertEqual(out, (self.fixture_root / "journey" / "journey.js").read_bytes())
        self.assertIn(b"ORIGINAL", out)


if __name__ == "__main__":
    unittest.main()
