"""Finished pictures from the renders, for the planner and the first paint.
blender -b --factory-startup -P 3d/stills.py -- <out.jpg> <renders> <frame> <x0,y0,x1,y1 as fractions> <width>"""
import sys, numpy as np, OpenImageIO as oiio
out, src, f, box, W = sys.argv[sys.argv.index('--') + 1:]; f = int(f); W = int(W)
r = lambda k: oiio.ImageBuf(f'{src}/{k}_{f:03d}.exr'); b = r('base'); w, h = b.spec().width, b.spec().height; x = b.get_pixels(oiio.FLOAT)[..., :3] + r('home').get_pixels(oiio.FLOAT)[..., :3]
for k in ('poster', 'car'): x = x + oiio.ImageBufAlgo.resize(r(k), roi=oiio.ROI(0, w, 0, h)).get_pixels(oiio.FLOAT)[..., :3]
x = np.maximum(x, 0) * 1.6; x = np.clip((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0, 1) ** (1 / 2.2)
a, c, d, e = [float(q) for q in box.split(',')]; x = x[int(c * h):int(e * h), int(a * w):int(d * w)].astype(np.float32).copy()
s = oiio.ImageSpec(x.shape[1], x.shape[0], 3, oiio.FLOAT); i = oiio.ImageBuf(s); i.set_pixels(oiio.ROI(), x)
o = oiio.ImageBufAlgo.resize(i, roi=oiio.ROI(0, W, 0, round(W * x.shape[0] / x.shape[1]))); o.specmod().attribute('Compression', 'jpeg:80'); o.set_write_format(oiio.UINT8); assert o.write(out), o.geterror()
