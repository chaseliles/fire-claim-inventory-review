#!/usr/bin/env python3
"""First-pass CLEAN vs REPLACE suggestion for each inventory row, from its item name, description and
damage notes. Rules of thumb used in smoke/fire contents claims:
  water or heat damage -> replace; electronics -> replace (soot gets inside); soft/porous goods -> replace
  (smoke odor stays in fibers); holiday decor and painted/glitter finishes -> replace; hard non-porous
  items (glass, ceramic, metal, hard plastic) with surface soot only -> clean.
Usage: python3 tools/clean_replace.py items.csv > suggestions.csv
items.csv needs columns: num,item,desc,damage,value   (a human always reviews the result)"""
import csv, re, sys, collections

WATER = ['water', 'liquid', 'wet', 'rust', 'mold', 'mildew', 'moist', 'damp', 'soak', 'puddl', 'swollen', 'swell']
HEAT = ['melt', 'charr', 'burn', 'scorch', 'heat', 'warp', 'deform', 'craz', 'crack', 'broken', 'fused', 'blister', 'bubbl', 'singe']
ORN = ['ornament', 'glitter', 'flock', 'tinsel', 'sequin', 'painted', 'bauble', 'garland', 'wreath', 'floral', 'iridescent', 'mercury']
SOFT = ['fabric', 'felt', 'fur', 'cloth', 'plush', 'pillow', 'ribbon', 'yarn', 'lace', 'paper', 'cardboard', 'book', 'rug', 'curtain',
        'towel', 'blanket', 'stuffed', 'burlap', 'rope', 'wicker', 'basket', 'foam', 'canvas', 'linen', 'cotton', 'wool', 'velvet',
        'quilt', 'throw', 'doll', 'bag', 'box', 'wood', 'mdf', 'frame', 'shade', 'candle', 'leather', 'clothing', 'shoe', 'toy']
ELEC = ['light', 'lamp', 'timer', 'adapter', 'cord', 'battery', 'electronic', 'extension', 'led', 'motor', 'speaker', 'plug',
        'remote', 'charger', 'projector', 'inflatable', 'animated', 'fan', 'clock', 'radio', 'drill', 'cordless']
HARD = ['glass', 'ceramic', 'porcelain', 'stoneware', 'crystal', 'metal', 'steel', 'stainless', 'iron', 'aluminum', 'brass',
        'copper', 'enamel', 'pyrex', 'mug', 'plate', 'bowl', 'platter', 'dish', 'vase', 'jar', 'pan', 'pot', 'utensil', 'tray', 'tool']
CONT = ['tote', 'storage bin', 'plastic bin', 'storage case', 'storage container', 'plastic container', 'storage tub']
HOL = ['christmas', 'xmas', 'santa', 'easter', 'halloween', 'thanksgiving', 'pumpkin', 'snowman', 'reindeer', 'nativity',
       'holiday', 'nutcracker', 'advent', 'seasonal']

def has(text, words):
    return next((w for w in words if re.search(r'\b' + w, text)), None)

def classify(item, desc, dmg):
    it, ds, dm = item.lower(), desc.lower(), dmg.lower(); t = f'{it} {ds} {dm}'
    if (w := has(dm + ' ' + ds, WATER)): return 'REPLACE', f'water/liquid damage noted ({w})'
    if (w := has(dm, HEAT)): return 'REPLACE', f'heat damage noted ({w})'
    if has(it, CONT) and not has(it, ['basket', 'bag', 'fabric', 'cover']): return 'CLEAN', 'hard plastic container, no melt or water noted'
    if has(t, HOL): return 'REPLACE', 'holiday decor finishes rarely restore after smoke'
    if has(t, ORN): return 'REPLACE', "paint/glitter finishes can't take wet cleaning"
    if has(it, ELEC): return 'REPLACE', 'electrical/electronic; soot gets inside'
    if (w := has(it, SOFT)): return 'REPLACE', f'soft/porous goods ({w}); smoke odor stays in fibers'
    if (w := has(it, HARD) or has(t, ['glass', 'ceramic', 'porcelain', 'metal'])): return 'CLEAN', f'hard non-porous ({w}); surface soot only'
    return 'REPLACE (unsure)', 'material unclear; default replace, needs review'

if __name__ == '__main__':
    rows = list(csv.DictReader(open(sys.argv[1], newline='')))
    out = csv.writer(sys.stdout); out.writerow(['num', 'item', 'value', 'suggestion', 'reason'])
    tot = collections.defaultdict(lambda: [0, 0.0])
    for r in rows:
        tag, why = classify(r.get('item', ''), r.get('desc', ''), r.get('damage', ''))
        v = float(r.get('value') or 0); tot[tag][0] += 1; tot[tag][1] += v
        out.writerow([r.get('num'), r.get('item'), v, tag, why])
    print({k: (c, round(s, 2)) for k, (c, s) in tot.items()}, file=sys.stderr)
