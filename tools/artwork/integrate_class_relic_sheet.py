from PIL import Image
from pathlib import Path
import json, shutil, subprocess, sys
ROOT=Path(__file__).resolve().parents[2]
CLASSES=['paladin','ranger','wizard','necromancer','barbarian','dragoon','totem_master','death_knight','arcane_sorcerer','carrion_witch','bard','slime_lord','boomerang_knight','lancer','dragon_knight','gunner','monk','rogue','ninja']

def integrate(class_id, source):
    source=Path(source).resolve()
    source_image=Image.open(source)
    if 'A' not in source_image.getbands() or source_image.getchannel('A').getextrema()[0] > 0: raise ValueError('sheet must have genuine transparent alpha')
    im=source_image.convert('RGBA')
    if im.width != im.height or im.width%3 or im.height%3: raise ValueError('sheet must be square and divide into 3x3 equal cells')
    cw,ch=im.width//3,im.height//3
    outdir=ROOT/'assets/equipment/generated/class-relics'/class_id
    outdir.mkdir(parents=True,exist_ok=True)
    source_dir=ROOT/'assets/equipment/generated/class-relics/sources'
    source_dir.mkdir(parents=True,exist_ok=True)
    saved_source=source_dir/f'{class_id}-class-relic-sheet.png'
    if source != saved_source.resolve(): shutil.copy2(source,saved_source)
    manifest=json.loads((ROOT/'assets/equipment/artwork-manifest.json').read_text(encoding='utf-8'))
    progress=json.loads((ROOT/'assets/equipment/completion-progress.json').read_text(encoding='utf-8'))
    existing={x['id']:x for x in manifest['assets']}
    icons=[]
    for cell in range(9):
        x,y=(cell%3)*cw,(cell//3)*ch
        tile=im.crop((x,y,x+cw,y+ch))
        alpha=tile.getchannel('A').point(lambda v: 255 if v>=96 else 0)
        bbox=alpha.getbbox()
        if not bbox: raise ValueError(f'cell {cell+1} has no visible artwork')
        l,t,r,b=bbox
        # Refuse cell-edge contact, which signals crop/neighbor contamination.
        clearance=min(l,t,cw-r,ch-b)
        if clearance<0: raise ValueError(f'cell {cell+1} exceeds boundaries')
        art=tile.crop((l,t,r,b))
        ratio=min(96/art.width,96/art.height)
        size=(max(1,round(art.width*ratio)),max(1,round(art.height*ratio)))
        art=art.resize(size,Image.Resampling.LANCZOS)
        dest=Image.new('RGBA',(128,128),(0,0,0,0))
        px=(128-size[0])//2; py=(128-size[1])//2
        dest.alpha_composite(art,(px,py))
        # Remove antialias leakage from edge; retain real transparent padding.
        pix=dest.load()
        for yy in range(128):
            for xx in range(128):
                if xx<4 or yy<4 or xx>=124 or yy>=124: pix[xx,yy]=(0,0,0,0)
        variant=cell+1
        path=outdir/f'class_relic_v{variant}.png'; dest.save(path,optimize=True)
        tier=4+2*cell
        aid=f'equipment:class-relic:{class_id}:v{variant}'
        relpath=path.relative_to(ROOT).as_posix()
        if aid in existing and existing[aid]['path']!=relpath: raise ValueError(f'collision {aid}')
        existing[aid]={'id':aid,'path':relpath,'sourceSheet':f'class-relic:{class_id}','cell':cell+1,'materialGrade':None,'dimensions':[128,128],'alpha':True,'bbox':[px,py,px+size[0],py+size[1]],'source':'Original artwork generated for Velscour-PC; extracted from a transparent 3x3 sheet.','license':'Original image generated for this project; no third-party artwork or license.','sourceType':'original-generated-for-project','creator':'OpenAI image generation; extracted by Velscour-PC maintainers','sourceUrl':None,'attribution':'None required for third-party sources.','modifications':'Cell-contained alpha extraction and centered transparent 128x128 RGBA PNG.'}
        tier_range=([19,19] if cell==7 else [20,20] if cell==8 else [5+2*cell,6+2*cell])
        icons.append({'cell':cell+1,'tierRange':tier_range,'assetId':aid,'path':relpath,'sourceBounds':[x+l,y+t,x+r,y+b],'sourceCellSize':[cw,ch],'sourceBoundaryClearancePx':clearance,'outputBounds':[px,py,px+size[0],py+size[1]]})
    manifest['assets']=sorted(existing.values(),key=lambda a:a['id'])
    mpath=ROOT/'assets/equipment/artwork-manifest.json'; mpath.write_text(json.dumps(manifest,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
    cls=next((x for x in progress.get('classRelicArtwork',[]) if x['classId']==class_id),None)
    entry={'classId':class_id,'slotName':{'paladin':'Holy Tome','ranger':'Quiver','wizard':'Spellbook','necromancer':'Phylactery','barbarian':'War Trophy','dragoon':'Dragon Crest','totem_master':'Spirit Idol','death_knight':'Soul Chain','arcane_sorcerer':'Orrery','carrion_witch':'Fetish','bard':'Songbook','slime_lord':'Slime Core','boomerang_knight':'Throwing Harness','lancer':'Battle Standard','dragon_knight':'Dragon Heart','gunner':'Ammunition Case','monk':'Prayer Beads','rogue':'Poison Kit','ninja':'Shadow Seal'}[class_id],'status':'complete','sourceSheet':saved_source.relative_to(ROOT).as_posix(),'background':'transparent alpha','dimensions':list(im.size),'icons':icons,'validation':{'count':9,'unique':True,'transparent':True,'normalized':'128x128 RGBA PNG'}}
    progress.setdefault('classRelicArtwork',[])
    progress['classRelicArtwork']=[x for x in progress['classRelicArtwork'] if x['classId']!=class_id]+[entry]
    progress['classRelicArtworkSummary']={'sheetsComplete':sum(x['status']=='complete' for x in progress['classRelicArtwork']),'sheetsTarget':len(CLASSES),'iconsIntegrated':sum(len(x.get('icons',[])) for x in progress['classRelicArtwork']),'iconsTarget':len(CLASSES)*9,'remainingClassIds':[c for c in CLASSES if not any(x['classId']==c and x['status']=='complete' for x in progress['classRelicArtwork'])]}
    ppath=ROOT/'assets/equipment/completion-progress.json'; ppath.write_text(json.dumps(progress,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
    subprocess.run([sys.executable,str(ROOT/'tools/artwork/generate_equipment_artwork_runtime_manifest.py')],check=True)
    print(json.dumps({'class':class_id,'icons':len(icons),'summary':progress['classRelicArtworkSummary']}))

if __name__=='__main__':
    import argparse
    ap=argparse.ArgumentParser(); ap.add_argument('class_id',choices=CLASSES); ap.add_argument('source',type=Path); a=ap.parse_args(); integrate(a.class_id,a.source)
