#!/usr/bin/env python3
"""Prepare a commit-stamped, cache-safe GitHub Pages artifact for Velscour PC."""

from __future__ import annotations

import re
import shutil
import sys
import posixpath
from urllib.parse import unquote, urlsplit
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
VERSION = "0.1.8"
STAMPED_SUFFIXES = {".js", ".mjs", ".html", ".css"}
ASSET_EXTENSIONS = (
    "m?js|css|html|webp|png|jpe?g|gif|svg|mp3|ogg|wav|mp4|webm|json|atlas|bin|glb|gltf|woff2?"
)
LOCAL_REFERENCE = re.compile(
    rf"(?P<quote>[\"'`])(?P<url>(?:\.{1,2}/)*(?:assets|vendor|css)/[^\"'`\r\n]*?\.(?:{ASSET_EXTENSIONS}))(?P=quote)",
    re.IGNORECASE,
)
RELATIVE_MODULE = re.compile(
    r"(?P<quote>[\"'`])(?P<url>(?:\.{1,2}/)[^\"'`\r\n]*?\.m?js)(?P=quote)"
)
THREE_ADDON_MODULE = re.compile(
    r"(?P<quote>[\"'`])(?P<url>three/addons/[^\"'`\r\n]*?\.m?js)(?P=quote)"
)
CSS_URL = re.compile(r"url\(\s*(?P<quote>[\"']?)(?P<url>[^\"')]+)(?P=quote)\s*\)", re.IGNORECASE)
FLEET_BLOCK = re.compile(r"export\s+const\s+FLEET\s*=\s*\{(?P<body>.*?)\n\};", re.DOTALL)
MOD_URL_BLOCK = re.compile(r"(?:export\s+)?const\s+RUNTIME_MODULE_URLS\s*=\s*\{(?P<body>.*?)\};", re.DOTALL)
FLEET_MODULE_ID = re.compile(r"\[\s*['\"](?P<module>(?:sea|airship)[A-Za-z0-9_]+)['\"]\s*,")
CORE_MODULE_LIST = re.compile(r"SEA3D_CORE_MODULE_IDS\s*=\s*\[(?P<body>.*?)\]", re.DOTALL)
CORE_MODULE_ID = re.compile(r"['\"](?P<module>(?:sea|airship)[A-Za-z0-9_]+)['\"]")
MOD_URL_ENTRY = re.compile(r"(?P<module>(?:sea|airship)[A-Za-z0-9_]+)\s*:\s*['\"](?P<url>[^'\"]+\.m?js)(?:\?[^'\"]*)?['\"]")
AIRSHIP_TEXTURES = re.compile(r"export\s+const\s+TEX\s*=\s*\{(?P<body>.*?)\n\};", re.DOTALL)
AIRSHIP_TEXTURE_ENTRY = re.compile(r"\b\w+\s*:\s*['\"](?P<path>[^'\"]+)['\"]")
DYNAMIC_IMPORT = re.compile(r"\bimport\s*\(\s*(['\"])(?P<url>[^'\"\r\n]+)\1\s*\)")
STATIC_IMPORT = re.compile(r"\b(?:import|export)\s+[^;'\"]*?\s+from\s+(['\"])(?P<url>[^'\"\r\n]+)\1")


def validate_runtime_module_graph(source_root: Path, deployed_root: Path) -> None:
    """Fail the Pages build if a dynamic fleet module or one of its local imports is missing."""
    game_module = source_root / "src/gfx/seabattle3d.js"
    text = game_module.read_text(encoding="utf-8")
    fleet = FLEET_BLOCK.search(text)
    core_modules = CORE_MODULE_LIST.search(text)
    mod_urls = MOD_URL_BLOCK.search(text)
    if not fleet or not core_modules or not mod_urls:
        raise SystemExit("Could not audit the Pirate Seas fleet's runtime module registry")
    required = set(FLEET_MODULE_ID.findall(fleet.group("body"))) | set(CORE_MODULE_ID.findall(core_modules.group("body")))
    mapped = {match.group("module"): match.group("url") for match in MOD_URL_ENTRY.finditer(mod_urls.group("body"))}
    missing_mappings = sorted(required - mapped.keys())
    if missing_mappings:
        raise SystemExit(f"Pirate Seas fleet modules lack runtime URLs: {', '.join(missing_mappings)}")

    queue: list[Path] = []
    for module_id in sorted(required):
        url = mapped[module_id].split("?", 1)[0].split("#", 1)[0]
        source_path = (game_module.parent / url).resolve()
        try:
            relative = source_path.relative_to(source_root.resolve())
        except ValueError as error:
            raise SystemExit(f"Pirate Seas module escapes the repository: {module_id} -> {url}") from error
        if not source_path.is_file():
            raise SystemExit(f"Pirate Seas runtime module is missing from source: {relative.as_posix()}")
        if not (deployed_root / relative).is_file():
            raise SystemExit(f"Pirate Seas runtime module is missing from the Pages artifact: {relative.as_posix()}")
        queue.append(source_path)

    checked: set[Path] = set()
    while queue:
        module = queue.pop()
        if module in checked:
            continue
        checked.add(module)
        module_text = module.read_text(encoding="utf-8")
        references = [match.group("url") for pattern in (STATIC_IMPORT, DYNAMIC_IMPORT) for match in pattern.finditer(module_text)]
        for reference in references:
            if not reference.startswith(("./", "../")):
                continue  # package imports (e.g. three) are validated by the project's import map.
            reference_path = reference.split("?", 1)[0].split("#", 1)[0]
            dependency = (module.parent / reference_path).resolve()
            try:
                relative = dependency.relative_to(source_root.resolve())
            except ValueError as error:
                raise SystemExit(f"Runtime import escapes the repository: {module.relative_to(source_root)} -> {reference}") from error
            if not dependency.is_file():
                raise SystemExit(f"Runtime module dependency is missing from source: {relative.as_posix()} (from {module.relative_to(source_root)})")
            if not (deployed_root / relative).is_file():
                raise SystemExit(f"Runtime module dependency is missing from the Pages artifact: {relative.as_posix()} (from {module.relative_to(source_root)})")
            queue.append(dependency)

    # Pirate Seas shares the airship material pack. TextureLoader requests these names at runtime.
    airship_art = source_root / "tools/airship3d.js"
    art_text = airship_art.read_text(encoding="utf-8")
    texture_block = AIRSHIP_TEXTURES.search(art_text)
    if not texture_block:
        raise SystemExit("Could not audit Pirate Seas airship texture registrations")
    texture_paths = {f"assets/source/airship/textures/{match.group('path')}.png" for match in AIRSHIP_TEXTURE_ENTRY.finditer(texture_block.group("body"))}
    if not texture_paths:
        raise SystemExit("Pirate Seas runtime texture registry is empty")
    for texture_path in sorted(texture_paths):
        if not (source_root / texture_path).is_file():
            raise SystemExit(f"Pirate Seas runtime texture is missing from source: {texture_path}")
        if not (deployed_root / texture_path).is_file():
            raise SystemExit(f"Pirate Seas runtime texture is missing from the Pages artifact: {texture_path}")


def validate_deployed_module_references(deployed_root: Path) -> None:
    """Check literal relative JS imports across the published graph, including exact path casing."""
    root = deployed_root.resolve()
    modules = [path for path in root.rglob("*") if path.is_file() and path.suffix.lower() in {".js", ".mjs"}]
    for module in modules:
        text = module.read_text(encoding="utf-8")
        references = [match.group("url") for pattern in (STATIC_IMPORT, DYNAMIC_IMPORT) for match in pattern.finditer(text)]
        for reference in references:
            if reference.startswith(("./", "../")):
                relative_url = posixpath.normpath(posixpath.join(module.parent.relative_to(root).as_posix(), unquote(urlsplit(reference).path)))
            elif reference.startswith("/"):
                relative_url = posixpath.normpath(unquote(urlsplit(reference).path).lstrip("/"))
            else:
                continue  # bare package or remote imports are resolved by import maps / the network.
            if relative_url == ".." or relative_url.startswith("../"):
                raise SystemExit(f"Published module reference escapes the Pages root: {module.relative_to(root)} -> {reference}")
            expected = Path(*relative_url.split("/"))
            actual = root
            for part in expected.parts:
                try:
                    names = {entry.name for entry in actual.iterdir()}
                except OSError:
                    names = set()
                if part not in names:
                    raise SystemExit(f"Published module reference is missing or case-mismatched: {expected.as_posix()} (from {module.relative_to(root)} via {reference})")
                actual = actual / part
            if not actual.is_file():
                raise SystemExit(f"Published module reference is not a file: {expected.as_posix()} (from {module.relative_to(root)})")


def deployment_ignore(directory: str, names: list[str]) -> set[str]:
    """Exclude development/source material while retaining runtime assets.

    Keep source texture directories that are loaded directly by the optional
    3D airship/castle scenes. The original art packs and generator outputs are
    in git for maintainers, but are not requested by the browser game.
    """
    base = Path(directory).resolve()
    relative = base.relative_to(ROOT)
    ignored = {
        ".git", ".github", "node_modules", "__pycache__", ".pytest_cache", "artifacts",
        "_site", "docs", "source_art", "reference_sheets", "qa",
        "template", "SHA256SUMS.txt", "e2e", "test-results", "playwright-report", "package.json", "package-lock.json",
        "playwright.config.mjs", "playwright.production.config.mjs", "playwright.live.config.mjs",
    }
    excluded = {name for name in names if name in ignored}

    # Scene modules in tools/ are imported by the game at runtime. Keep every
    # entry referenced by the Pirate Seas fleet registry; omit tests and authoring utilities.
    if relative == Path("tools"):
        runtime_modules = {
            "sea3d.js", "seaship3d.js", "seaship3d_dawnwake.js",
            "seaship3d_small.js", "seaship3d_brig.js", "seaship3d_galleon.js",
            "seaship3d_dreadnought.js", "seaship3d_carrier.js", "seaship3d_jets.js",
            "seaship3d_lightship.js", "seaship3d_tender.js", "seaship3d_props.js",
            "airship3d.js", "airship3d_ironclad.js", "airship3d_skiffs.js",
        }
        excluded.update(name for name in names if name not in runtime_modules)
    elif relative != Path(".") and "tools" in names:
        excluded.add("tools")

    if relative == Path("assets"):
        excluded.add("FinalClasses")
    elif relative == Path("assets/equipment/generated"):
        # Preserve 3x3 source sheets for maintainers without shipping the much
        # larger authoring originals to the browser game.
        excluded.add("sources")
    elif relative == Path("assets/source"):
        excluded.update(name for name in names if name not in {"airship", "castle3d"})
    elif relative == Path("assets/source/airship"):
        excluded.update(name for name in names if name != "textures")
    elif relative == Path("assets/source/castle3d"):
        excluded.update(name for name in names if name != "tex")
    elif relative == Path("assets/ui/endgame-awards"):
        # The combined atlas is retained in the repository for artwork edits;
        # gameplay loads only the 283 separately validated, lossless icons.
        excluded.add("sheets")
    elif relative == Path("assets/ui/potions"):
        # Keep high-resolution generation sheets as source material; only compact
        # extracted rank icons are needed by the browser build.
        excluded.add("sheets")
    elif relative == Path("assets/ui/orbs"):
        # Preserve source sheets in git without shipping authoring originals.
        excluded.add("sheets")

    # Project notes and local helper scripts are not part of the game UI.
    for name in names:
        path = base / name
        if path.is_file() and path.suffix.lower() in {".md", ".cmd", ".rules"}:
            excluded.add(name)
    return excluded


def add_build_query(url: str, build_id: str) -> str:
    if not url or url.startswith(("data:", "blob:", "http:", "https:", "//", "#")):
        return url
    if re.search(r"(?:[?&])(?:v|build)=", url):
        return url
    clean, marker, fragment = url.partition("#")
    separator = "&" if "?" in clean else "?"
    result = f"{clean}{separator}v={build_id}"
    return f"{result}#{fragment}" if marker else result


def rewrite_text(path: Path, build_id: str) -> int:
    text = path.read_text(encoding="utf-8")
    count = 0

    def replace(match: re.Match[str]) -> str:
        nonlocal count
        url = match.group("url")
        revised = add_build_query(url, build_id)
        if revised != url:
            count += 1
        return f"{match.group('quote')}{revised}{match.group('quote')}"

    # Version every relative ESM import in the graph, plus literal local resource
    # references in scripts, HTML, and stylesheets. This defeats old HTTP cache
    # entries after an update without touching browser storage.
    text = RELATIVE_MODULE.sub(replace, text)
    text = THREE_ADDON_MODULE.sub(replace, text)
    text = LOCAL_REFERENCE.sub(replace, text)

    if path.suffix.lower() == ".css":
        def replace_css(match: re.Match[str]) -> str:
            nonlocal count
            url = match.group("url").strip()
            revised = add_build_query(url, build_id)
            if revised != url:
                count += 1
            quote = match.group("quote")
            return f"url({quote}{revised}{quote})"

        text = CSS_URL.sub(replace_css, text)

    if path.name == "index.html":
        text = text.replace("__VELSCOUR_BUILD_ID__", build_id)
        text = text.replace("VELSCOUR_GIT_COMMIT_PLACEHOLDER", build_id.removeprefix("pages-"))

    if path.as_posix().endswith("src/data/build-version.js"):
        text = re.sub(
            r"export\s+const\s+GAME_BUILD_ID\s*=\s*(['\"]).*?\1\s*;",
            f"export const GAME_BUILD_ID = '{build_id}';",
            text,
        )
        text = re.sub(
            r"export\s+const\s+GAME_GIT_COMMIT\s*=\s*(['\"]).*?\1\s*;",
            f"export const GAME_GIT_COMMIT = '{build_id.removeprefix('pages-')}';",
            text,
        )

    path.write_text(text, encoding="utf-8", newline="")
    return count


def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit("usage: pages_build.py OUTPUT_DIR FULL_GIT_COMMIT_SHA")
    output = Path(sys.argv[1]).resolve()
    commit = sys.argv[2].strip().lower()
    if not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise SystemExit("Expected a full 40-character Git commit SHA")
    if output == ROOT or ROOT in output.parents:
        raise SystemExit("Output directory must not be inside the source tree")

    if output.exists():
        shutil.rmtree(output)
    shutil.copytree(
        ROOT,
        output,
        ignore=deployment_ignore,
    )
    build_id = f"pages-{commit}"
    updated = 0
    for path in output.rglob("*"):
        if path.is_file() and path.suffix.lower() in STAMPED_SUFFIXES:
            updated += rewrite_text(path, build_id)
    validate_runtime_module_graph(ROOT, output)
    validate_deployed_module_references(output)
    version_file = output / "src/data/build-version.js"
    version_text = version_file.read_text(encoding="utf-8")
    if f"GAME_BUILD_ID = '{build_id}'" not in version_text:
        raise SystemExit("Could not stamp the build identity into the published version module")
    print(f"Prepared Pages build {VERSION} / {build_id}; versioned {updated} local references.")


if __name__ == "__main__":
    main()
