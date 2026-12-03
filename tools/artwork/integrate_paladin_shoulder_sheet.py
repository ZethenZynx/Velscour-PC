#!/usr/bin/env python3
"""Integrate the regenerated Paladin shoulders A sheet into the target manifest."""
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parents[2]
META = ROOT / 'artifacts/equipment-artwork-preview/shoulders-paladin-a-extract.json'
ASSETS = ROOT / 'assets/equipment/artwork-manifest.json'
PROGRESS = ROOT / 'assets/equipment/completion-progress.json'

def main() -> None:
    meta = json.loads(META.read_text(encoding='utf-8'))
    assets = json.loads(ASSETS.read_text(encoding='utf-8'))
    progress = json.loads(PROGRESS.read_text(encoding='utf-8'))
    record_by_id = {record['id']: record for record in assets['assets']}
    collection = next(c for c in progress['collections'] if c['id'] == 'shoulders:paladin:a')
    existing_attempt = {
        'collectionId': 'shoulders:paladin:a',
        'source': collection.get('sourceSheet', {}).get('path'),
        'reason': collection.get('rejectionReason', collection.get('sourceSheet', {}).get('reason')),
        'status': 'rejected-original-retained',
    }
    rejected = progress.setdefault('rejectedGenerationAttempts', [])
    if existing_attempt.get('source') and not any(x.get('source') == existing_attempt['source'] for x in rejected):
        rejected.append(existing_attempt)
    icons = []
    for icon in meta['icons']:
        art_id = icon['id']; path = icon['path']
        if art_id in record_by_id:
            raise ValueError(f'duplicate artwork ID: {art_id}')
        if not (ROOT / path).is_file():
            raise FileNotFoundError(ROOT / path)
        rec = {
            'id': art_id, 'path': path, 'sourceSheet': 'shoulders:paladin:a',
            'cell': icon['cell'], 'materialGrade': icon['materialGrade'],
            'dimensions': [128, 128], 'alpha': True, 'bbox': icon['outputBounds'],
            'source': 'Original artwork generated for Velscour-PC; extracted from a flat chroma-key sheet.',
            'license': 'Original image generated for this project; no third-party artwork or license.',
            'sourceType': 'original-generated-for-project',
            'creator': 'OpenAI image generation; extracted by Velscour-PC maintainers',
            'sourceUrl': None, 'attribution': 'None required for third-party sources.',
            'modifications': 'Extracted from a 3x3 sheet, green-key background removed with edge despill, normalized to transparent 128x128 RGBA PNG.',
        }
        assets['assets'].append(rec); record_by_id[art_id] = rec
        icons.append({
            'cell': icon['cell'], 'materialGrade': icon['materialGrade'],
            'rarityRange': None, 'status': 'integrated', 'assetId': art_id, 'path': path,
            'sourceBounds': icon['sourceBounds'], 'sourceBoundaryClearancePx': icon['sourceBoundaryClearancePx'],
            'outputBounds': icon['outputBounds'],
        })
    collection['status'] = 'complete'
    collection.pop('rejectionReason', None)
    collection['sourceSheet'] = {
        'path': 'assets/equipment/generated/sources/shoulders-paladin-a-replacement.png',
        'status': 'validated', 'sourceType': 'original-generated-for-project',
        'dimensions': meta['source_dimensions'], 'background': 'flat chroma-key green',
    }
    collection['icons'] = icons
    collection['validation'] = {
        'status': 'passed', 'iconCount': 9, 'outputDimensions': '128x128 RGBA PNG',
        'minimumSourceCellClearancePx': min(i['sourceBoundaryClearancePx'] for i in meta['icons']),
        'outputEdgeAlphaMax': max(i['outputAlphaEdgeMax'] for i in meta['icons']),
    }

    counts = progress['counts']; req = progress['requirements']
    sheets = {status: sum(c['status'] == status for c in progress['collections']) for status in ['pending', 'rejected', 'complete']}
    icons_by_status = {}
    for c in progress['collections']:
        for icon in c['icons']:
            icons_by_status[icon['status']] = icons_by_status.get(icon['status'], 0) + 1
    counts['sheets'] = {'desiredCoverage': req['requiredSheets'], **sheets}
    counts['icons'] = {'desiredCoverage': req['requiredDedicatedIcons'], **icons_by_status}
    progress['artworkStrategy']['generationAttemptsRejected'] = 8
    progress['artworkStrategy']['approvedNewSheets'] = 6
    progress['artworkStrategy']['attemptsAddedThisPass'] = 8
    progress['artworkStrategy']['successfulIconsAddedThisPass'] = 54
    progress['artworkStrategy']['futureWork'] = 'Five universal baseline sheets and one Paladin shoulders A target sheet are integrated. Continue with the remaining class themes, materials and trinket themes in priority order when generation allowance permits.'
    assets['assets'] = sorted(assets['assets'], key=lambda item: item['id'])
    ASSETS.write_text(json.dumps(assets, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    PROGRESS.write_text(json.dumps(progress, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(json.dumps({'targetSheets': counts['sheets'], 'targetIcons': counts['icons'], 'additionalCoverage': counts['categoryCoverage']}, indent=2))

if __name__ == '__main__': main()
