"""Regression tests for green-key edge cleanup used by equipment source sheets."""
from __future__ import annotations

import importlib.util
from pathlib import Path
import unittest

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
MODULE_PATH = ROOT / 'tools/artwork/extract_equipment_chroma_sheets.py'
SPEC = importlib.util.spec_from_file_location('equipment_chroma_extractor', MODULE_PATH)
EXTRACTOR = importlib.util.module_from_spec(SPEC)
assert SPEC and SPEC.loader
SPEC.loader.exec_module(EXTRACTOR)


class EquipmentArtworkExtractionTests(unittest.TestCase):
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
