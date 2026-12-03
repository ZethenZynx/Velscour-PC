#!/usr/bin/env python3
"""Integrate the two validated Paladin bracer sheets into the art registry manifest."""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PREVIEWS = ROOT / 'artifacts/equipment-artwork-preview'
ASSETS = ROOT / 'assets/equipment/artwork-manifest.json'
PROGRESS = ROOT / 'assets/equipment/completion-progress.json'


def main() -> None:
    manifest = json.loads(ASSETS.read_text(encoding='utf-8'))
    progress = json.loads(PROGRESS.read_text(encoding='utf-8'))
    by_id = {record['id']: record for record in manifest['assets']}
    sheets_to_integrate = [
        ('bracers:paladin:a', 'bracers-paladin-a-extract.json', 'bracers-paladin-a-replacement.png'),
        ('bracers:paladin:b', 'bracers-paladin-b-extract.json', 'bracers-paladin-b.png'),
        ('belts:paladin:a', 'belt-paladin-a-extract.json', 'belts-paladin-a.png'),
    ]
    for collection_id, meta_name, source_name in sheets_to_integrate:
        category, theme, sheet = collection_id.split(':')
        collection = next(c for c in progress['collections'] if c['id'] == collection_id)
        meta_path = PREVIEWS / meta_name
        meta = json.loads(meta_path.read_text(encoding='utf-8'))
        if len(meta['icons']) != 9:
            raise ValueError(f'{collection_id}: expected nine cells, got {len(meta["icons"])}')
        icons = []
        for icon in meta['icons']:
            art_id, path = icon['id'], icon['path']
            if not (ROOT / path).is_file():
                raise FileNotFoundError(ROOT / path)
            if art_id in by_id:
                if by_id[art_id].get('path') != path or by_id[art_id].get('sourceSheet') != collection_id:
                    raise ValueError(f'artwork ID {art_id} is already assigned to a different asset')
            else:
                record = {
                    'id': art_id, 'path': path, 'sourceSheet': collection_id,
                    'cell': icon['cell'], 'materialGrade': icon['materialGrade'],
                    'dimensions': [128, 128], 'alpha': True, 'bbox': icon['outputBounds'],
                    'source': 'Original artwork generated for Velscour-PC; extracted from a flat chroma-key sheet.',
                    'license': 'Original image generated for this project; no third-party artwork or license.',
                    'sourceType': 'original-generated-for-project',
                    'creator': 'OpenAI image generation; extracted by Velscour-PC maintainers',
                    'sourceUrl': None, 'attribution': 'None required for third-party sources.',
                    'modifications': 'Extracted from a 3x3 sheet, green-key background removed with edge despill, normalized to transparent 128x128 RGBA PNG.',
                }
                manifest['assets'].append(record)
                by_id[art_id] = record
            icons.append({
                'cell': icon['cell'], 'materialGrade': icon['materialGrade'],
                'rarityRange': None, 'status': 'integrated', 'assetId': art_id,
                'path': path, 'sourceBounds': icon['sourceBounds'],
                'sourceBoundaryClearancePx': icon['sourceBoundaryClearancePx'],
                'outputBounds': icon['outputBounds'],
                'outputBoundaryClearancePx': icon['outputBoundaryClearancePx'],
            })
        collection.update({
            'status': 'complete',
            'sourceSheet': {
                'path': f'assets/equipment/generated/sources/{source_name}',
                'status': 'validated', 'sourceType': 'original-generated-for-project',
                'dimensions': meta['source_dimensions'], 'background': 'flat chroma-key green',
            },
            'icons': icons,
            'validation': {
                'status': 'passed', 'iconCount': 9,
                'outputDimensions': '128x128 RGBA PNG',
                'minimumSourceCellClearancePx': min(i['sourceBoundaryClearancePx'] for i in meta['icons']),
                'outputEdgeAlphaMax': max(i['outputAlphaEdgeMax'] for i in meta['icons']),
            },
        })
        collection.pop('rejectionReason', None)

    # The accepted retry sheets are already registered by the artwork extractor.
    # Keep the long-lived coverage manifest in sync with those production assets.
    for collection_id, meta_name in [
        ('cloaks:universal:1', 'cloak-extract.json'),
        ('trinkets:magical-artifacts:3', 'trinket-extract.json'),
    ]:
        collection = next(c for c in progress['collections'] if c['id'] == collection_id)
        meta = json.loads((PREVIEWS / meta_name).read_text(encoding='utf-8'))
        if len(meta['icons']) != 9 or meta.get('validation', {}).get('status') != 'passed':
            raise ValueError(f'{collection_id}: accepted replacement sheet failed validation')
        for icon in meta['icons']:
            record = by_id.get(icon['id'])
            if not record:
                raise ValueError(f'{collection_id}: {icon["id"]} is missing from the centralized artwork registry')
            record.update({
                'path': icon['path'], 'sourceSheet': collection_id,
                'cell': icon['cell'], 'materialGrade': icon['materialGrade'],
                'dimensions': [128, 128], 'bbox': icon['outputBounds'],
            })
        collection['status'] = 'complete'
        collection['sourceSheet'] = {
            'path': meta['source'], 'status': 'validated',
            'sourceType': 'original-generated-for-project',
            'dimensions': meta['source_dimensions'], 'background': 'flat chroma-key green',
        }
        collection['icons'] = [
            {
                'cell': icon['cell'], 'materialGrade': icon['materialGrade'],
                'rarityRange': None, 'status': 'integrated', 'assetId': icon['id'],
                'path': icon['path'], 'sourceBounds': icon['sourceBounds'],
                'sourceBoundaryClearancePx': icon['sourceBoundaryClearancePx'],
                'outputBounds': icon['outputBounds'],
                'outputBoundaryClearancePx': icon['outputBoundaryClearancePx'],
            }
            for icon in meta['icons']
        ]
        collection['validation'] = {
            'status': 'passed', 'iconCount': 9,
            'outputDimensions': '128x128 RGBA PNG',
            'minimumSourceCellClearancePx': meta['validation']['minimumSourceCellClearancePx'],
            'outputEdgeAlphaMax': meta['validation']['outputAlphaEdgeMax'],
        }
        collection.pop('rejectionReason', None)

    # Preserve the failed second belt attempt rather than retaining partial cells.
    rejected_id = 'belts:paladin:b'
    rejected_collection = next(c for c in progress['collections'] if c['id'] == rejected_id)
    reject_reason = 'Center cell reached the source-cell boundary (0 px clearance); extraction aborted and the partial outputs were discarded.'
    rejected_collection['status'] = 'rejected'
    rejected_collection['rejectionReason'] = reject_reason
    rejected_collection['sourceSheet'] = {
        'path': 'assets/equipment/generated/sources/belts-paladin-b.png',
        'status': 'rejected', 'sourceType': 'original-generated-for-project',
        'dimensions': [1254, 1254], 'background': 'flat chroma-key green',
        'reason': reject_reason,
    }
    for icon in rejected_collection['icons']:
        icon['status'] = 'rejected'
        icon['rejectionReason'] = reject_reason
    rejected_cloak_id = 'cloaks:universal:2'
    rejected_cloak = next(c for c in progress['collections'] if c['id'] == rejected_cloak_id)
    cloak_reason = 'Cell 3 reached the source-cell boundary (0 px clearance); extraction aborted and partial outputs were discarded.'
    rejected_cloak['status'] = 'rejected'
    rejected_cloak['rejectionReason'] = cloak_reason
    rejected_cloak['sourceSheet'] = {
        'path': 'assets/equipment/generated/sources/cloak-universal-b.png',
        'status': 'rejected', 'sourceType': 'original-generated-for-project',
        'dimensions': [1254, 1254], 'background': 'flat chroma-key green',
        'reason': cloak_reason,
    }
    for icon in rejected_cloak['icons']:
        icon['status'] = 'rejected'
        icon['rejectionReason'] = cloak_reason
    rejected_trinket_id = 'trinkets:dark-relics:2'
    rejected_trinket = next(c for c in progress['collections'] if c['id'] == rejected_trinket_id)
    trinket_reason = 'Cell 6 reached the source-cell boundary (0 px clearance); extraction aborted and partial outputs were discarded.'
    rejected_trinket['status'] = 'rejected'
    rejected_trinket['rejectionReason'] = trinket_reason
    rejected_trinket['sourceSheet'] = {
        'path': 'assets/equipment/generated/sources/trinket-dark-relics-2.png',
        'status': 'rejected', 'sourceType': 'original-generated-for-project',
        'dimensions': [1254, 1254], 'background': 'flat chroma-key green',
        'reason': trinket_reason,
    }
    for icon in rejected_trinket['icons']:
        icon['status'] = 'rejected'
        icon['rejectionReason'] = trinket_reason

    requirements = progress['requirements']
    sheets = {status: sum(c['status'] == status for c in progress['collections']) for status in ['pending', 'rejected', 'complete']}
    icon_status: dict[str, int] = {}
    for collection in progress['collections']:
        for icon in collection['icons']:
            icon_status[icon['status']] = icon_status.get(icon['status'], 0) + 1
    progress['counts']['sheets'] = {'desiredCoverage': requirements['requiredSheets'], **sheets}
    progress['counts']['icons'] = {'desiredCoverage': requirements['requiredDedicatedIcons'], **icon_status}
    strategy = progress['artworkStrategy']
    strategy['priority'] = [
        'audit and fix equipment mechanics, save compatibility, interfaces and tests',
        'generate original art for uncovered categories and class themes',
        'reuse shared art only where category and material progression remain appropriate',
        'source compatible licensed artwork only after original generation is unavailable or exhausted',
    ]
    strategy['imageGeneration'] = 'Original chroma-key sprite sheets are generated first. Each accepted 3x3 sheet is retained, extracted, despeckled and alpha/padding validated before registration; rejected originals remain documented.'
    strategy['approvedNewSheets'] = 10
    strategy['attemptsAddedThisPass'] = 15
    strategy['successfulIconsAddedThisPass'] = 90
    strategy['latestRejections'] = [
        'Initial cloak sheet exec-2bc65c9b-1177-4f06-9dca-b775a7d5c408.png rejected: one item had only 8 px boundary clearance.',
        'Initial trinket sheet exec-e70fb836-56ba-44bc-b435-e70cc2948ec2.png rejected: cell 6 touched the extraction boundary.',
        'Paladin belt variation B rejected: center cell reached the source-cell boundary (0 px clearance); partial extraction outputs were discarded.',
        'Universal cloak variation B rejected: cell 3 reached the source-cell boundary (0 px clearance); partial extraction outputs were discarded.',
        'Dark Relics variation rejected: cell 6 reached the source-cell boundary (0 px clearance); partial extraction outputs were discarded.',
    ]
    strategy['futureWork'] = 'Five universal category sheets, two Paladin shoulder sheets, two Paladin bracer sheets and one Paladin belt sheet are integrated. Paladin belt variation B, universal cloak variation B and Dark Relics variation are rejected for boundary-touching cells. Remaining collection work should use smaller sheets or individual images for long dangling silhouettes. The full 122-sheet target remains long-term; generation may resume in a later session.'
    progress['rejectedGenerationAttempts'] = progress.get('rejectedGenerationAttempts', [])
    rejected_sources = {entry.get('source') for entry in progress['rejectedGenerationAttempts']}
    for source, collection_id, reason in [
        ('assets/equipment/generated/sources/cloak-universal-a.png', 'cloak-universal-a', 'Cell 1 had only 8 px source-boundary clearance; unsafe to ship without clipping risk.'),
        ('assets/equipment/generated/sources/trinket-magical-artifacts-a.png', 'trinket-magical-artifacts-a', 'Cell 6 touched the extraction boundary; unsafe to ship without clipping risk.'),
    ]:
        if source not in rejected_sources:
            progress['rejectedGenerationAttempts'].append({'collectionId': collection_id, 'source': source, 'reason': reason, 'status': 'rejected-original-retained'})
    rejected_path = 'assets/equipment/generated/sources/belts-paladin-b.png'
    if rejected_path not in rejected_sources:
        progress['rejectedGenerationAttempts'].append({'collectionId': rejected_id, 'source': rejected_path, 'reason': reject_reason, 'status': 'rejected-original-retained'})
    rejected_cloak_path = 'assets/equipment/generated/sources/cloak-universal-b.png'
    if rejected_cloak_path not in rejected_sources:
        progress['rejectedGenerationAttempts'].append({'collectionId': rejected_cloak_id, 'source': rejected_cloak_path, 'reason': cloak_reason, 'status': 'rejected-original-retained'})
    rejected_trinket_path = 'assets/equipment/generated/sources/trinket-dark-relics-2.png'
    if rejected_trinket_path not in rejected_sources:
        progress['rejectedGenerationAttempts'].append({'collectionId': rejected_trinket_id, 'source': rejected_trinket_path, 'reason': trinket_reason, 'status': 'rejected-original-retained'})
    historical_attempts = [
        {'collectionId': 'shoulders:paladin:a', 'source': 'C:\\Users\\Nathan\\.codex\\generated_images\\01a1d654-7feb-7660-b086-c6256e25ed43\\exec-65179622-049a-4faf-90d2-b855ec8dfc0e.png', 'reason': 'Visible partially opaque brown/taupe backdrop and insufficient isolated transparency.', 'status': 'rejected-original-retained'},
        {'collectionId': 'shoulders:paladin:b', 'source': 'C:\\Users\\Nathan\\.codex\\generated_images\\01a1d654-7feb-7660-b086-c6256e25ed43\\exec-9b1f23d7-4b94-4737-96b2-5ac4f2e6440d.png', 'reason': 'Opaque simulated checkerboard; alpha transparency was absent.', 'status': 'rejected-original-retained'},
        {'collectionId': 'trinkets:sacred-relics:1', 'source': None, 'reason': 'Earlier generated sheet had a tinted checkerboard-like opaque background and failed alpha validation.', 'status': 'rejected-source-not-retained'},
        {'collectionId': 'trinkets:sacred-relics:1', 'source': None, 'reason': 'Sacred relic retry contained objects at or across cell boundaries; extraction would clip artwork.', 'status': 'rejected-source-not-retained'},
        {'collectionId': 'trinkets:sacred-relics:1', 'source': None, 'reason': 'Edited retry used an opaque pale background rather than valid isolated transparency.', 'status': 'rejected-source-not-retained'},
        {'collectionId': 'trinkets:sacred-relics:1', 'source': 'C:\\Users\\Nathan\\.codex\\generated_images\\01a1d654-7feb-7660-b086-c6256e25ed43\\exec-e917eac9-b570-4599-b7d3-0d06747e4f0f.png', 'reason': 'True alpha was present, but object pixels and edge effects crossed cell boundaries.', 'status': 'rejected-original-retained'},
    ]
    retained_rejections = {
        'exec-65179622-049a-4faf-90d2-b855ec8dfc0e.png': 'assets/equipment/generated/sources/rejected-shoulders-paladin-a.png',
        'exec-9b1f23d7-4b94-4737-96b2-5ac4f2e6440d.png': 'assets/equipment/generated/sources/rejected-shoulders-paladin-b.png',
        'exec-e917eac9-b570-4599-b7d3-0d06747e4f0f.png': 'assets/equipment/generated/sources/rejected-trinket-sacred-relics.png',
    }
    for entry in progress['rejectedGenerationAttempts']:
        source = entry.get('source')
        if source:
            basename = source.replace('\\', '/').rsplit('/', 1)[-1]
            if basename in retained_rejections:
                entry['source'] = retained_rejections[basename]
                entry['status'] = 'rejected-original-retained'
    for entry in historical_attempts:
        source = entry.get('source')
        if source:
            basename = source.replace('\\', '/').rsplit('/', 1)[-1]
            if basename in retained_rejections:
                entry['source'] = retained_rejections[basename]
                entry['status'] = 'rejected-original-retained'
    known_sources = {(entry.get('collectionId'), entry.get('source')) for entry in progress['rejectedGenerationAttempts'] if entry.get('source')}
    known_reasons = {(entry.get('collectionId'), entry.get('reason')) for entry in progress['rejectedGenerationAttempts'] if not entry.get('source')}
    for entry in historical_attempts:
        source_key = (entry['collectionId'], entry.get('source'))
        reason_key = (entry['collectionId'], entry['reason'])
        if entry.get('source') and source_key not in known_sources or not entry.get('source') and reason_key not in known_reasons:
            progress['rejectedGenerationAttempts'].append(entry)
            if entry.get('source'):
                known_sources.add(source_key)
            else:
                known_reasons.add(reason_key)
    unique_attempts = []
    seen_attempts = set()
    for entry in progress['rejectedGenerationAttempts']:
        key = (entry.get('collectionId'), entry.get('source')) if entry.get('source') else (entry.get('collectionId'), entry.get('reason'))
        if key not in seen_attempts:
            unique_attempts.append(entry)
            seen_attempts.add(key)
    progress['rejectedGenerationAttempts'] = unique_attempts
    for collection in progress['collections']:
        source = (collection.get('sourceSheet') or {}).get('path')
        if source:
            basename = source.replace('\\', '/').rsplit('/', 1)[-1]
            if basename in retained_rejections:
                collection['sourceSheet']['path'] = retained_rejections[basename]
    strategy['generationAttemptsRejected'] = len(progress['rejectedGenerationAttempts'])
    progress['notes'] = 'Progress is persistent. Original source sheets and rejected attempts are retained under assets/equipment/generated/sources. Only extracted RGBA artwork that passes clipping, transparency, dimensions and edge-padding validation is registered and deployed. Mechanical completion remains the release priority; unfinished artwork sheets are explicitly pending.'
    manifest['assets'].sort(key=lambda item: item['id'])
    ASSETS.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    PROGRESS.write_text(json.dumps(progress, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(json.dumps({'targetSheets': progress['counts']['sheets'], 'targetIcons': progress['counts']['icons'], 'newPaladinBracerIcons': 18, 'newPaladinBeltIcons': 9, 'acceptedUniversalCloakAndTrinketSheets': 2}, indent=2))


if __name__ == '__main__':
    main()
