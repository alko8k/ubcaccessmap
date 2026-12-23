"""Real skyline: how high the land stands above the horizon in each direction, in three distance bands."""
import math,json,urllib.request,io
import numpy as np
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
lat,lng,Z=49.2662,-123.2512,10
def t(la,lo,z=Z):
    n=2**z;return (lo+180)/360*n,(1-math.asinh(math.tan(math.radians(la)))/math.pi)/2*n
x0,y0=t(50.05,-124.4);x1,y1=t(48.6,-121.9);xs=range(int(x0),int(x1)+1);ys=range(int(y0),int(y1)+1)
def g(p):
    b=urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{p[0]}/{p[1]}.png',timeout=30).read()
    a=np.asarray(Image.open(io.BytesIO(b)).convert('RGB')).astype(float);return p,a[...,0]*256+a[...,1]+a[...,2]/256-32768
T=dict(ThreadPoolExecutor(8).map(g,[(x,y) for x in xs for y in ys]));print(len(T),'tiles')
M=np.block([[T[x,y] for x in xs] for y in ys]);eye=95;out=[[],[],[]];bands=[(2500,17000),(17000,32000),(32000,95000)]
for k in range(720):
    a=math.radians(k/2)
    for b,(d0,d1) in enumerate(bands):
        d=np.arange(d0,d1,90.);la=lat+np.degrees(d*math.cos(a)/6371000);lo=lng+np.degrees(d*math.sin(a)/6371000/math.cos(math.radians(lat)))
        n=2**Z;px=((lo+180)/360*n-xs[0])*256;py=((1-np.arcsinh(np.tan(np.radians(la)))/math.pi)/2*n-ys[0])*256
        ok=(px>=0)&(py>=0)&(px<M.shape[1]-1)&(py<M.shape[0]-1);h=M[py[ok].astype(int),px[ok].astype(int)]-eye-d[ok]**2*.87/2/6371000
        out[b].append(round(float(np.degrees(np.arctan2(h,d[ok])).max()),2))
json.dump(out,open('skyline.json','w'),separators=(',',':'));print([(max(o),o.index(max(o))/2) for o in out],[o[::60] for o in out])
