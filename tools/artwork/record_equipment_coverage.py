#!/usr/bin/env python3
"""Record validated universal coverage sheets and reconcile target counts."""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PROGRESS = ROOT / 'assets/equipment/completion-progress.json'
ASSET_MANIFEST = ROOT / 'assets/equipment/artwork-manifest.json'
META_ROOT = ROOT / 'artifacts/equipment-artwork-preview'

SHEETS = [
    ('shoulders-universal-a', 'shoulders', 'universal', 'shoulders-universal-a'),
    ('bracers-universal-a', 'bracers', 'universal', 'bracers-universal-a'),
    ('belt-universal-a', 'belt', 'universal', 'belt-universal-a'),
    ('cloak-universal-a', 'cloak', 'universal', 'cloak-universal-a-retry'),
    ('trinket-magical-artifacts-a', 'trinket', 'magical-artifacts', 'trinket-magical-artifacts-a-retry'),
]

def main() -> None:
    progress = json.loads(PROGRESS.read_text(encoding='utf-8'))
    asset_data = json.loads(ASSET_MANIFEST.read_text(encoding='utf-8'))
    asset_by_id = {x['id']: x for x in asset_data['assets']}
    coverage = []
    for collection_id, category, theme, meta_name in SHEETS:
        source = ROOT / 'assets/equipment/generated/sources' / f'{meta_name}.png'
        # The sourceSheet id points to the preserved generated original.
        meta_category = {'belt': 'belts', 'cloak': 'cloaks', 'trinket': 'trinkets'}.get(category, category)
        meta_file = META_ROOT / f'{meta_category}-extract.json'
        if not meta_file.exists():
            raise FileNotFoundError(meta_file)
        extracted = json.loads(meta_file.read_text(encoding='utf-8'))
        if len(extracted['icons']) != 9:
            raise ValueError(f'{collection_id}: expected nine extracted icons')
        icons = []
        for icon in extracted['icons']:
            art_id = icon['id']
            out_path = icon['path']
            target = ROOT / Path(out_path)
            if not target.is_file() or target.stat().st_size < 1000:
                raise FileNotFoundError(target)
            if art_id in asset_by_id:
                raise ValueError(f'duplicate equipment artwork id {art_id}')
            asset_record = {
                'id': art_id, 'path': out_path,
                'sourceSheet': collection_id, 'cell': icon['cell'],
                'materialGrade': icon['materialGrade'],
                'dimensions': [128, 128], 'alpha': True,
                'bbox': icon['outputBounds'],
                'source': 'Original artwork generated for Velscour-PC; extracted from a flat chroma-key sheet.',
                'license': 'Original image generated for this project; no third-party artwork or license.',
                'sourceType': 'original-generated-for-project',
                'creator': 'OpenAI image generation; extracted by Velscour-PC maintainers',
                'sourceUrl': None, 'attribution': 'None required for third-party sources.',
                'modifications': 'Extracted from a 3x3 sheet, green-key background removed with edge despill, normalized to transparent 128x128 RGBA PNG.',
            }
            asset_data['assets'].append(asset_record)
            asset_by_id[art_id] = asset_record
            icons.append({
                'cell': icon['cell'], 'materialGrade': icon['materialGrade'],
                'status': 'integrated', 'assetId': art_id, 'path': out_path,
                'sourceBounds': icon['sourceBounds'],
                'sourceBoundaryClearancePx': icon['sourceBoundaryClearancePx'],
                'outputBounds': icon['outputBounds'],
            })
        coverage.append({
            'id': collection_id, 'category': category, 'theme': theme,
            'sheet': 'a', 'status': 'integrated',
            'sourceSheet': {
                'path': str(source.relative_to(ROOT)).replace('\\', '/'),
                'sourceType': 'original-generated-for-project',
                'dimensions': extracted['source_dimensions'],
                'status': 'validated', 'background': 'flat chroma-key green',
            },
            'icons': icons,
            'validation': {
                'status': 'passed', 'iconCount': 9, 'outputDimensions': '128x128 RGBA PNG',
                'minimumSourceCellClearancePx': min(i['sourceBoundaryClearancePx'] for i in extracted['icons']),
                'outputEdgeAlphaMax': max(i['outputAlphaEdgeMax'] for i in extracted['icons']),
            },
        })

    # Mark the three older unusable target sheets and their 27 cells explicitly.
    rejected_reasons = {
        'shoulders:paladin:a': 'Visible partially opaque brown/taupe backdrop and insufficient isolated transparency.',
        'shoulders:paladin:b': 'Opaque simulated checkerboard and inadequate cell isolation.',
        'trinkets:sacred-relics:1': 'Objects touched or crossed cell boundaries; generated retry also lacked safe extraction clearance.',
    }
    for collection in progress['collections']:
        if collection['id'] in rejected_reasons:
            collection['status'] = 'rejected'
            collection['rejectionReason'] = rejected_reasons[collection['id']]
            for icon in collection['icons']:
                icon['status'] = 'rejected'
                icon['rejectionReason'] = rejected_reasons[collection['id']]

    progress['categoryCoverageCollections'] = coverage
    req = progress['requirements']
    counts = progress['counts']
    sheet_status = {s: sum(c['status'] == s for c in progress['collections']) for s in ['pending', 'rejected', 'complete']}
    icon_status = {}
    for collection in progress['collections']:
        for icon in collection['icons']:
            icon_status[icon['status']] = icon_status.get(icon['status'], 0) + 1
    counts['sheets'] = {'desiredCoverage': req['requiredSheets'], **sheet_status}
    counts['icons'] = {'desiredCoverage': req['requiredDedicatedIcons'], **icon_status}
    counts['categoryCoverage'] = {
        'integratedSheets': len(coverage),
        'integratedIcons': sum(len(c['icons']) for c in coverage),
        'categories': {'shoulders': 9, 'bracers': 9, 'belts': 9, 'cloaks': 9, 'trinkets': 9},
    }
    progress['artworkStrategy']['generationAttemptsRejected'] = 8
    progress['artworkStrategy']['approvedNewSheets'] = 5
    progress['artworkStrategy']['attemptsAddedThisPass'] = 7
    progress['artworkStrategy']['successfulIconsAddedThisPass'] = 45
    progress['artworkStrategy']['latestRejections'] = [
        'Two initial universal cloak/trinket sheets had insufficient boundary clearance and were retained as rejected originals.',
        'Earlier six rejected generation attempts remain documented in sourceResearch and prior progress notes.',
    ]
    progress['artworkStrategy']['futureWork'] = 'Basic original category art is integrated for all five unfinished categories. Continue with the outstanding class themes, material-grade coverage and remaining trinket themes when generation allowance permits.'
    progress['notes'] = 'Progress is persistent. Original coverage sheets and rejected sources are retained under assets/equipment/generated/sources. Only extracted RGBA assets that passed clipping, padding, dimensions and output-edge checks are registered and shipped. Mechanical corrections are prioritized; unfinished target sheets remain pending for future sessions.'
    progress['status'] = 'in_progress'
    asset_data['assets'] = sorted(asset_data['assets'], key=lambda item: item['id'])
    ASSET_MANIFEST.write_text(json.dumps(asset_data, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    PROGRESS.write_text(json.dumps(progress, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(json.dumps({'targetSheets': counts['sheets'], 'targetIcons': counts['icons'], 'categoryCoverage': counts['categoryCoverage']}, indent=2))

if __name__ == '__main__':
    main()
