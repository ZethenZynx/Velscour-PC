import importlib.util
import tempfile
import unittest
from pathlib import Path


BUILD_SCRIPT = Path(__file__).resolve().parents[1] / "pages_build.py"
spec = importlib.util.spec_from_file_location("pages_build", BUILD_SCRIPT)
pages_build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pages_build)


class PagesBuildStampingTests(unittest.TestCase):
    def test_mjs_files_and_their_relative_imports_are_stamped(self):
        build_id = "pages-0123456789abcdef"
        self.assertIn(".mjs", pages_build.STAMPED_SUFFIXES)
        with tempfile.TemporaryDirectory() as temp_dir:
            module = Path(temp_dir) / "healthbar-settings.mjs"
            module.write_text(
                "import { UI } from './ui.js';\n"
                "import { G } from '../state.js';\n",
                encoding="utf-8",
            )

            changed = pages_build.rewrite_text(module, build_id)

            self.assertEqual(changed, 2)
            rewritten = module.read_text(encoding="utf-8")
            self.assertIn("'./ui.js?v=pages-0123456789abcdef'", rewritten)
            self.assertIn("'../state.js?v=pages-0123456789abcdef'", rewritten)

    def test_deployment_excludes_maintainer_material_but_keeps_runtime_textures(self):
        root = pages_build.ROOT

        self.assertNotIn("tools", pages_build.deployment_ignore(str(root), ["tools", "index.html"]))
        self.assertTrue(
            {
                "package.json", "package-lock.json", "e2e", "test-results", "playwright-report",
                "playwright.config.mjs", "playwright.production.config.mjs", "playwright.live.config.mjs",
            }
            <= pages_build.deployment_ignore(
                str(root), [
                    "package.json", "package-lock.json", "e2e", "test-results", "playwright-report",
                    "playwright.config.mjs", "playwright.production.config.mjs", "playwright.live.config.mjs",
                ]
            )
        )
        self.assertEqual(
            pages_build.deployment_ignore(
                str(root / "tools"), ["sea3d.js", "airship3d.js", "tests", "pages_build.py"]
            ),
            {"tests", "pages_build.py"},
        )
        self.assertIn("FinalClasses", pages_build.deployment_ignore(str(root / "assets"), ["FinalClasses", "tiles"]))
        source_ignored = pages_build.deployment_ignore(
            str(root / "assets/source"), ["biomes", "audio", "airship", "castle3d"]
        )
        self.assertEqual(source_ignored, {"biomes", "audio"})
        airship_ignored = pages_build.deployment_ignore(
            str(root / "assets/source/airship"), ["textures", "atlases", "qa", "README.md"]
        )
        self.assertEqual(airship_ignored, {"atlases", "qa", "README.md"})
        castle_ignored = pages_build.deployment_ignore(
            str(root / "assets/source/castle3d"), ["tex", "source_art"]
        )
        self.assertEqual(castle_ignored, {"source_art"})
        award_ignored = pages_build.deployment_ignore(
            str(root / "assets/ui/endgame-awards"), ["sheets", "traditional_metals", "unranked.webp"]
        )
        self.assertEqual(award_ignored, {"sheets"})
        self.assertTrue((root / "assets/ui/endgame-awards/traditional_metals/01.webp").is_file())
        self.assertEqual(
            pages_build.deployment_ignore(
                str(root / "assets/equipment/generated"), ["shoulders", "sources", "trinkets"]
            ),
            {"sources"},
        )

    def test_pirate_seas_dynamic_fleet_modules_and_local_dependencies_ship(self):
        root = pages_build.ROOT
        pages_build.validate_runtime_module_graph(root, root)
        tools = root / "tools"
        expected = {
            "sea3d.js", "seaship3d.js", "seaship3d_dawnwake.js", "seaship3d_small.js",
            "seaship3d_brig.js", "seaship3d_galleon.js", "seaship3d_dreadnought.js",
            "seaship3d_carrier.js", "seaship3d_jets.js", "seaship3d_lightship.js",
            "seaship3d_tender.js", "seaship3d_props.js", "airship3d.js",
            "airship3d_ironclad.js", "airship3d_skiffs.js",
        }
        self.assertFalse(expected & pages_build.deployment_ignore(str(tools), sorted(expected)))
        source = (root / "src/gfx/seabattle3d.js").read_text(encoding="utf-8")
        self.assertIn("sea3d: '../../tools/sea3d.js'", source)
        self.assertIn("seaship3d: '../../tools/seaship3d.js'", source)
        self.assertIn("SEA3D_CORE_MODULE_IDS = ['sea3d', 'seaship3d'", source)
        with tempfile.TemporaryDirectory() as temp_dir:
            with self.assertRaisesRegex(SystemExit, "missing from the Pages artifact"):
                pages_build.validate_runtime_module_graph(root, Path(temp_dir))

    def test_deployed_module_reference_checker_detects_missing_and_case_mismatched_paths(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            (root / "src/gfx").mkdir(parents=True)
            (root / "src/gfx/entry.js").write_text("import('./helper.mjs');", encoding="utf-8")
            (root / "src/gfx/helper.mjs").write_text("export const ready = true;", encoding="utf-8")
            pages_build.validate_deployed_module_references(root)
            (root / "src/gfx/entry.js").write_text("import('./Helper.mjs');", encoding="utf-8")
            with self.assertRaisesRegex(SystemExit, "missing or case-mismatched"):
                pages_build.validate_deployed_module_references(root)

    def test_award_artwork_urls_receive_the_commit_build_stamp(self):
        build_id = "pages-0123456789abcdef"
        with tempfile.TemporaryDirectory() as temp_dir:
            module = Path(temp_dir) / "endgame-awards.js"
            module.write_text(
                "asset: 'assets/ui/endgame-awards/gemstones/01.webp'\n",
                encoding="utf-8",
            )
            pages_build.rewrite_text(module, build_id)
            self.assertIn(
                "assets/ui/endgame-awards/gemstones/01.webp?v=pages-0123456789abcdef",
                module.read_text(encoding="utf-8"),
            )


if __name__ == "__main__":
    unittest.main()
