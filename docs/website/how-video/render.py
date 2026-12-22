"""Renders web/public/how/offer-purchase.mp4: the 15 second "how to buy with an offer" motion graphic on Home.

Built from real 500x940 phone captures of the store (screens/), with taps, captions and page pushes drawn on top.
Needs Python 3 with Pillow and numpy, ffmpeg, and the Inter font (.otf, set INTER_DIR if it is not in the default place).

    python3 docs/website/how-video/render.py            # writes web/public/how/offer-purchase.mp4
    python3 docs/website/how-video/render.py out.mp4 stills   # a few test frames next to this script instead

When a screen changes, capture it again at 500x940 and keep the tap points in PATH, FIELDS and HIGHLIGHTS in step.
"""
import math, os, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H, FPS, DUR = 1440, 990, 30, 15.0
HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, 'screens') + '/'
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', '..', '..', 'web', 'public', 'how', 'offer-purchase.mp4')
SW, SH = 500, 940                       # screen capture size
SCALE = 780 / SH                         # screen in frame
PW, PH = round(SW * SCALE), round(SH * SCALE)
PX, PY = 980 - PW // 2, (H - PH) // 2   # screen top-left in frame
BEZ = 12

CREAM = (244, 240, 233)
GOLD = (227, 207, 168)
FONT = os.environ.get('INTER_DIR', '/usr/share/fonts/opentype/inter/')  # Inter + Inter Display .otf files
f_title = ImageFont.truetype(FONT + 'InterDisplay-Medium.otf', 60)
f_sub = ImageFont.truetype(FONT + 'Inter-Regular.otf', 23)
f_mono = ImageFont.truetype(FONT + 'Inter-Medium.otf', 15)
f_mark = ImageFont.truetype(FONT + 'Inter-Medium.otf', 15)

def load(n):
    return Image.open(RAW + n).convert('RGB')

offers = load('01-offers.png')
ptop, pscr = load('02-product-top.png'), load('03-product-scrolled.png')
size_m, added = load('04-size-m.png'), load('05-added.png')
bag = load('06-bag.png')
co_empty, co_filled = load('07-checkout-empty.jpg'), load('08-checkout-filled.png')
co_sum, co_press = load('09-checkout-summary.png'), load('10-checkout-press.jpg')

PROD_OFF = 822                                     # 03 starts at y=822 of 02 (found by matching rows)
prod_strip = Image.new('RGB', (SW, PROD_OFF + SH))
prod_strip.paste(ptop.crop((0, 0, SW, PROD_OFF)), (0, 0)); prod_strip.paste(pscr, (0, PROD_OFF))
co_strip = Image.new('RGB', (SW, SH * 2)); co_strip.paste(co_filled, (0, 0)); co_strip.paste(co_sum, (0, SH))
shirt_photo = ptop.crop((20, 708, 128, 844))       # gallery thumb of the mustard shirt

# ---------- easing helpers
def clamp(x, a=0.0, b=1.0): return max(a, min(b, x))
def prog(t, a, b): return clamp((t - a) / (b - a)) if b > a else float(t >= a)
def ease(x): return x * x * (3 - 2 * x)
def ease_out(x): return 1 - (1 - x) ** 3
def ease_io(x): return 4 * x ** 3 if x < .5 else 1 - (-2 * x + 2) ** 3 / 2
def lerp(a, b, x): return a + (b - a) * x

# ---------- background (static)
yy, xx = np.mgrid[0:H, 0:W]
d = np.sqrt(((xx - W * .6) / (W * 1.2)) ** 2 + ((yy - H * .35) / (H * .9)) ** 2)
stops = [(0, (58, 53, 47)), (.55, (38, 35, 31)), (1, (23, 21, 19))]
bg = np.zeros((H, W, 3))
for i in range(3):
    bg[..., i] = np.interp(d, [s[0] for s in stops], [s[1][i] for s in stops])
bg += np.random.default_rng(7).normal(0, 1.4, bg.shape)  # dither: no rings in the dark gradient
BG = Image.fromarray(np.clip(bg + .5, 0, 255).astype(np.uint8))

# phone body + shadow (static)
phone = Image.new('RGBA', (W, H), (0, 0, 0, 0))
sh = Image.new('L', (W, H), 0)
ImageDraw.Draw(sh).rounded_rectangle((PX - BEZ, PY - BEZ + 26, PX + PW + BEZ, PY + PH + BEZ + 26), 56, fill=150)
sh = sh.filter(ImageFilter.GaussianBlur(34))
phone.paste((0, 0, 0, 255), (0, 0), sh)
pd = ImageDraw.Draw(phone)
pd.rounded_rectangle((PX - BEZ, PY - BEZ, PX + PW + BEZ, PY + PH + BEZ), 56, fill=(16, 15, 14, 255), outline=(244, 240, 233, 38), width=2)
SCREEN_MASK = Image.new('L', (PW, PH), 0)
ImageDraw.Draw(SCREEN_MASK).rounded_rectangle((0, 0, PW - 1, PH - 1), 44, fill=255)

def to_frame(x, y):
    return PX + x * SCALE, PY + y * SCALE

# ---------- screen content at time t (500x940)
T_PUSH1, T_PUSH2, T_PUSH3 = 1.9, 6.45, 9.45
PUSH = .4

def blur_crop(strip, s, v):
    """A screen-sized crop at offset s, with a light vertical motion blur for speed v (px per frame)."""
    n = max(1, min(13, int(abs(v) / 3)))
    ks = [(k / (n - 1) - .5) * abs(v) * .5 if n > 1 else 0 for k in range(n)]
    acc = sum(np.asarray(strip.crop((0, int(s + k), SW, int(s + k) + SH)), dtype=np.float32) for k in ks)
    return Image.fromarray((acc / len(ks)).astype(np.uint8))

def product_screen(t):
    s = PROD_OFF * ease_io(prog(t, 2.9, 3.8))
    if t >= 5.25: return added
    if t >= 4.45: return size_m
    if s >= PROD_OFF - .5: return pscr
    # motion blur while scrolling
    v = PROD_OFF * (ease_io(prog(t + 1 / 60, 2.9, 3.8)) - ease_io(prog(t - 1 / 60, 2.9, 3.8)))
    return blur_crop(prod_strip, s, v)

FIELDS = [((20, 245, 480, 295), 10.05, 10.45), ((20, 333, 480, 383), 10.5, 10.9),
          ((20, 653, 480, 703), 10.95, 11.35), ((20, 802, 244, 852), 11.4, 11.7)]

def checkout_screen(t):
    s = SH * ease_io(prog(t, 11.85, 12.55))
    if s <= 0:
        img = co_empty.copy()
        for (x0, y0, x1, y1), a, b in FIELDS:
            p = prog(t, a, b)
            if p > 0:
                cut = int(lerp(x0 + 14, x1 - 14, p))
                img.paste(co_filled.crop((x0, y0, cut, y1)), (x0, y0))
                if p >= 1: img.paste(co_filled.crop((x0, y0, x1, y1)), (x0, y0))
        return img
    if s >= SH - .5:
        return co_press if 13.5 <= t < 13.78 else co_sum
    v = SH * (ease_io(prog(t + 1 / 60, 11.85, 12.55)) - ease_io(prog(t - 1 / 60, 11.85, 12.55)))
    return blur_crop(co_strip, s, v)

def page_at(t):
    if t < T_PUSH1 + PUSH:
        return offers, (product_screen(t) if t >= T_PUSH1 else None), prog(t, T_PUSH1, T_PUSH1 + PUSH)
    if t < T_PUSH2:
        return product_screen(t), None, 0
    if t < T_PUSH2 + PUSH:
        return product_screen(t), bag, prog(t, T_PUSH2, T_PUSH2 + PUSH)
    if t < T_PUSH3:
        return bag, None, 0
    if t < T_PUSH3 + PUSH:
        return bag, checkout_screen(t), prog(t, T_PUSH3, T_PUSH3 + PUSH)
    return checkout_screen(t), None, 0

def compose_screen(t):
    old, new, p = page_at(t)
    if new is None:
        return old.copy()
    e = ease_out(p)
    out = Image.new('RGB', (SW, SH))
    o = old.copy()
    o = Image.blend(o, Image.new('RGB', (SW, SH), (20, 19, 18)), .35 * e)
    out.paste(o, (int(-SW * .3 * e), 0))
    out.paste(new, (int(SW * (1 - e)), 0))
    return out

# ---------- highlights drawn on the screen (screen coords)
HIGHLIGHTS = [((28, 480, 472, 510), 7.3, 9.1), ((28, 305, 472, 330), 12.6, 13.4), ((28, 365, 472, 398), 12.75, 13.45)]

def draw_highlights(img, t):
    d = ImageDraw.Draw(img, 'RGBA')
    for (x0, y0, x1, y1), a, b in HIGHLIGHTS:
        if a <= t <= b:
            p = ease_out(prog(t, a, a + .35)) * (1 - prog(t, b - .3, b))
            pad = lerp(14, 4, ease_out(prog(t, a, a + .35)))
            d.rounded_rectangle((x0 - pad, y0 - pad, x1 + pad, y1 + pad), 10,
                                fill=(140, 106, 60, int(34 * p)), outline=(140, 106, 60, int(230 * p)), width=2)

# ---------- the finger: path keyframes in screen coords, plus taps
PATH = [  # (time, x, y)
    (0.55, 400, 760), (1.35, 131, 400), (1.9, 131, 400), (2.35, 300, 640),
    (3.75, 300, 640), (4.3, 62, 313), (4.55, 62, 313), (5.05, 250, 387), (5.3, 250, 387),
    (6.1, 181, 438), (6.45, 181, 438), (6.9, 330, 760),
    (8.55, 330, 760), (9.1, 250, 653), (9.45, 250, 653), (9.85, 150, 270),
    (10.1, 150, 270), (11.7, 330, 560), (12.9, 330, 560), (13.4, 250, 470), (14.2, 250, 470),
]
TAPS = [1.5, 4.4, 5.2, 6.3, 9.2, 10.0, 13.55]
VISIBLE = [(0.55, 2.2), (3.6, 6.6), (8.4, 9.6), (9.75, 14.3)]

def finger_at(t):
    if t <= PATH[0][0]: return PATH[0][1:]
    for (t0, x0, y0), (t1, x1, y1) in zip(PATH, PATH[1:]):
        if t0 <= t <= t1:
            e = ease_io(prog(t, t0, t1)); return lerp(x0, x1, e), lerp(y0, y1, e)
    return PATH[-1][1:]

def finger_alpha(t):
    a = 0
    for s, e in VISIBLE:
        a = max(a, prog(t, s, s + .25) * (1 - prog(t, e - .25, e)))
    return a

def draw_finger(frame, t):
    a = finger_alpha(t)
    d = ImageDraw.Draw(frame, 'RGBA')
    for tp in TAPS:            # ripples
        p = prog(t, tp, tp + .6)
        if 0 < p < 1:
            fx, fy = to_frame(*finger_at(tp))
            r = lerp(20, 70, ease_out(p))
            d.ellipse((fx - r, fy - r, fx + r, fy + r), outline=(255, 255, 255, int(200 * (1 - p))), width=3)
    if a <= 0: return
    fx, fy = to_frame(*finger_at(t))
    press = 0
    for tp in TAPS:
        press = max(press, 1 - abs(t - tp) / .12) if abs(t - tp) < .12 else press
    r = 21 * (1 - .22 * press)
    sh = Image.new('RGBA', frame.size, (0, 0, 0, 0))
    ImageDraw.Draw(sh).ellipse((fx - r, fy - r + 6, fx + r, fy + r + 6), fill=(0, 0, 0, int(90 * a)))
    frame.alpha_composite(sh.filter(ImageFilter.GaussianBlur(7)))
    d.ellipse((fx - r, fy - r, fx + r, fy + r), fill=(255, 255, 255, int((95 + 80 * press) * a)), outline=(255, 255, 255, int(235 * a)), width=3)

def draw_fly(frame, t):
    p = prog(t, 5.25, 5.85)
    if not 0 < p < 1: return
    sx, sy = to_frame(250, 387); ex, ey = to_frame(360, 32)
    e = ease_io(p)
    x = lerp(sx, ex, e); y = lerp(sy, ey, e) - math.sin(p * math.pi) * 110
    s = lerp(1.0, .25, e)
    im = shirt_photo.resize((max(4, int(84 * s)), max(4, int(106 * s))), Image.LANCZOS).convert('RGBA')
    m = Image.new('L', im.size, 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, im.size[0] - 1, im.size[1] - 1), 8, fill=int(255 * (1 - prog(p, .85, 1))))
    frame.paste(im, (int(x - im.size[0] / 2), int(y - im.size[1] / 2)), m)

# ---------- captions
CAPS = [
    (0.0, 2.2, '01', 'Open Offers', 'Linen week: 15% off linen shirts'),
    (2.2, 4.3, '02', 'Pick your shirt', 'NT linen-cotton shirt, Rs 5,950'),
    (4.3, 6.6, '03', 'Choose a size, add it', 'Size M goes into your bag'),
    (6.6, 9.6, '04', 'The offer applies itself', 'Linen week takes Rs 893 off'),
    (9.6, 15.0, '05', 'Check out', 'Your details, then Place order'),
]
CX, CY = 150, 430

def tracked(d, xy, text, font, fill, track=0.0):
    x, y = xy
    for ch in text:
        d.text((x, y), ch, font=font, fill=fill)
        x += font.getlength(ch) + track

def wrap(text, font, maxw, track):
    words, lines, cur = text.split(), [], ''
    for w in words:
        test = (cur + ' ' + w).strip()
        if sum(font.getlength(c) + track for c in test) > maxw and cur: lines.append(cur); cur = w
        else: cur = test
    lines.append(cur); return lines

def draw_captions(frame, t, master):
    layer = Image.new('RGBA', frame.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    tracked(d, (CX, 128), 'HOARD LAVISH', f_mark, CREAM + (int(210 * master),), 4.2)
    for i, (a, b, n, title, sub) in enumerate(CAPS):
        pin = ease_out(prog(t, a + .05, a + .5)) if a > 0 else 1
        pout = 1 - ease(prog(t, b - .3, b)) if b < DUR else 1
        al = pin * pout * master
        if al <= 0.01 or not (a - .1 <= t <= b + .1): continue
        dy = (1 - pin) * 26 - (1 - pout) * 16
        tracked(d, (CX, CY - 40 + dy), f'{n} / 05', f_mono, CREAM + (int(140 * al),), 2.2)
        lines = wrap(title, f_title, 520, -1.6)
        y = CY + dy
        for ln in lines:
            tracked(d, (CX, y), ln, f_title, CREAM + (int(255 * al),), -1.6); y += 66
        tracked(d, (CX, y + 14), sub, f_sub, CREAM + (int(170 * al),), 0)
    # progress
    total_w, gap = 470, 8
    seg = (total_w - gap * 4) / 5
    for i, (a, b, *_rest) in enumerate(CAPS):
        x0 = CX + i * (seg + gap)
        d.rectangle((x0, 838, x0 + seg, 839), fill=CREAM + (int(60 * master),))
        p = prog(t, a, b)
        if p > 0: d.rectangle((x0, 838, x0 + seg * p, 839), fill=CREAM + (int(235 * master),))
    frame.alpha_composite(layer)

# ---------- frame
def frame_at(t):
    master = ease_out(prog(t, 0, .5)) * (1 - ease(prog(t, 14.45, 15.0)))
    f = BG.convert('RGBA')
    scene = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    scene.alpha_composite(phone)
    scr = compose_screen(t)
    draw_highlights(scr, t)
    scene.paste(scr.resize((PW, PH), Image.LANCZOS), (PX, PY), SCREEN_MASK)
    draw_fly(scene, t)
    draw_finger(scene, t)
    rise = int((1 - ease_out(prog(t, 0, .7))) * 30)
    if rise: scene = scene.transform(scene.size, Image.AFFINE, (1, 0, 0, 0, 1, -rise))
    if master < 1:
        a = scene.getchannel('A').point(lambda v: int(v * master)); scene.putalpha(a)
    f.alpha_composite(scene)
    draw_captions(f, t, master)
    return f.convert('RGB')

if __name__ == '__main__':
    if len(sys.argv) > 2 and sys.argv[2] == 'stills':
        for ts in [0.3, 1.5, 2.6, 3.4, 4.4, 5.5, 6.65, 7.8, 9.2, 10.6, 12.2, 13.0, 13.6, 14.8]:
            frame_at(ts).save(os.path.join(HERE, f'still-{ts:05.2f}.png'))
        sys.exit()
    ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                           '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', OUT], stdin=subprocess.PIPE)
    n = int(DUR * FPS)
    for i in range(n):
        ff.stdin.write(frame_at(i / FPS).tobytes())
    ff.stdin.close(); ff.wait()
    print('done', OUT)
