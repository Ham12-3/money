"""Turns the renders from street.py into the small files the page loads.
blender -b --factory-startup -P 3d/pack.py -- <renders> <wide|tall> <public/film> [quality]"""
import base64, concurrent.futures as cf, glob, os, sys, tempfile
import numpy as np, OpenImageIO as oiio
src, name, out = sys.argv[sys.argv.index('--') + 1:][:3]; Q = (sys.argv[sys.argv.index('--') + 1:] + ['66'])[3]
EXPOSURE = 1.6
def read(p): return np.maximum(oiio.ImageBuf(p).get_pixels(oiio.FLOAT)[..., :3], 0)
def shut(x): x = x * EXPOSURE; return (x / (1 + x)) ** (1 / 2.2)   # keeps highlights; film.js opens it again
def webp(a, q):
    if a.ndim == 2: a = np.repeat(a[..., None], 3, 2)
    h, w = a.shape[:2]; sp = oiio.ImageSpec(w, h, 3, oiio.UINT8); sp.attribute('Compression', f'webp:{q}'); b = oiio.ImageBuf(sp); b.set_pixels(oiio.ROI(), np.clip(a, 0, 1).astype(np.float32))
    with tempfile.NamedTemporaryFile(suffix='.webp') as t:
        assert b.write(t.name), b.geterror()
        return open(t.name, 'rb').read()
def one(p):
    i = p[-7:-4]; r = lambda k: read(f'{src}/{k}_{i}.exr'); lum = lambda a: a.max(-1)
    grey = np.concatenate([shut(lum(r('poster'))), shut(lum(r('car'))), lum(r('mask'))], 0)   # flipped on upload, so the paint map is lowest
    parts = [webp(shut(r('base')), Q), webp(shut(r('home')), int(Q) - 8), webp(grey, 72)]
    open(f'{out}/{name}-{i}.js', 'w').write('__film("%s",%d,[%s])' % (name, int(i), ','.join('"' + base64.b64encode(b).decode() + '"' for b in parts))); return [len(b) for b in parts]
os.makedirs(out, exist_ok=True); ps = sorted(glob.glob(src + '/mask_*.exr'))
with cf.ThreadPoolExecutor(4) as ex: s = np.array(list(ex.map(one, ps)))
print('PACKED', len(ps), 'frames', s.mean(0).round(), 'total MB', round(s.sum() / 1e6, 2))
