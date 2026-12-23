# 由 icon.svg 生成 icon.png / icon.ico（只在改图标时运行）
import asyncio, io, os
from PIL import Image
from playwright.sync_api import sync_playwright
d = os.path.dirname(os.path.abspath(__file__))
svg = open(os.path.join(d, 'icon.svg')).read()
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 512, 'height': 512})
    pg.set_content(f'<style>*{{margin:0}}svg{{width:512px;height:512px;display:block}}</style>{svg}')
    png = pg.screenshot(omit_background=True); b.close()
im = Image.open(io.BytesIO(png)).convert('RGBA'); im.save(os.path.join(d, 'icon.png'))
im.save(os.path.join(d, 'icon.ico'), sizes=[(s, s) for s in (16, 24, 32, 48, 64, 128, 256)])
