import json,math,collections,io,urllib.request,time
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
from scipy import ndimage as N
LAT0,LNG0=49.2662,-123.2512;KX=111320*math.cos(math.radians(LAT0));KY=111132
P=lambda c:((c[0]-LNG0)*KX,-(c[1]-LAT0)*KY)
G=np.load('grid.npz');n=G['n'];X0,Z0,R=-560,-540,.5;H,W=n.shape
D=json.load(open('campus_base.json'))
bm=Image.new('L',(W,H));d=ImageDraw.Draw(bm)
for b in D['buildings']:
    if not b.get('roof'):d.polygon([((x-X0)/R,(z-Z0)/R) for x,z in b['o']],fill=1)
B=np.array(bm)>0;Bd=N.binary_dilation(B,iterations=3)
T=json.load(open('ubcv_campus_trees.geojson'))['features']
c=collections.Counter();out=[]
CON=('pinus','picea','thuja','pseudotsuga','tsuga','abies','cedrus','sequoia','chamaecyparis','cupress','calocedrus','cryptomeria','taxus','juniperus','araucaria','metasequoia','sciadopitys')
mx=N.maximum_filter(np.where(Bd,0,n),5)
occ=np.zeros((H,W),bool)
for f in T:
    p=f['properties'];
    if not f['geometry']:continue
    x,z=P(f['geometry']['coordinates'][:2]);i,j=int((x-X0)/R),int((z-Z0)/R)
    if not(4<i<W-4 and 4<j<H-4):continue
    h=float(mx[j,i]);tx=(p.get('TAXA') or '').lower();c[tx.split(' ')[0]]+=1
    if h<2.2:continue
    out.append([x,z,h,1 if tx.startswith(CON) else 0 if tx else 2,tx.split(' ')[0]]);occ[max(0,j-5):j+6,max(0,i-5):i+6]=True
print(len(T),'inventory; kept',len(out),c.most_common(14))
# canopy the inventory lacks, mostly woodland
sm=N.gaussian_filter(np.where(Bd,0,n),1.5);pk=(sm==N.maximum_filter(sm,13))&(sm>5)&~occ&~Bd
ys,xs=np.where(pk);print('extra peaks',len(xs))
# conifers read as steep cones: how fast height falls away from the top
def cone(j,i,h):
    a=n[max(0,j-6):j+7,max(0,i-6):i+7];return float(np.median(a))<h*.62
for j,i in zip(ys,xs):
    h=float(sm[j,i]*1.06);out.append([X0+i*R,Z0+j*R,h,2,''])
tr=[]
for x,z,h,k,g in out:
    i,j=int((x-X0)/R),int((z-Z0)/R)
    if k==2:k=1 if (h>19 or cone(j,i,h)) else 0
    # crown radius: walk out until the canopy drops
    rr=1.2
    for r in np.arange(1.5,9,.5):
        a=[n[min(H-1,max(0,int(j+math.sin(t)*r/R))),min(W-1,max(0,int(i+math.cos(t)*r/R)))] for t in np.arange(0,6.28,.52)]
        if np.mean(np.array(a)>h*.35)<.6:break
        rr=r
    tr.append([round(x,1),round(z,1),round(min(h,48),1),round(float(min(rr,h*(.28 if k else .55))),1),k])
print(len(tr),'trees',sum(t[4] for t in tr),'conifers')
# ground materials
S=2360,2480
hard=json.load(open('ubcv_landscape_hard.geojson'))['features'];soft=json.load(open('ubcv_landscape_soft.geojson'))['features']
kh=collections.Counter(next((str(v) for k,v in f['properties'].items() if 'TYPE' in k and v),'?') for f in hard);ks=collections.Counter(f['properties'].get('LSSOFT_TYPE') for f in soft)
print(kh.most_common(30));print(ks.most_common(20));print(hard[5]['properties'])
json.dump(tr,open('trees.json','w'),separators=(',',':'))
