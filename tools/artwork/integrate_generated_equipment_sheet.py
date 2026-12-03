#!/usr/bin/env python3
"""Register one already-extracted and validated original equipment art sheet."""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MANIFEST = ROOT / 'assets/equipment/artwork-manifest.json'
PROGRESS = ROOT / 'assets/equipment/completion-progress.json'


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--metadata', type=Path, required=True)
    parser.add_argument('--collection', required=True)
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--normalized-source', type=Path)
    parser.add_argument('--category', required=True)
    parser.add_argument('--theme', required=True)
    args = parser.parse_args()
    metadata = json.loads((ROOT / args.metadata).read_text(encoding='utf-8'))
    manifest = json.loads(MANIFEST.read_text(encoding='utf-8'))
    progress = json.loads(PROGRESS.read_text(encoding='utf-8'))
    if len(metadata.get('icons', [])) != 9:
        raise ValueError('A complete 3x3 sheet must produce exactly nine assets')
    assets = {entry['id']: entry for entry in manifest['assets']}
    collection = next((entry for entry in progress['collections'] if entry['id'] == args.collection), None)
    if collection is None:
        raise ValueError(f'Unknown artwork collection: {args.collection}')
    if collection.get('status') == 'complete':
        raise ValueError(f'Collection is already complete: {args.collection}')
    root = ROOT.resolve()
    for icon in metadata['icons']:
        path = (ROOT / icon['path']).resolve()
        if root not in path.parents or not path.is_file():
            raise ValueError(f'Missing or out-of-project extracted artwork: {icon["path"]}')
        old = assets.get(icon['id'])
        if old and old.get('path') != icon['path']:
            raise ValueError(f'Artwork ID already points to another file: {icon["id"]}')
        assets[icon['id']] = {
            'id': icon['id'], 'path': icon['path'], 'sourceSheet': args.collection,
            'cell': icon['cell'], 'materialGrade': icon.get('materialGrade'),
            'dimensions': [128, 128], 'alpha': True, 'bbox': icon['outputBounds'],
            'source': 'Original artwork generated for Velscour-PC; extracted from a transparent 3x3 sheet.',
            'license': 'Original image generated for this project; no third-party artwork or license.',
            'sourceType': 'original-generated-for-project',
            'creator': 'OpenAI image generation; extracted by Velscour-PC maintainers',
            'sourceUrl': None, 'attribution': 'None required for third-party sources.',
            'modifications': 'Extracted from a 3x3 sheet, alpha preserved, normalized to transparent 128x128 RGBA PNG.',
        }
        icon.update({
            'rarityRange': None, 'status': 'integrated', 'assetId': icon['id'],
            'path': icon['path'], 'sourceBounds': icon['sourceBounds'],
            'sourceBoundaryClearancePx': icon['sourceBoundaryClearancePx'],
            'outputBounds': icon['outputBounds'],
            'outputBoundaryClearancePx': icon['outputBoundaryClearancePx'],
        })
    collection['status'] = 'complete'
    collection['sourceSheet'] = {
        'path': str(args.source).replace('\\', '/'), 'status': 'validated',
        'sourceType': 'original-generated-for-project',
        'dimensions': metadata['source_dimensions'],
        'background': 'genuine transparent alpha',
        'minimumCellPaddingRatio': min(i['sourceBoundaryClearancePx'] / min(i['sourceCellSize']) for i in metadata['icons']),
    }
    if args.normalized_source:
        collection['sourceSheet']['normalizedPath'] = str(args.normalized_source).replace('\\', '/')
    collection['validation'] = {'status': 'passed', 'iconCount': 9, 'outputDimensions': '128x128 RGBA PNG', 'sourceBoundaryPadding': 'at least 15% per side'}
    collection.pop('rejectionReason', None)
    collection['icons'] = metadata['icons']
    manifest['assets'] = sorted(assets.values(), key=lambda entry: entry['id'])
    for category_key, statuses in [('sheets', ('pending', 'rejected', 'complete')), ('icons', ('integrated', 'pending', 'rejected'))]:
        entries = progress['collections']
        if category_key == 'sheets':
            progress['counts']['sheets'] = {
                'desiredCoverage': progress['requirements']['requiredSheets'],
                **{status: sum(c.get('status') == status for c in entries) for status in statuses},
            }
        else:
            progress['counts']['icons'] = {
                'desiredCoverage': progress['requirements']['requiredDedicatedIcons'],
                **{status: sum(icon.get('status') == status for c in entries for icon in c.get('icons', [])) for status in statuses},
            }
    # Recompute instead of incrementing: retrying an already integrated source
    # after a recovery must never inflate the persistent coverage totals.
    completed = [entry for entry in progress['collections'] if entry.get('status') == 'complete']
    category_counts = {}
    for entry in completed:
        category = entry.get('category') or args.category
        category_counts[category] = category_counts.get(category, 0) + sum(
            icon.get('status') == 'integrated' for icon in entry.get('icons', [])
        )
    progress['counts']['categoryCoverage'] = {
        'integratedSheets': len(completed),
        'integratedIcons': sum(category_counts.values()),
        'categories': dict(sorted(category_counts.items())),
    }
    attempts = progress.setdefault('rejectedGenerationAttempts', [])
    strategy = progress['artworkStrategy']
    strategy['approvedNewSheets'] = strategy.get('approvedNewSheets', 0) + 1
    strategy['successfulIconsAddedThisPass'] = strategy.get('successfulIconsAddedThisPass', 0) + 9
    strategy['latestIntegrations'] = strategy.get('latestIntegrations', []) + [args.collection]
    if not any(entry.get('status') == 'pending' for entry in progress['collections']):
        progress['status'] = 'complete'
    manifest_path = ROOT / 'assets/equipment/artwork-manifest.json'
    progress_path = ROOT / 'assets/equipment/completion-progress.json'
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    # Keep the game runtime's static registration index synchronized with the
    # provenance manifest. This registers URLs only; it does not fetch bitmaps.
    subprocess.run([sys.executable, str(ROOT / 'tools/artwork/generate_equipment_artwork_runtime_manifest.py')], check=True)
    progress_path.write_text(json.dumps(progress, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(json.dumps({'collection': args.collection, 'integratedIcons': 9, 'counts': progress['counts']}, indent=2))


if __name__ == '__main__':
    main()
