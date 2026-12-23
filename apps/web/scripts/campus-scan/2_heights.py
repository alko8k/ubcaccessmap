import numpy as np
from scipy import ndimage as N
a=np.load('pts.npy'); X0,Z0,W,H=-560,-540,1180,1240; R=.5; w,h=int(W/R),int(H/R)
i=((a[:,0]-X0)/R).astype(int);j=((a[:,1]-Z0)/R).astype(int);ok=(i>=0)&(j>=0)&(i<w)&(j<h);a=a[ok];k=(j*w+i)[ok]
def fill(g):
    idx=N.distance_transform_edt(np.isnan(g),return_distances=False,return_indices=True);return g[tuple(idx)]
def red(sel,fn,init):
    g=np.full(w*h,init,'f4');fn.at(g,k[sel],a[sel,2]);g[g==init]=np.nan;return g.reshape(h,w)
g=a[:,3]==2
gr=red(g,np.minimum,np.float32(1e9)); dtm=N.gaussian_filter(fill(gr),4)
top=red(slice(None),np.maximum,np.float32(-1e9))
cnt=np.bincount(k,minlength=w*h); I=(np.bincount(k,a[:,4],w*h)/np.maximum(cnt,1)).reshape(h,w)
print('empty cells',np.isnan(top).mean())
dsm=N.median_filter(fill(top),3); n=dsm-dtm
np.savez_compressed('grid.npz',n=n.astype('f4'),dtm=dtm.astype('f4'),I=I.astype('f4'))
print('ground',np.percentile(dtm,[0,5,50,95,100]),'height max',n.max())
