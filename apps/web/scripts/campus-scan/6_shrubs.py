import json,numpy as np
from PIL import Image,ImageDraw
from scipy import ndimage as N
rng=np.random.default_rng(5)
g=np.array(Image.open('ground.png').convert('RGB')).astype(int);bed=(g[...,2]>170)&(g[...,0]<60)&(g[...,1]<60)
n=np.load('grid.npz')['n'];D=json.load(open('campus_base.json'))
b=Image.new('L',(1240,1300));d=ImageDraw.Draw(b)
for q in D['buildings']:d.polygon([(x+560,z+540) for x,z in q['o']],fill=1)
for q in D['doors']:d.ellipse([q['x']+556,q['z']+536,q['x']+564,q['z']+544],fill=1)
ok=N.binary_erosion(bed)&~N.binary_dilation(np.array(b)>0)
taken=np.zeros_like(ok);out=[]
ys,xs=np.where(ok);p=rng.permutation(len(xs))
for i in p:
    x,z=xs[i],ys[i]
    if taken[max(0,z-1):z+2,max(0,x-1):x+2].any():continue
    if x<1180 and z<1240:h=float(np.median(n[z*2:z*2+2,x*2:x*2+2]))
    else:h=9
    if h<.35:continue
    if h>2.6:
        if rng.random()>.3:continue
        h=.5+rng.random()*.7
    taken[z,x]=True;out.append([round(x-560+rng.random(),1),round(z-540+rng.random(),1),round(h,1)])
print(len(out));json.dump(out[:9000],open('shrubs.json','w'),separators=(',',':'))
