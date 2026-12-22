"""Renders the 15 second "how to buy with an offer" motion graphics for the "How buying works" slot on Home.

Two versions, made from real captures of the store (design preview, sample offer "Linen week 15% off"):
  phone    web/public/how/offer-purchase-phone.mp4    1080x1350, phone frame, finger taps   (screens-phone/, 500x940)
  desktop  web/public/how/offer-purchase-desktop.mp4  1440x990, browser window, mouse clicks (screens-desktop/, 1389x868)

Needs Python 3 with Pillow and numpy, ffmpeg, and the Inter font (.otf; set INTER_DIR if it is not in the default place).

    python3 docs/website/how-video/render.py phone|desktop|both     # writes the mp4s and their posters
    python3 docs/website/how-video/render.py phone stills          # a few test frames next to this script

When a page changes, capture it again at the same size and keep the click points (PATH, FIELDS, HIGHLIGHTS) in step.
"""
import math, os, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
PUBLIC = os.path.join(HERE, '..', '..', '..', 'web', 'public', 'how')
FPS, DUR = 30, 15.0
CREAM = (244, 240, 233)
FONT = os.environ.get('INTER_DIR', '/usr/share/fonts/opentype/inter/')

def font(name, size): return ImageFont.truetype(FONT + name, size)

# ---------- easing
def clamp(x, a=0.0, b=1.0): return max(a, min(b, x))
def prog(t, a, b): return clamp((t - a) / (b - a)) if b > a else float(t >= a)
def ease(x): return x * x * (3 - 2 * x)
def ease_out(x): return 1 - (1 - x) ** 3
def ease_io(x): return 4 * x ** 3 if x < .5 else 1 - (-2 * x + 2) ** 3 / 2
def lerp(a, b, x): return a + (b - a) * x

def background(W, H):
    yy, xx = np.mgrid[0:H, 0:W]
    d = np.sqrt(((xx - W * .6) / (W * 1.2)) ** 2 + ((yy - H * .35) / (H * .9)) ** 2)
    stops = [(0, (58, 53, 47)), (.55, (38, 35, 31)), (1, (23, 21, 19))]
    bg = np.zeros((H, W, 3))
    for i in range(3):
        bg[..., i] = np.interp(d, [s[0] for s in stops], [s[1][i] for s in stops])
    bg += np.random.default_rng(7).normal(0, 1.4, bg.shape)  # dither: no rings in the dark gradient
    return Image.fromarray(np.clip(bg + .5, 0, 255).astype(np.uint8))

def tracked(d, xy, text, f, fill, track=0.0):
    x, y = xy
    for ch in text:
        d.text((x, y), ch, font=f, fill=fill)
        x += f.getlength(ch) + track

def tracked_len(text, f, track): return sum(f.getlength(c) + track for c in text) - track

def blur_crop(strip, s, v, w, h):
    """A screen-sized crop at offset s, with a light vertical motion blur for speed v (px per frame)."""
    n = max(1, min(13, int(abs(v) / 3)))
    ks = [(k / (n - 1) - .5) * abs(v) * .5 if n > 1 else 0 for k in range(n)]
    acc = sum(np.asarray(strip.crop((0, int(s + k), w, int(s + k) + h)), dtype=np.float32) for k in ks)
    return Image.fromarray((acc / len(ks)).astype(np.uint8))

CAPS_TEXT = [('01', 'Open Offers', 'Linen week: 15% off linen shirts'),
             ('02', 'Pick your shirt', 'NT linen-cotton shirt, Rs 5,950'),
             ('03', 'Choose a size, add it', 'Size M goes into your bag'),
             ('04', 'The offer applies itself', 'Linen week takes Rs 893 off'),
             ('05', 'Check out', 'Your details, then Place order')]


class Video:
    """Shared timeline machinery: the screen at time t, highlights, the pointer, captions."""
    W = H = 0
    SW = SH = 0
    PATH, TAPS, VISIBLE, HIGHLIGHTS, FIELDS, CAP_TIMES = [], [], [], [], [], []

    def __init__(self):
        self.BG = background(self.W, self.H)
        self.scale = self.PW / self.SW
        self.mask = Image.new('L', (self.PW, self.PH), 0)
        ImageDraw.Draw(self.mask).rounded_rectangle((0, 0, self.PW - 1, self.PH - 1), self.SCREEN_RADIUS, fill=255)
        self.device = self.draw_device()

    def to_frame(self, x, y): return self.PX + x * self.scale, self.PY + y * self.scale

    def type_fields(self, empty, filled, t):
        img = empty.copy()
        for (x0, y0, x1, y1), a, b in self.FIELDS:
            p = prog(t, a, b)
            if p >= 1: img.paste(filled.crop((x0, y0, x1, y1)), (x0, y0))
            elif p > 0:
                cut = int(lerp(x0 + 14, x1 - 14, p)); img.paste(filled.crop((x0, y0, cut, y1)), (x0, y0))
        return img

    def draw_highlights(self, img, t):
        d = ImageDraw.Draw(img, 'RGBA')
        for (x0, y0, x1, y1), a, b in self.HIGHLIGHTS:
            if a <= t <= b:
                p = ease_out(prog(t, a, a + .35)) * (1 - prog(t, b - .3, b))
                pad = lerp(14, 4, ease_out(prog(t, a, a + .35)))
                d.rounded_rectangle((x0 - pad, y0 - pad, x1 + pad, y1 + pad), 10,
                                    fill=(140, 106, 60, int(34 * p)), outline=(140, 106, 60, int(230 * p)), width=2)

    def pointer_at(self, t):
        P = self.PATH
        if t <= P[0][0]: return P[0][1:]
        for (t0, x0, y0), (t1, x1, y1) in zip(P, P[1:]):
            if t0 <= t <= t1:
                e = ease_io(prog(t, t0, t1)); return lerp(x0, x1, e), lerp(y0, y1, e)
        return P[-1][1:]

    def pointer_alpha(self, t):
        return max(prog(t, s, s + .25) * (1 - prog(t, e - .25, e)) for s, e in self.VISIBLE)

    def press(self, t):
        return max([1 - abs(t - tp) / .12 for tp in self.TAPS if abs(t - tp) < .12] or [0])

    def draw_ripples(self, d, t, r0, r1):
        for tp in self.TAPS:
            p = prog(t, tp, tp + .6)
            if 0 < p < 1:
                fx, fy = self.to_frame(*self.pointer_at(tp))
                r = lerp(r0, r1, ease_out(p))
                d.ellipse((fx - r, fy - r, fx + r, fy + r), outline=(255, 255, 255, int(200 * (1 - p))), width=3)

    def draw_fly(self, frame, t):
        (a, b), (sx, sy), (ex, ey), size = self.FLY
        p = prog(t, a, b)
        if not 0 < p < 1: return
        sx, sy = self.to_frame(sx, sy); ex, ey = self.to_frame(ex, ey)
        e = ease_io(p)
        x = lerp(sx, ex, e); y = lerp(sy, ey, e) - math.sin(p * math.pi) * size[1]
        s = lerp(1.0, .25, e)
        im = self.fly_img.resize((max(4, int(size[0] * s)), max(4, int(size[1] * s))), Image.LANCZOS).convert('RGBA')
        m = Image.new('L', im.size, 0)
        ImageDraw.Draw(m).rounded_rectangle((0, 0, im.size[0] - 1, im.size[1] - 1), 8, fill=int(255 * (1 - prog(p, .85, 1))))
        sh = Image.new('RGBA', frame.size, (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle((x - im.size[0] / 2, y - im.size[1] / 2 + 8, x + im.size[0] / 2, y + im.size[1] / 2 + 8), 8, fill=(0, 0, 0, int(70 * (1 - p))))
        frame.alpha_composite(sh.filter(ImageFilter.GaussianBlur(8)))
        frame.paste(im, (int(x - im.size[0] / 2), int(y - im.size[1] / 2)), m)

    def cap_alpha(self, t, a, b):
        pin = ease_out(prog(t, a + .05, a + .5)) if a > 0 else 1
        pout = 1 - ease(prog(t, b - .3, b)) if b < DUR else 1
        return pin, pout

    def frame_at(self, t):
        master = ease_out(prog(t, 0, .5)) * (1 - ease(prog(t, 14.45, 15.0)))
        f = self.BG.convert('RGBA')
        scene = Image.new('RGBA', (self.W, self.H), (0, 0, 0, 0))
        scene.alpha_composite(self.device)
        self.draw_device_dynamic(scene, t)
        scr = self.screen_at(t)
        self.draw_highlights(scr, t)
        scene.paste(scr.resize((self.PW, self.PH), Image.LANCZOS), (self.PX, self.PY), self.mask)
        self.draw_fly(scene, t)
        self.draw_pointer(scene, t)
        rise = int((1 - ease_out(prog(t, 0, .7))) * 30)
        if rise: scene = scene.transform(scene.size, Image.AFFINE, (1, 0, 0, 0, 1, -rise))
        if master < 1:
            scene.putalpha(scene.getchannel('A').point(lambda v: int(v * master)))
        f.alpha_composite(scene)
        self.draw_captions(f, t, master)
        return f.convert('RGB')

    def render(self, out, poster, poster_t=1.0):
        ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{self.W}x{self.H}',
                               '-r', str(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-pix_fmt', 'yuv420p',
                               '-movflags', '+faststart', '-an', out], stdin=subprocess.PIPE)
        for i in range(int(DUR * FPS)):
            ff.stdin.write(self.frame_at(i / FPS).tobytes())
        ff.stdin.close(); ff.wait()
        self.frame_at(poster_t).save(poster, quality=82)


# =====================================================================================================  phone
class Phone(Video):
    W, H = 1080, 1350
    SW, SH = 500, 940
    PH = 900; PW = round(500 * 900 / 940)
    PX = 540 - PW // 2; PY = 392
    BEZ, SCREEN_RADIUS = 13, 46
    CX, CY = 96, 150
    PROD_OFF = 822  # 03 starts at y=822 of 02 (found by matching rows)
    T_PUSH = (1.9, 6.45, 9.45); PUSH = .4
    FIELDS = [((20, 245, 480, 295), 10.05, 10.45), ((20, 333, 480, 383), 10.5, 10.9),
              ((20, 653, 480, 703), 10.95, 11.35), ((20, 802, 244, 852), 11.4, 11.7)]
    HIGHLIGHTS = [((28, 480, 472, 510), 7.3, 9.1), ((28, 305, 472, 330), 12.6, 13.4), ((28, 365, 472, 398), 12.75, 13.45)]
    PATH = [(0.55, 400, 760), (1.35, 131, 400), (1.9, 131, 400), (2.35, 300, 640),
            (3.75, 300, 640), (4.3, 62, 313), (4.55, 62, 313), (5.05, 250, 387), (5.3, 250, 387),
            (6.1, 181, 438), (6.45, 181, 438), (6.9, 330, 760),
            (8.55, 330, 760), (9.1, 250, 653), (9.45, 250, 653), (9.85, 150, 270),
            (10.1, 150, 270), (11.7, 330, 560), (12.9, 330, 560), (13.4, 250, 470), (14.2, 250, 470)]
    TAPS = [1.5, 4.4, 5.2, 6.3, 9.2, 10.0, 13.55]
    VISIBLE = [(0.55, 2.2), (3.6, 6.6), (8.4, 9.6), (9.75, 14.3)]
    CAP_TIMES = [(0.0, 2.2), (2.2, 4.3), (4.3, 6.6), (6.6, 9.6), (9.6, 15.0)]
    FLY = ((5.25, 5.85), (250, 387), (360, 32), (84, 106))

    def __init__(self):
        L = lambda n: Image.open(os.path.join(HERE, 'screens-phone', n)).convert('RGB')
        self.offers, ptop, self.pscr = L('01-offers.png'), L('02-product-top.png'), L('03-product-scrolled.png')
        self.size_m, self.added, self.bag = L('04-size-m.png'), L('05-added.png'), L('06-bag.png')
        self.co_empty, self.co_filled = L('07-checkout-empty.jpg'), L('08-checkout-filled.png')
        self.co_sum, self.co_press = L('09-checkout-summary.png'), L('10-checkout-press.jpg')
        self.prod_strip = Image.new('RGB', (500, self.PROD_OFF + 940))
        self.prod_strip.paste(ptop.crop((0, 0, 500, self.PROD_OFF)), (0, 0)); self.prod_strip.paste(self.pscr, (0, self.PROD_OFF))
        self.co_strip = Image.new('RGB', (500, 940 * 2)); self.co_strip.paste(self.co_filled, (0, 0)); self.co_strip.paste(self.co_sum, (0, 940))
        self.fly_img = ptop.crop((20, 708, 128, 844))
        self.f_title, self.f_sub, self.f_mono = font('InterDisplay-Medium.otf', 66), font('Inter-Regular.otf', 30), font('Inter-Medium.otf', 19)
        super().__init__()

    def draw_device(self):
        PX, PY, PW, PH, B = self.PX, self.PY, self.PW, self.PH, self.BEZ
        dev = Image.new('RGBA', (self.W, self.H), (0, 0, 0, 0))
        sh = Image.new('L', (self.W, self.H), 0)
        ImageDraw.Draw(sh).rounded_rectangle((PX - B, PY - B + 28, PX + PW + B, PY + PH + B + 28), 58, fill=150)
        dev.paste((0, 0, 0, 255), (0, 0), sh.filter(ImageFilter.GaussianBlur(36)))
        ImageDraw.Draw(dev).rounded_rectangle((PX - B, PY - B, PX + PW + B, PY + PH + B), 58, fill=(16, 15, 14, 255), outline=(244, 240, 233, 38), width=2)
        return dev

    def draw_device_dynamic(self, scene, t): pass

    def product(self, t):
        a, b = 2.9, 3.8
        if t >= 5.25: return self.added
        if t >= 4.45: return self.size_m
        s = self.PROD_OFF * ease_io(prog(t, a, b))
        if s >= self.PROD_OFF - .5: return self.pscr
        v = self.PROD_OFF * (ease_io(prog(t + 1 / 60, a, b)) - ease_io(prog(t - 1 / 60, a, b)))
        return blur_crop(self.prod_strip, s, v, 500, 940)

    def checkout(self, t):
        a, b = 11.85, 12.55
        s = 940 * ease_io(prog(t, a, b))
        if s <= 0: return self.type_fields(self.co_empty, self.co_filled, t)
        if s >= 940 - .5: return self.co_press if 13.5 <= t < 13.78 else self.co_sum
        v = 940 * (ease_io(prog(t + 1 / 60, a, b)) - ease_io(prog(t - 1 / 60, a, b)))
        return blur_crop(self.co_strip, s, v, 500, 940)

    def screen_at(self, t):
        p1, p2, p3 = self.T_PUSH
        pages = [(0, lambda t: self.offers), (p1, self.product), (p2, lambda t: self.bag), (p3, self.checkout)]
        cur = 0
        for i, (ts, _) in enumerate(pages):
            if t >= ts: cur = i
        if cur > 0 and t < pages[cur][0] + self.PUSH:  # page push: the new page slides in from the right
            e = ease_out(prog(t, pages[cur][0], pages[cur][0] + self.PUSH))
            old = Image.blend(pages[cur - 1][1](t), Image.new('RGB', (500, 940), (20, 19, 18)), .35 * e)
            out = Image.new('RGB', (500, 940)); out.paste(old, (int(-150 * e), 0)); out.paste(pages[cur][1](t), (int(500 * (1 - e)), 0))
            return out
        return pages[cur][1](t).copy()

    def draw_pointer(self, frame, t):
        d = ImageDraw.Draw(frame, 'RGBA')
        self.draw_ripples(d, t, 22, 74)
        a = self.pointer_alpha(t)
        if a <= 0: return
        fx, fy = self.to_frame(*self.pointer_at(t))
        r = 23 * (1 - .22 * self.press(t))
        sh = Image.new('RGBA', frame.size, (0, 0, 0, 0))
        ImageDraw.Draw(sh).ellipse((fx - r, fy - r + 6, fx + r, fy + r + 6), fill=(0, 0, 0, int(90 * a)))
        frame.alpha_composite(sh.filter(ImageFilter.GaussianBlur(7)))
        d.ellipse((fx - r, fy - r, fx + r, fy + r), fill=(255, 255, 255, int((95 + 80 * self.press(t)) * a)), outline=(255, 255, 255, int(235 * a)), width=3)

    def draw_captions(self, frame, t, master):
        layer = Image.new('RGBA', frame.size, (0, 0, 0, 0)); d = ImageDraw.Draw(layer)
        for (a, b), (n, title, sub) in zip(self.CAP_TIMES, CAPS_TEXT):
            if not (a - .1 <= t <= b + .1): continue
            pin, pout = self.cap_alpha(t, a, b); al = pin * pout * master
            if al <= .01: continue
            dy = (1 - pin) * 24 - (1 - pout) * 14
            tracked(d, (self.CX, self.CY - 50 + dy), f'{n} / 05', self.f_mono, CREAM + (int(140 * al),), 2.4)
            tracked(d, (self.CX, self.CY + dy), title, self.f_title, CREAM + (int(255 * al),), -1.8)
            tracked(d, (self.CX, self.CY + 86 + dy), sub, self.f_sub, CREAM + (int(170 * al),), 0)
        seg = (self.W - 2 * self.CX - 4 * 8) / 5
        for i, (a, b) in enumerate(self.CAP_TIMES):
            x0 = self.CX + i * (seg + 8)
            d.rectangle((x0, 318, x0 + seg, 319), fill=CREAM + (int(60 * master),))
            p = prog(t, a, b)
            if p > 0: d.rectangle((x0, 318, x0 + seg * p, 319), fill=CREAM + (int(235 * master),))
        frame.alpha_composite(layer)


# =====================================================================================================  desktop
class Desktop(Video):
    W, H = 1440, 990
    SW, SH = 1389, 868
    PW = 1160; PH = round(868 * 1160 / 1389)
    PX = 140; BAR = 40; PY = 200 + BAR
    SCREEN_RADIUS = 2
    CX, CY = 140, 66
    T_CUT = (1.9, 6.25, 9.3); CUT = .45
    FIELDS = [((247, 311, 675, 358), 10.1, 10.55), ((247, 395, 675, 442), 10.6, 11.05), ((247, 709, 675, 756), 11.1, 11.55)]
    HIGHLIGHTS = [((714, 344, 1060, 369), 6.8, 8.9), ((756, 398, 1122, 419), 11.9, 13.1), ((756, 457, 1122, 484), 12.1, 13.2)]
    PATH = [(0.55, 950, 720), (1.35, 202, 515), (1.9, 202, 515),
            (3.2, 520, 560), (3.85, 905, 377), (4.05, 905, 377), (4.65, 1101, 451), (4.9, 1101, 451),
            (5.75, 1016, 500), (6.25, 1016, 500),
            (8.3, 1180, 640), (8.85, 887, 509), (9.3, 887, 509),
            (9.75, 600, 300), (9.95, 420, 334), (11.6, 700, 650), (12.6, 760, 650), (13.2, 939, 555), (14.3, 939, 555)]
    TAPS = [1.5, 4.0, 4.8, 6.0, 9.0, 10.0, 13.35]
    VISIBLE = [(0.55, 14.3)]
    CAP_TIMES = [(0.0, 2.2), (2.2, 3.9), (3.9, 6.5), (6.5, 9.5), (9.5, 15.0)]
    FLY = ((4.85, 5.45), (1101, 451), (1190, 42), (150, 158))
    URLS = ['/offers', '/products/nt-linen-cotton-shirt', '/bag', '/checkout']

    def __init__(self):
        L = lambda n: Image.open(os.path.join(HERE, 'screens-desktop', n)).convert('RGB')
        self.offers, self.product_img, self.size_m, self.added = L('01-offers.webp'), L('02-product.webp'), L('03-size-m.webp'), L('04-added.webp')
        self.bag, self.co_empty, self.co_filled, self.co_press = L('05-bag.webp'), L('06-checkout-empty.webp'), L('07-checkout-filled.webp'), L('08-checkout-press.webp')
        self.fly_img = self.product_img.crop((60, 100, 790, 868))
        self.f_title, self.f_sub, self.f_mono = font('InterDisplay-Medium.otf', 54), font('Inter-Regular.otf', 24), font('Inter-Medium.otf', 16)
        self.f_url = font('Inter-Regular.otf', 15)
        super().__init__()

    def draw_device(self):
        x0, y0, x1, y1 = self.PX, self.PY - self.BAR, self.PX + self.PW, self.PY + self.PH
        dev = Image.new('RGBA', (self.W, self.H), (0, 0, 0, 0))
        sh = Image.new('L', (self.W, self.H), 0)
        ImageDraw.Draw(sh).rounded_rectangle((x0, y0 + 26, x1, y1 + 26), 14, fill=140)
        dev.paste((0, 0, 0, 255), (0, 0), sh.filter(ImageFilter.GaussianBlur(34)))
        d = ImageDraw.Draw(dev)
        d.rounded_rectangle((x0 - 1, y0 - 1, x1 + 1, y1 + 1), 14, fill=(30, 28, 26, 255), outline=(244, 240, 233, 40), width=1)
        for i, c in enumerate([(120, 112, 102), (100, 94, 86), (84, 79, 72)]):
            cx = x0 + 22 + i * 20
            d.ellipse((cx - 6, y0 + 14, cx + 6, y0 + 26), fill=c + (255,))
        return dev

    def page_index(self, t):
        i = 0
        for k, ts in enumerate(self.T_CUT):
            if t >= ts + self.CUT / 2: i = k + 1
        return i

    def draw_device_dynamic(self, scene, t):
        x0, y0 = self.PX, self.PY - self.BAR
        d = ImageDraw.Draw(scene)
        pill = (x0 + self.PW / 2 - 260, y0 + 9, x0 + self.PW / 2 + 260, y0 + 31)
        d.rounded_rectangle(pill, 11, fill=(46, 43, 40, 255))
        url = 'hoardlavish.com' + self.URLS[self.page_index(t)]
        w = self.f_url.getlength(url)
        d.text(((pill[0] + pill[2]) / 2 - w / 2, y0 + 11), url, font=self.f_url, fill=(214, 208, 198, 255))

    def page(self, i, t):
        if i == 0: return self.offers
        if i == 1: return self.added if t >= 4.85 else self.size_m if t >= 4.05 else self.product_img
        if i == 2: return self.bag
        if t < 10.1: return self.co_empty
        if t < 11.6: return self.type_fields(self.co_empty, self.co_filled, t)
        return self.co_press if 13.3 <= t < 13.6 else self.co_filled

    def screen_at(self, t):
        for k, ts in enumerate(self.T_CUT):  # page change: a quick fade through the store's cream, like a page load
            if ts <= t < ts + self.CUT:
                p = prog(t, ts, ts + self.CUT)
                img = self.page(k, t) if p < .5 else self.page(k + 1, t)
                return Image.blend(img, Image.new('RGB', img.size, (244, 240, 233)), .85 * (1 - abs(p - .5) * 2))
        return self.page(self.page_index(t), t).copy()

    def draw_pointer(self, frame, t):
        d = ImageDraw.Draw(frame, 'RGBA')
        self.draw_ripples(d, t, 10, 46)
        a = self.pointer_alpha(t)
        if a <= 0: return
        fx, fy = self.to_frame(*self.pointer_at(t))
        s = 1.25 * (1 - .15 * self.press(t))
        arrow = [(0, 0), (0, 21), (5, 16), (9, 25), (12.5, 23.5), (8.5, 15), (15, 15)]
        pts = [(fx + x * s, fy + y * s) for x, y in arrow]
        sh = Image.new('RGBA', frame.size, (0, 0, 0, 0))
        ImageDraw.Draw(sh).polygon([(x + 2, y + 4) for x, y in pts], fill=(0, 0, 0, int(110 * a)))
        frame.alpha_composite(sh.filter(ImageFilter.GaussianBlur(4)))
        d.polygon(pts, fill=(21, 20, 18, int(255 * a)), outline=(255, 255, 255, int(255 * a)), width=2)

    def draw_captions(self, frame, t, master):
        layer = Image.new('RGBA', frame.size, (0, 0, 0, 0)); d = ImageDraw.Draw(layer)
        right = self.PX + self.PW
        for (a, b), (n, title, sub) in zip(self.CAP_TIMES, CAPS_TEXT):
            if not (a - .1 <= t <= b + .1): continue
            pin, pout = self.cap_alpha(t, a, b); al = pin * pout * master
            if al <= .01: continue
            dy = (1 - pin) * 20 - (1 - pout) * 12
            tracked(d, (self.CX, self.CY - 30 + dy), f'{n} / 05', self.f_mono, CREAM + (int(140 * al),), 2.2)
            tracked(d, (self.CX, self.CY + dy), title, self.f_title, CREAM + (int(255 * al),), -1.6)
            w = tracked_len(sub, self.f_sub, 0)
            tracked(d, (right - w, self.CY + 26 + dy), sub, self.f_sub, CREAM + (int(170 * al),), 0)
        seg = (self.PW - 4 * 8) / 5
        for i, (a, b) in enumerate(self.CAP_TIMES):
            x0 = self.CX + i * (seg + 8)
            d.rectangle((x0, 158, x0 + seg, 159), fill=CREAM + (int(60 * master),))
            p = prog(t, a, b)
            if p > 0: d.rectangle((x0, 158, x0 + seg * p, 159), fill=CREAM + (int(235 * master),))
        frame.alpha_composite(layer)


if __name__ == '__main__':
    which = sys.argv[1] if len(sys.argv) > 1 else 'both'
    kinds = {'phone': Phone, 'desktop': Desktop}
    for name in (['phone', 'desktop'] if which == 'both' else [which]):
        v = kinds[name]()
        if len(sys.argv) > 2 and sys.argv[2] == 'stills':
            for ts in [0.3, 1.5, 2.6, 3.4, 4.0, 5.0, 6.3, 7.8, 9.2, 10.4, 12.2, 13.35, 14.8]:
                v.frame_at(ts).save(os.path.join(HERE, f'still-{name}-{ts:05.2f}.png'))
            continue
        os.makedirs(PUBLIC, exist_ok=True)
        v.render(os.path.join(PUBLIC, f'offer-purchase-{name}.mp4'), os.path.join(PUBLIC, f'offer-purchase-{name}-poster.webp'))
        print('done', name)
