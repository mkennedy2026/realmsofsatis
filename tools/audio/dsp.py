"""Small sound-design toolkit: load, slice, shape, space, level, measure. 48 kHz float, shape (n, 2) unless noted."""
import os, functools
import numpy as np, soundfile as sf
from scipy import signal as S
SR = 48000
TOOLS = os.path.dirname(os.path.abspath(__file__))
HERE = os.environ.get('SATIS_SOUND_WORK') or os.path.join(TOOLS, 'work')  # recordings and masters: large, and never committed
db = lambda x: 10 ** (x / 20)
todb = lambda x: 20 * np.log10(np.maximum(x, 1e-9))

@functools.lru_cache(maxsize=48)
def _file(path):
    x, r = sf.read(path, dtype='float32', always_2d=True)
    x = x[:, :2] if x.shape[1] > 1 else np.repeat(x, 2, 1)
    if r != SR:
        g = np.gcd(int(r), SR); x = S.resample_poly(x, SR // g, r // g, axis=0).astype(np.float32)
    return x

def load(path, a=0.0, b=None, fi=0.002, fo=0.03):
    x = _file(path if os.path.isabs(path) else os.path.join(HERE, path))
    x = x[int(a * SR): None if b is None else int(b * SR)].astype(np.float64).copy()
    return fade(x, fi, fo)

def fade(x, fi=0.002, fo=0.03, power=1.5):
    x = x.copy(); n = len(x)
    i, o = min(int(fi * SR), n // 2), min(int(fo * SR), n)
    if i: x[:i] *= np.sin(np.linspace(0, np.pi / 2, i))[:, None] ** 2
    if o: x[n - o:] *= (np.linspace(1, 0, o)[:, None]) ** power
    return x

mono = lambda x: x.mean(1)
def st(m): return np.repeat(np.asarray(m, float)[:, None], 2, 1)

# --- tone
def hp(x, f, o=2): return S.sosfilt(S.butter(o, f, 'high', fs=SR, output='sos'), x, axis=0)
def lp(x, f, o=2): return S.sosfilt(S.butter(o, min(f, 23000), 'low', fs=SR, output='sos'), x, axis=0)
def _bq(x, b, a): return S.lfilter(np.array(b) / a[0], np.array(a) / a[0], x, axis=0)
def peak(x, f, g, q=1.0):
    A = 10 ** (g / 40); w = 2 * np.pi * f / SR; al = np.sin(w) / (2 * q); c = np.cos(w)
    return _bq(x, [1 + al * A, -2 * c, 1 - al * A], [1 + al / A, -2 * c, 1 - al / A])
def shelf(x, f, g, high=True):
    A = 10 ** (g / 40); w = 2 * np.pi * f / SR; c = np.cos(w); al = np.sin(w) / 2 * np.sqrt(2); r = 2 * np.sqrt(A) * al; s = 1 if high else -1
    return _bq(x, [A * ((A + 1) + s * (A - 1) * c + r), -s * 2 * A * ((A - 1) + s * (A + 1) * c), A * ((A + 1) + s * (A - 1) * c - r)],
               [(A + 1) - s * (A - 1) * c + r, s * 2 * ((A - 1) - s * (A + 1) * c), (A + 1) - s * (A - 1) * c - r])

def speed(x, r):
    """Varispeed: r < 1 is lower and longer."""
    n = int(len(x) / r); t = np.arange(n) * r
    src = lp(x, 0.45 * SR / r, 6) if r > 1.02 else x
    k = np.arange(len(x)); return np.stack([np.interp(t, k, src[:, c]) for c in (0, 1)], 1)

def stretch(x, r, win=2048):
    """Phase vocoder time stretch, r > 1 is longer. Pitch kept."""
    hop = win // 4; out = []
    for c in (0, 1):
        _, _, Z = S.stft(x[:, c], SR, nperseg=win, noverlap=win - hop)
        steps = np.arange(0, Z.shape[1] - 1, 1 / r); ph = np.angle(Z[:, 0]); w = 2 * np.pi * hop * np.arange(Z.shape[0]) / win
        Y = np.zeros((Z.shape[0], len(steps)), complex)
        for i, s in enumerate(steps):
            k = int(s); f = s - k
            Y[:, i] = ((1 - f) * abs(Z[:, k]) + f * abs(Z[:, k + 1])) * np.exp(1j * ph)
            d = np.angle(Z[:, k + 1]) - np.angle(Z[:, k]) - w; ph = ph + w + d - 2 * np.pi * np.round(d / (2 * np.pi))
        out.append(S.istft(Y, SR, nperseg=win, noverlap=win - hop)[1])
    return np.stack(out, 1)

def pitch(x, semis): 
    """Pitch shift, length kept."""
    r = 2 ** (semis / 12); return speed(stretch(x, r), r)

def sat(x, drive=6, mixv=1.0):
    p = np.abs(x).max() + 1e-9; u = S.resample_poly(x / p, 4, 1, axis=0) * db(drive)
    y = S.resample_poly(np.tanh(u + 0.08 * u ** 2 / (1 + u ** 2)), 1, 4, axis=0)[:len(x)]
    y -= y.mean(0); y *= p / (np.abs(y).max() + 1e-9)
    return x * (1 - mixv) + y * mixv

def env(m, at=0.001, rl=0.05):
    m = np.abs(m); a, r = np.exp(-1 / (at * SR)), np.exp(-1 / (rl * SR)); out = np.empty_like(m); e = 0.0
    for i, v in enumerate(m.tolist()):
        e = v + (a if v > e else r) * (e - v); out[i] = e
    return out

def transient(x, attack=4, sustain=0):
    m = mono(x) + 1e-12; f, s = env(m, .0005, .02), env(m, .02, .08); d = np.clip(todb(f + 1e-6) - todb(s + 1e-6), -12, 12) / 12
    return x * db(np.where(d > 0, d * attack, -d * sustain))[:, None]

def comp(x, thr=-18, ratio=4, at=.003, rl=.08, makeup=0):
    e = todb(env(np.abs(x).max(1), at, rl) + 1e-7); return x * db(-np.maximum(0, e - thr) * (1 - 1 / ratio) + makeup)[:, None]

def limit(x, ceil=-1.0):
    c = db(ceil); p = np.abs(S.resample_poly(x, 4, 1, axis=0)).max(1)[:len(x) * 4].reshape(-1, 4).max(1); la = int(.0015 * SR)
    g = np.minimum(1, c / np.maximum(p, 1e-9)); k = 2 * la + 1
    g = -S.convolve(np.pad(-1 * np.minimum.reduce([np.roll(np.pad(g, (la, la), constant_values=1), s)[la:-la] for s in range(-la, la + 1, 4)]), la, mode='edge'), np.hanning(k) / np.hanning(k).sum(), 'valid')
    rl = np.exp(-1 / (.05 * SR)); out = np.empty_like(g); e = 1.0
    for i, v in enumerate(g.tolist()):
        e = v if v < e else v + rl * (e - v); out[i] = e
    return np.clip(x * out[:, None], -c, c)

def denoise(x, amount=12, q=.15, win=1024):
    """Spectral gate against the recording's own quiet floor: for old tape and optical sources."""
    out = []
    for c in (0, 1):
        _, _, Z = S.stft(x[:, c], SR, nperseg=win); M = abs(Z)
        n = np.quantile(M, q, axis=1, keepdims=True) * 1.8; g = np.clip(1 - (n / (M + 1e-12)) ** 1.5, db(-amount), 1)
        g = S.convolve2d(g, np.ones((3, 3)) / 9, 'same', 'symm'); out.append(S.istft(Z * g, SR, nperseg=win)[1])
    y = np.stack(out, 1); return y[:len(x)] if len(y) >= len(x) else np.pad(y, ((0, len(x) - len(y)), (0, 0)))

def adsr(x, a=.005, hold=.1, r=.3, power=2):
    t = np.arange(len(x)) / SR; return x * (np.minimum(1, t / a) * np.where(t < a + hold, 1, np.maximum(0, 1 - (t - a - hold) / r) ** power))[:, None]

def tail(x, at, t60):
    """Extra exponential damping from a point on."""
    t = np.maximum(0, np.arange(len(x)) / SR - at); return x * np.exp(-6.9 * t / t60)[:, None]

def pan(x, p): 
    a = (p + 1) * np.pi / 4; return x * np.array([np.cos(a), np.sin(a)]) * np.sqrt(2)

def mix(*layers, dur=None):
    """layers: (signal, gain dB, start seconds, pan). Each layer is peak-normalised first, so gains are relative."""
    L = [(l + (0, 0, 0))[:4] if len(l) < 4 else l for l in layers]; n = max(int(t * SR) + len(s) for s, _, t, _ in L)
    if dur: n = max(n, int(dur * SR))
    out = np.zeros((n, 2))
    for s, g, t, p in L:
        i = int(t * SR); out[i:i + len(s)] += pan(s / (np.abs(s).max() + 1e-9) * db(g), p)
    return out[:int(dur * SR)] if dur else out

# --- space: a stone room built from its geometry (image sources, then a dense tail whose highs die first)
@functools.lru_cache(maxsize=8)
def room(kind='hall'):
    dims, t60, hf, pre, wet = dict(cell=((4.2, 5.1, 3.0), .7, .35, .004, 1), hall=((9, 14, 6.5), 1.7, .30, .012, 1), vault=((17, 38, 15), 3.6, .25, .025, 1))[kind]
    r = np.random.default_rng(7); n = int((t60 * 1.15 + .1) * SR); out = np.zeros((n, 2)); d = np.array(dims); src = d * [.45, .4, .25]; ears = [d * [.55, .55, .27] + [e, 0, 0] for e in (-.11, .11)]
    d0 = np.linalg.norm(src - ears[0])
    for ix in range(-4, 5):
        for iy in range(-4, 5):
            for iz in range(-3, 4):
                k = np.array([ix, iy, iz]); b = abs(ix) + abs(iy) + abs(iz)
                if not b or b > 6: continue
                img = k * d + np.where(k % 2 == 0, src, d - src) + r.normal(0, .06, 3)
                for c in (0, 1):
                    dist = np.linalg.norm(img - ears[c]); t = (dist - d0) / 343
                    side = 1 + .55 * (1 if c else -1) * (img[0] - ears[c][0]) / dist; i = int(t * SR)
                    if 0 < i < n - 40: out[i:i + 24] += (np.exp(-np.arange(24) / (2 + 2.2 * b)) * r.choice([-1, 1]) * .82 ** b * d0 / dist * side)[:, None] * np.eye(2)[c]
    t = np.arange(n) / SR; edges = [60, 160, 400, 1000, 2500, 5500, 11000]; T = t60 * np.array([1.0, 1.12, 1.05, .9, .66, hf * 1.3])
    for lo, hi, tt in zip(edges, edges[1:], T):
        nz = S.sosfilt(S.butter(2, (lo, hi), 'band', fs=SR, output='sos'), r.normal(size=(n, 2)), axis=0); nz /= nz.std()
        build = np.clip((t - pre) / (.03 + .25 * pre), 0, 1) ** 1.5
        out += nz * (build * np.exp(-6.9 * t / tt))[:, None] * .028
    out = hp(lp(out, 9500, 1), 90); return out / np.sqrt((out ** 2).sum(0).mean())

def verb(x, kind='hall', wet=-14, extra=None, dampen=None, send_hp=120):
    ir = room(kind); src = hp(x, send_hp); y = S.fftconvolve(src, ir, axes=0)
    if dampen: y = lp(y, dampen, 1)
    n = len(x) + int((extra if extra is not None else len(ir) / SR) * SR); dry = np.zeros((max(n, len(y)), 2)); dry[:len(x)] = x
    out = dry; out[:len(y)] += y * db(wet); return trim(fade(out[:n], 0, min(.35, n / SR / 3)))

def trim(x, floor=-62, tailpad=.03):
    p = np.abs(x).max(1); k = np.nonzero(p > p.max() * db(floor))[0]
    return x[:min(len(x), k[-1] + int(tailpad * SR))] if len(k) else x

# --- measuring
def kweight(x): return hp(shelf(x, 1680, 4.0), 38)
def loud(x):
    """Loudest 100 ms and loudest 400 ms, K-weighted (LUFS-like)."""
    p = (kweight(np.pad(x, ((0, int(.4 * SR)), (0, 0)))) ** 2).sum(1); c = np.concatenate([[0], np.cumsum(p)])
    f = lambda w: -0.691 + 10 * np.log10(np.max(c[int(w * SR):] - c[:-int(w * SR)]) / (w * SR) + 1e-12); return f(.1), f(.4)

def master(x, target=-17.0, ceil=-1.0, lowcut=32):
    """Match the loudest 400 ms, catch peaks, clean ends."""
    x = trim(hp(x - x.mean(0), lowcut)); ceil = min(ceil, target + 15.5)
    for _ in range(7):
        x = limit(x * db(min(6, target - loud(x)[1])), ceil)
        if abs(target - loud(x)[1]) < .15: break
    return fade(x, .0005, .02)

def measure(x):
    m = mono(x); f, P = S.welch(m, SR, nperseg=min(4096, len(m))); c = np.cumsum(P) / P.sum(); e = np.convolve(np.abs(m), np.ones(96) / 96, 'same')
    k = int(np.argmax(e)); on = np.nonzero(e > e.max() * .1)[0][0]
    # Tonal: how far narrow lines stand over their surroundings, 300 Hz-5 kHz (a marimba-like knock scores high)
    b = (f > 300) & (f < 5000); L = 10 * np.log10(P[b] + 1e-15); w = S.medfilt(L, 41 if b.sum() > 60 else 9); ton = float(np.sort(L - w)[-3:].mean())
    a, l = loud(x); h = 10 * np.log10(P[(f > 6000)].sum() / P.sum() + 1e-12); lo = 10 * np.log10(P[(f < 200)].sum() / P.sum() + 1e-12)
    return dict(dur=len(x) / SR, peak=float(todb(np.abs(x).max())), lufs=l, crest=float(todb(np.abs(x).max()) - todb(np.sqrt((x ** 2).mean()))), attack_ms=(k - on) / SR * 1000, f50=float(f[np.searchsorted(c, .5)]), f95=float(f[np.searchsorted(c, .95)]), hi=h, lo=lo, tonal=ton, clip=int((np.abs(x) >= .9999).sum()))

def events(path, thr=-26, gap=.12, pre=.004, longest=4.0, x=None):
    """Splits a recording into its separate happenings: (start, end, peak dB)."""
    x = _file(path if os.path.isabs(path) else os.path.join(HERE, path)) if x is None else x
    h = SR // 200; m = np.abs(hp(x, 70)).max(1); n = len(m) // h; e = m[:n * h].reshape(n, h).max(1); L = todb(e); top = L.max(); on = L > top + thr; out = []; i = 0; g = int(gap * 200)
    while i < n:
        if on[i]:
            j = i; quiet = 0
            while j < n and quiet < g and (j - i) < longest * 200: quiet = 0 if on[j] else quiet + 1; j += 1
            out.append((max(0, i / 200 - pre), j / 200, float(L[i:j].max()))); i = j
        else: i += 1
    return out
