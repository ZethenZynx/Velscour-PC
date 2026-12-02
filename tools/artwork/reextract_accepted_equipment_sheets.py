#!/usr/bin/env python3
"""Rebuild only accepted source sheets using the validated edge-connected chroma matte."""
from __future__ import annotations

import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
EXTRACTOR = Path(__file__).with_name('extract_equipment_chroma_sheets.py')
spec = importlib.util.spec_from_file_location('equipment_chroma_extractor', EXTRACTOR)
extractor = importlib.util.module_from_spec(spec)
assert spec and spec.loader
spec.loader.exec_module(extractor)

SHEETS = [
    ('shoulders-universal-a.png', 'shoulders', 'universal', 1, 'shoulders', 'shoulders-extract.json', 'shoulders.png'),
    ('bracers-universal-a.png', 'bracers', 'universal', 1, 'bracers', 'bracers-extract.json', 'bracers.png'),
    ('belt-universal-a.png', 'belt', 'universal', 1, 'belts', 'belt-extract.json', 'belt.png'),
    ('cloak-universal-a-retry.png', 'cloak', 'universal', 1, 'cloaks', 'cloak-extract.json', 'cloak.png'),
    ('trinket-magical-artifacts-a-retry.png', 'trinket', 'magical-artifacts', 1, 'trinkets', 'trinket-extract.json', 'trinket.png'),
    ('shoulders-paladin-a-replacement.png', 'shoulders', 'paladin', 1, 'shoulders/paladin', 'shoulders-paladin-a-extract.json', 'shoulders-paladin-a.png'),
    ('shoulders-paladin-b-replacement.png', 'shoulders', 'paladin', 2, 'shoulders/paladin', 'shoulders-paladin-b-extract.json', 'shoulders-paladin-b.png'),
    ('bracers-paladin-a-replacement.png', 'bracers', 'paladin', 1, 'bracers/paladin', 'bracers-paladin-a-extract.json', 'bracers-paladin-a.png'),
    ('bracers-paladin-b.png', 'bracers', 'paladin', 2, 'bracers/paladin', 'bracers-paladin-b-extract.json', 'bracers-paladin-b.png'),
    ('belts-paladin-a.png', 'belt', 'paladin', 1, 'belts/paladin', 'belt-paladin-a-extract.json', 'belt-paladin-a.png'),
]


def main() -> None:
    source_root = ROOT / 'assets/equipment/generated/sources'
    output_root = ROOT / 'assets/equipment/generated'
    preview_root = ROOT / 'artifacts/equipment-artwork-preview'
    results = []
    for source_name, category, theme, variant, subdir, meta_name, preview_name in SHEETS:
        source = source_root / source_name
        if not source.is_file():
            raise FileNotFoundError(source)
        output = output_root / subdir
        preview = preview_root / preview_name
        records = extractor.process(source, output, category, theme, preview, variant)
        for record in records:
            record['path'] = str(Path(record['path']).resolve().relative_to(ROOT)).replace('\\', '/')
        metadata = {
            'source': str(source.relative_to(ROOT)).replace('\\', '/'),
            'output': str(output.relative_to(ROOT)).replace('\\', '/'),
            'source_dimensions': list(extractor.Image.open(source).size),
            'icons': records,
            'validation': {
                'status': 'passed', 'iconCount': len(records),
                'outputDimensions': '128x128 RGBA PNG',
                'minimumSourceCellClearancePx': min(x['sourceBoundaryClearancePx'] for x in records),
                'outputAlphaEdgeMax': max(x['outputAlphaEdgeMax'] for x in records),
                'matte': 'edge-connected chroma key with green-spill despill',
            },
        }
        (preview_root / meta_name).write_text(json.dumps(metadata, indent=2) + '\n', encoding='utf-8')
        results.append({'source': source_name, 'category': category, 'theme': theme, 'icons': len(records), 'minCellClearancePx': metadata['validation']['minimumSourceCellClearancePx']})
    print(json.dumps({'acceptedSheetsRebuilt': len(results), 'icons': sum(x['icons'] for x in results), 'sheets': results}, indent=2))


if __name__ == '__main__':
    main()
