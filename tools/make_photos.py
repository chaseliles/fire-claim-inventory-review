#!/usr/bin/env python3
"""Turn original photos (photos-original/<drive-file-id>.jpg) into web copies the site serves from photoBase:
   site/photos/<id>-800.jpg (cards) and site/photos/<id>-full.jpg (zoom viewer, max 2000 px).
   Usage: python3 tools/make_photos.py [src_dir] [dst_dir]"""
import os, sys, glob
from PIL import Image, ImageOps
here = os.path.dirname(os.path.abspath(__file__))
src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, '..', 'photos-original')
dst = sys.argv[2] if len(sys.argv) > 2 else os.path.join(here, '..', 'site', 'photos')
os.makedirs(dst, exist_ok=True)
done = 0
for f in glob.glob(os.path.join(src, '*')):
    pid = os.path.splitext(os.path.basename(f))[0]
    for suffix, size, q in (('-800', 800, 78), ('-full', 2000, 82)):
        out = os.path.join(dst, pid + suffix + '.jpg')
        if os.path.exists(out): continue
        im = ImageOps.exif_transpose(Image.open(f)).convert('RGB')  # also drops EXIF (GPS) from the copies
        im.thumbnail((size, size)); im.save(out, quality=q, optimize=True)
    done += 1
print('processed', done, 'photos into', dst)
