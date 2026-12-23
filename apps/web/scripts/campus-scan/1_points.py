import laspy,numpy as np,math
from pyproj import Transformer
from concurrent.futures import ProcessPoolExecutor
LAT0,LNG0=49.2662,-123.2512;KX=111320*math.cos(math.radians(LAT0));KY=111132
def load(f):
    T=Transformer.from_crs(26910,4326,always_xy=True); out=[]
    with laspy.open(f) as r:
        for c in r.chunk_iterator(4_000_000):
            x=np.asarray(c.x);y=np.asarray(c.y); m=(x>481150)&(x<482350)&(y>5456350)&(y<5457650)
            if not m.any(): continue
            lo,la=T.transform(x[m],y[m])
            out.append(np.c_[(lo-LNG0)*KX,-(la-LAT0)*KY,np.asarray(c.z)[m],np.asarray(c.classification)[m],np.asarray(c.intensity)[m]].astype('f4'))
    return np.concatenate(out) if out else np.zeros((0,5),'f4')
if __name__=='__main__':
    with ProcessPoolExecutor(4) as ex: a=np.concatenate(list(ex.map(load,[f'lidar/{t}.laz' for t in('1_2','1_4','2_1','2_3')])))
    np.save('pts.npy',a); print(a.shape,a.min(0),a.max(0)); print(dict(zip(*[v.tolist() for v in np.unique(a[:,3],return_counts=True)])))
