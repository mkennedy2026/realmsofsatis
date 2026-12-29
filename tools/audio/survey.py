import sys, glob, os, json
from dsp import *
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
def spec(ax, x, title='', vmax=None):
    m = mono(x); f, t, Z = S.stft(m, SR, nperseg=1024, noverlap=768 if len(m) < SR*8 else 0); L = todb(abs(Z)); top = L.max()
    ax.pcolormesh(t, np.maximum(f, 40), L, vmin=top-75, vmax=top, cmap='magma', shading='auto', rasterized=True); ax.set_yscale('log'); ax.set_ylim(50, 22000); ax.set_title(title, fontsize=7, pad=2); ax.tick_params(labelsize=5)
    a2 = ax.twinx(); k = max(1, len(m)//1500); a2.plot(np.arange(len(m)//k)*k/SR, np.abs(m[:len(m)//k*k]).reshape(-1, k).max(1)/ (np.abs(m).max()+1e-9), color='cyan', lw=.5); a2.set_ylim(0, 4); a2.set_yticks([])
def sheet(items, out, cols=6):
    rows = -(-len(items)//cols); fig, ax = plt.subplots(rows, cols, figsize=(cols*3.1, rows*1.75), squeeze=False)
    for a in ax.flat[len(items):]: a.axis('off')
    for a, (t, x) in zip(ax.flat, items): spec(a, x, t)
    fig.tight_layout(pad=.4); fig.savefig(out, dpi=95); plt.close(fig); print(out)
def table(files):
    for p in files:
        try: x = _file_(p)
        except Exception as e: print(p, 'ERR', e); continue
        ev = events(p); m = measure(x[:SR*30])
        print(f"{os.path.basename(p)[:44]:44} {len(x)/SR:6.1f}s pk{todb(abs(x).max()):5.0f} f50 {m['f50']:5.0f} f95 {m['f95']:6.0f} hi {m['hi']:5.0f} lo {m['lo']:5.0f} ton {m['tonal']:4.0f} clip {m['clip']:4d} ev{len(ev):3d} " + ' '.join(f"{a:.2f}-{b:.2f}({c:.0f})" for a, b, c in sorted(sorted(ev, key=lambda e: -e[2])[:7])))
from dsp import _file as _file_
if __name__ == '__main__':
    table(sorted(sum((glob.glob(a) for a in sys.argv[1:]), [])))
