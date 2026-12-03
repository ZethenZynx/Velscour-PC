"""Regression tests for green-key edge cleanup used by equipment source sheets."""
from __future__ import annotations

import importlib.util
from pathlib import Path
import unittest
from tempfile import TemporaryDirectory
import importlib.util as util

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
MODULE_PATH = ROOT / 'tools/artwork/extract_equipment_chroma_sheets.py'
SPEC = importlib.util.spec_from_file_location('equipment_chroma_extractor', MODULE_PATH)
EXTRACTOR = importlib.util.module_from_spec(SPEC)
assert SPEC and SPEC.loader
SPEC.loader.exec_module(EXTRACTOR)
NORMALIZER_SPEC = util.spec_from_file_location('equipment_sheet_normalizer', ROOT / 'tools/artwork/normalize_transparent_equipment_sheet.py')
NORMALIZER = util.module_from_spec(NORMALIZER_SPEC)
assert NORMALIZER_SPEC and NORMALIZER_SPEC.loader
NORMALIZER_SPEC.loader.exec_module(NORMALIZER)


class EquipmentArtworkExtractionTests(unittest.TestCase):
    def test_native_alpha_sheet_is_preserved_and_strict_cell_padding_is_enforced(self):
        with TemporaryDirectory() as temp:
            root = Path(temp)
            source = root / 'alpha-sheet.png'
            sheet = EXTRACTOR.Image.new('RGBA', (300, 300), (0, 0, 0, 0))
            draw = EXTRACTOR.ImageDraw.Draw(sheet)
            for row in range(3):
                for col in range(3):
                    x0, y0 = col * 100, row * 100
                    draw.ellipse((x0 + 20, y0 + 20, x0 + 80, y0 + 80), fill=(112, 72, 42, 255))
            sheet.save(source)
            records = EXTRACTOR.process(source, root / 'output', 'belt', 'universal', root / 'preview.png', 1, 0.15)
            self.assertEqual(len(records), 9)
            self.assertTrue(all(record['sourceBoundaryClearancePx'] >= 15 for record in records))
            self.assertEqual(EXTRACTOR.Image.open(root / 'output/belt_grade_00_v1.png').getpixel((0, 0))[3], 0)
            draw = EXTRACTOR.ImageDraw.Draw(sheet)
            draw.rectangle((200, 200, 299, 299), fill=(130, 70, 30, 255))
            sheet.save(source)
            with self.assertRaisesRegex(ValueError, 'minimum is 15%'):
                EXTRACTOR.process(source, root / 'rejected', 'belt', 'universal', root / 'rejected-preview.png', 2, 0.15)
            self.assertFalse((root / 'rejected/belt_grade_00_v2.png').exists())

    def test_normalized_sheet_contains_all_visible_art_with_eighteen_percent_cell_padding(self):
        with TemporaryDirectory() as temp:
            root = Path(temp)
            source = root / 'source.png'
            image = EXTRACTOR.Image.new('RGBA', (300, 300), (0, 0, 0, 0))
            draw = EXTRACTOR.ImageDraw.Draw(image)
            for row in range(3):
                for col in range(3):
                    x, y = col*100, row*100
                    draw.ellipse((x+5, y+8, x+94, y+91), fill=(120, 72, 42, 255))
            image.save(source)
            output = root / 'normalized.png'
            NORMALIZER.normalize(source, output, 0.18)
            normalized = EXTRACTOR.Image.open(output).convert('RGBA')
            for row in range(3):
                for col in range(3):
                    cell = normalized.crop((col*100, row*100, (col+1)*100, (row+1)*100))
                    bounds = cell.getchannel('A').point(lambda alpha: 255 if alpha > 12 else 0).getbbox()
                    self.assertIsNotNone(bounds)
                    clearance = min(bounds[0], bounds[1], cell.width-bounds[2], cell.height-bounds[3])
                    self.assertGreaterEqual(clearance, 18)
            self.assertGreater(normalized.getpixel((50, 50))[3], 0)

    def test_normalizer_removes_detached_sheet_noise_without_clipping_connected_art(self):
        cell = EXTRACTOR.Image.new('RGBA', (120, 120), (0, 0, 0, 0))
        draw = EXTRACTOR.ImageDraw.Draw(cell)
        draw.rounded_rectangle((25, 25, 95, 95), radius=12, fill=(100, 60, 35, 255))
        draw.rectangle((3, 3, 9, 9), fill=(250, 30, 20, 255))
        cleaned = NORMALIZER.strip_isolated_dust(cell)
        self.assertEqual(cleaned.getpixel((5, 5))[3], 0)
        self.assertEqual(cleaned.getpixel((50, 50))[3], 255)
        self.assertGreater(cleaned.getchannel('A').getbbox()[0], 20)

    def test_extracted_art_is_centered_with_at_least_fifteen_percent_canvas_padding(self):
        with TemporaryDirectory() as temp:
            root = Path(temp)
            source = root / 'sheet.png'
            sheet = EXTRACTOR.Image.new('RGB', (300, 300), (0, 255, 0))
            draw = EXTRACTOR.ImageDraw.Draw(sheet)
            for row in range(3):
                for col in range(3):
                    x0, y0 = col * 100, row * 100
                    draw.ellipse((x0 + 20, y0 + 20, x0 + 80, y0 + 80), fill=(112, 72, 42))
            sheet.save(source)
            records = EXTRACTOR.process(source, root / 'output', 'belt', 'universal', root / 'preview.png', 1)
            self.assertEqual(len(records), 9)
            for record in records:
                self.assertGreaterEqual(record['outputBoundaryClearancePx'], 19)
                self.assertEqual(record['outputAlphaEdgeMax'], 0)

    def test_edge_connected_green_shadow_is_matted_without_changing_item_pixels(self):
        green = np.array([3, 249, 3], dtype=np.uint8)
        rgb = np.tile(green, (9, 9, 1))
        leather = np.array([110, 70, 40], dtype=np.uint8)
        rgb[2:7, 2:7] = leather
        # A green-tinted shadow is connected to the outer chroma backing.
        rgb[4, 1] = np.array([18, 112, 16], dtype=np.uint8)
        key_mask, alpha = EXTRACTOR.connected_key_mask(rgb, tuple(int(c) for c in green))
        output = EXTRACTOR.despill(rgb, alpha, tuple(int(c) for c in green), key_mask)
        self.assertTrue(key_mask[4, 1])
        self.assertLessEqual(int(output[4, 1, 1]), max(int(output[4, 1, 0]), int(output[4, 1, 2])))
        np.testing.assert_array_equal(output[4, 4], leather)
        self.assertEqual(int(alpha[4, 4]), 255)

    def test_isolated_green_inset_inside_item_is_preserved(self):
        green = np.array([3, 249, 3], dtype=np.uint8)
        rgb = np.full((9, 9, 3), [75, 50, 32], dtype=np.uint8)
        rgb[0, :] = green
        rgb[-1, :] = green
        rgb[:, 0] = green
        rgb[:, -1] = green
        gem = np.array([20, 130, 25], dtype=np.uint8)
        rgb[4, 4] = gem
        key_mask, alpha = EXTRACTOR.connected_key_mask(rgb, tuple(int(c) for c in green))
        output = EXTRACTOR.despill(rgb, alpha, tuple(int(c) for c in green), key_mask)
        self.assertFalse(key_mask[4, 4])
        self.assertEqual(int(alpha[4, 4]), 255)
        np.testing.assert_array_equal(output[4, 4], gem)


if __name__ == '__main__':
    unittest.main()
