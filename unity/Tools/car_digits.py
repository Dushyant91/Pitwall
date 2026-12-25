"""car_digits.py : the figures of the live display on the steering wheel -> Assets/Resources/car/digits.png (16 cells: 0-9, R, N, a full cell, spare)"""
from PIL import Image, ImageDraw, ImageFont
f = ImageFont.truetype('Assets/Resources/fonts/Titillium-Bold.ttf', 118); im = Image.new('L', (1024, 96)); d = ImageDraw.Draw(im)
for i, c in enumerate('0123456789RN'): x0, y0, x1, y1 = f.getbbox(c); t = Image.new('L', (x1 - x0, y1 - y0)); ImageDraw.Draw(t).text((-x0, -y0), c, 255, font=f); w = min(56, t.width); im.paste(t.resize((w, 86), Image.LANCZOS), (i * 64 + 32 - w // 2, 5))
d.rectangle((12 * 64, 0, 13 * 64 - 1, 95), fill=255); im.save('Assets/Resources/car/digits.png')
