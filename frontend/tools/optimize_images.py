#!/usr/bin/env python3
"""Rasmlarni oldindan optimallashtirish: img/opt/<nom>-<kenglik>.webp (320/640/1024).
Server `sharp` bo'lmasa ham /imgx orqali shu tayyor WebP variantlarni beradi. Ishlatish: python3 tools/optimize_images.py"""
import os, sys
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC, OUT = os.path.join(ROOT, "img"), os.path.join(ROOT, "img", "opt")
WIDTHS = (320, 640, 1024)
os.makedirs(OUT, exist_ok=True)
n = 0
for f in sorted(os.listdir(SRC)):
    base, ext = os.path.splitext(f)
    if ext.lower() not in (".jpg", ".jpeg", ".png"): continue
    try: im = Image.open(os.path.join(SRC, f))
    except Exception as e: print("o'tkazib yuborildi", f, e); continue
    im = im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") and "transparency" in im.info or im.mode == "RGBA" else "RGB")
    for w in WIDTHS:
        dst = os.path.join(OUT, f"{f}-{w}.webp")
        if os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(os.path.join(SRC, f)): continue
        r = im if im.width <= w else im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
        r.save(dst, "WEBP", quality=74, method=4); n += 1
print(f"{n} ta variant yaratildi → img/opt/")
