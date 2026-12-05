#!/usr/bin/env python3
"""Build fictional sample data for the demo: test/sample-sheet.json (the inventory tab, as the
mock server reads it) and placeholder photos in test/photos/. Nothing here is real claim data."""
import json, os, random, hashlib
from PIL import Image, ImageDraw, ImageFont

random.seed(7)
HERE = os.path.dirname(os.path.abspath(__file__))
TEST = os.path.join(HERE, '..', 'test')
PHOTOS = os.path.join(TEST, 'photos'); os.makedirs(PHOTOS, exist_ok=True)
LOCS = ["Alex's storage", "Jordan's storage", "Carport", "Greenhouse"]
ITEMS = [  # name, price, description, damage, clean/replace, reason
 ("Wreath storage cover (fabric)", 24.95, "Red fabric wreath cover with a clear window", "Heavy soot on fabric; window soiled", "REPLACE", "soft/porous goods; smoke odor in fibers"),
 ("Glass ornament set (24 ct)", 32.99, "Assorted shatterproof and glass ball ornaments in a tray box", "Soot film on finish; box charred at one corner", "REPLACE", "painted finish can't take wet cleaning"),
 ("Stainless stock pot, 12 qt", 59.99, "Stainless steel stock pot with lid", "Surface soot only", "CLEAN", "hard non-porous; surface soot only"),
 ("Cordless drill kit, 20V", 129.00, "Drill/driver with two batteries, charger and case", "Soot inside vents; case warped", "REPLACE", "electrical; soot gets inside"),
 ("Plastic storage tote, 27 gal", 14.98, "Black/yellow lidded tote", "Light surface soot", "CLEAN", "hard plastic container, wash"),
 ("Ceramic serving platter", 38.00, "16 in white ceramic platter", "Smoke film", "CLEAN", "hard non-porous"),
 ("Throw blanket, fleece", 19.99, "50 x 60 in fleece throw", "Smoke odor, soot stains", "REPLACE", "soft goods; smoke odor in fibers"),
 ("LED string lights, 100 ct", 12.49, "Warm white LED mini lights, green wire", "Wire jacket melted in spots", "REPLACE", "heat damage noted (melt)"),
 ("Folding camp chair", 34.99, "Steel frame, polyester seat, cup holder", "Seat fabric scorched", "REPLACE", "heat damage noted (scorch)"),
 ("Cast iron skillet, 12 in", 44.95, "Pre-seasoned cast iron skillet", "Soot and surface rust", "REPLACE", "water/liquid damage noted (rust)"),
 ("Garden hose, 50 ft", 29.99, "5/8 in rubber garden hose", "Melted section near coupling", "REPLACE", "heat damage noted (melt)"),
 ("Picture frame set (5)", 27.50, "Black wood frames, assorted sizes", "Soot on glass and wood", "REPLACE", "porous wood finish"),
 ("Hand tool set, 120 pc", 79.99, "Mechanics tool set in blow-mold case", "Soot film on tools; case warped", "CLEAN", "hard non-porous tools; replace case"),
 ("Artificial tree, 7.5 ft", 189.00, "Pre-lit artificial Christmas tree", "Heavy soot, melted tips", "REPLACE", "holiday decor; heat damage"),
 ("Glass vase, 12 in", 22.00, "Clear cylinder vase", "Smoke film", "CLEAN", "hard non-porous"),
 ("Box fan, 20 in", 27.97, "3-speed box fan", "Soot in motor housing", "REPLACE", "electrical; soot gets inside"),
 ("Cookbook collection (8)", 96.00, "Assorted hardcover cookbooks", "Water and smoke damage", "REPLACE", "water/liquid damage noted"),
 ("Metal shelving unit, 5 tier", 89.00, "Steel wire shelving, 48 x 18 x 72 in", "Surface soot", "CLEAN", "hard non-porous metal"),
 ("Wicker basket set (3)", 36.99, "Nesting wicker baskets with liners", "Smoke odor, soot", "REPLACE", "porous natural fiber"),
 ("Table lamp", 45.00, "Ceramic base lamp with linen shade", "Shade stained, soot in socket", "REPLACE", "electrical; fabric shade"),
]
rows = [['TOTAL', '', '=SUM(C3:C200)', '', '', '', '', '', '', '', ''],
        ['#', 'Item', 'Replacement Value (USD)', 'Description', 'Qty', 'Damage', 'Photo', 'Value source', 'Room/Location', 'Clean/Replace', 'Clean/Replace reason']]
ids = []
try: font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 34)
except Exception: font = ImageFont.load_default()
n = 0
for rep in range(3):  # three "rooms" worth of items
    for name, price, desc, dmg, cr, why in ITEMS:
        n += 1
        loc = LOCS[(n + rep) % len(LOCS)]
        pid = 'SAMPLE' + hashlib.sha1(f'{n}'.encode()).hexdigest()[:22]
        ids.append(pid)
        hue = (n * 47) % 360
        im = Image.new('RGB', (1200, 900), tuple(int(60 + 40 * ((hue >> s) & 3)) for s in (0, 2, 4)))
        d = ImageDraw.Draw(im)
        d.rectangle([40, 40, 1160, 860], outline=(240, 236, 228), width=6)
        d.text((80, 380), f'SAMPLE PHOTO #{n}', fill=(255, 255, 255), font=font)
        d.text((80, 440), name[:40], fill=(240, 236, 228), font=font)
        for suffix, size in (('-800', 800), ('-full', 1200)):
            c = im.copy(); c.thumbnail((size, size)); c.save(os.path.join(PHOTOS, pid + suffix + '.jpg'), quality=70)
        p = round(price * (1 + 0.1 * rep), 2) if n > 1 else price
        rows.append([float(n), name if rep == 0 else f'{name} ({["", "set B", "set C"][rep]})', p, desc, float(1 + (n % 3 == 0)),
                     dmg, f'https://drive.google.com/file/d/{pid}/view', f'Sample value source: example retailer listing, ${p}',
                     loc, cr, why])
json.dump(rows, open(os.path.join(TEST, 'sample-sheet.json'), 'w'), indent=1)
json.dump(ids, open(os.path.join(TEST, 'photo-ids.json'), 'w'))
print(f'wrote {n} fictional items and {len(ids)} placeholder photos')
