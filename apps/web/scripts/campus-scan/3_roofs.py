"""Roof shapes from the scan: each footprint becomes a few flat or sloped sections."""
import json,math,sys
import numpy as np,shapely
from shapely import affinity
from shapely.geometry import Polygon,MultiPolygon,box
from scipy import ndimage as N
from skimage import measure
from concurrent.futures import ProcessPoolExecutor
G=np.load('grid.npz');n=G['n'];X0,Z0,R=-560,-540,.5
D=json.load(open('campus_base.json'))
import re
NEW=re.compile('Brock Commons|Exchange Res|Focal|Herring|Sturgeon|Orca|Octopus|Sea Otter|Arts Student|Residential School|Recreation Centre North|Shrum|Aquatic Centre$|Gateway|MacIsaac|Dan On|Third Space')
def sample(x,z):
    return N.map_coordinates(n,[(z-Z0)/R-.5,(x-X0)/R-.5],order=1,mode='nearest')
def axis(P):
    c=np.array(P.exterior.coords);d=np.diff(c,axis=0);L=np.hypot(*d.T);a=np.arctan2(d[:,1],d[:,0])
    s=(L*np.exp(4j*a)).sum(); return np.angle(s)/4
def plane(x,y,h):
    A=np.c_[x,y,np.ones_like(x)];w=np.ones_like(h)
    for _ in range(6):
        c=np.linalg.lstsq(A*w[:,None],h*w,rcond=None)[0];r=np.abs(A@c-h);w=1/np.sqrt(np.maximum(r,.15))
    return c,np.median(np.abs(A@c-h))
def build(ix):
    b=D['buildings'][ix];F=Polygon(b['o'],b.get('i',[])).buffer(0)
    if F.is_empty or b.get('roof'): return ix,None
    if isinstance(F,MultiPolygon):F=max(F.geoms,key=lambda g:g.area)
    t=axis(F);o=F.centroid;Q=affinity.rotate(F,-t,origin=o,use_radians=True);x0,y0,x1,y1=Q.bounds
    s=.5;xs=np.arange(x0-1.5,x1+1.5,s)+s/2;ys=np.arange(y0-1.5,y1+1.5,s)+s/2;gx,gy=np.meshgrid(xs,ys)
    c_,s_=math.cos(t),math.sin(t);wx=o.x+(gx-o.x)*c_-(gy-o.y)*s_;wy=o.y+(gx-o.x)*s_+(gy-o.y)*c_
    h=sample(wx,wy);core=Q.buffer(-.7);core=core if core.area>Q.area*.3 else Q
    m=shapely.contains_xy(core,gx,gy)
    if m.sum()<8: return ix,None
    hm=N.median_filter(h,5)
    med=float(np.median(hm[m]))
    if med<2.2 or NEW.search(b['n'] or ''): return ix,'new'
    gyy,gxx=np.gradient(hm,s);slope=np.hypot(gxx,gyy)
    # sloped roofs split by which way they face, flat ones stay whole
    smooth_x,smooth_y=N.uniform_filter(gxx,5),N.uniform_filter(gyy,5);sl=np.hypot(smooth_x,smooth_y)
    rough=np.sqrt(np.maximum(N.uniform_filter((h-hm)**2,5),0))
    ok=m&(slope<1.3)&(rough<.8)
    face=np.where(sl<.2,0,1+np.round(np.arctan2(smooth_y,smooth_x)/(math.pi/2)).astype(int)%4)
    lab=np.zeros(h.shape,int);k=0
    for f in range(5):
        q=ok&(face==f)
        # join neighbours only when the height step between them is small
        ex=q[:,1:]&q[:,:-1]&(np.abs(np.diff(hm,axis=1))<(.3 if f==0 else .7));ey=q[1:]&q[:-1]&(np.abs(np.diff(hm,axis=0))<(.3 if f==0 else .7))
        from scipy.sparse import coo_matrix;from scipy.sparse.csgraph import connected_components
        idx=np.arange(h.size).reshape(h.shape)
        a=np.r_[idx[:,1:][ex],idx[1:][ey]];d=np.r_[idx[:,:-1][ex],idx[:-1][ey]]
        nc,l=connected_components(coo_matrix((np.ones(len(a)),(a,d)),shape=(h.size,)*2),directed=False)
        l=l.reshape(h.shape);cnt=np.bincount(l[q],minlength=nc);keep=np.where(cnt*s*s>=max(9,min(24,Q.area*.012)))[0]
        for c in keep:
            z=(l==c)&q
            # a strip along a step in height is not a sloped roof
            wide=N.binary_erosion(z,np.ones((3,3)),iterations=1 if f==0 else 4)
            if wide.sum()<(4 if f==0 else 30):continue
            k+=1;lab[z]=k
    if k==0:lab[m]=1;k=1
    fit={}
    for r in range(1,k+1):
        q=lab==r;co,res=plane(gx[q]-o.x,gy[q]-o.y,hm[q]);g=math.hypot(co[0],co[1])
        fit[r]=[co if g>.16 and res<.7 and q.sum()>100 else np.array([0,0,np.median(hm[q])]),q.sum()]
    # merge flat neighbours at nearly the same height
    par={r:r for r in fit}
    ring=N.grey_dilation(lab,5)
    pairs=set(zip(lab[(ring!=lab)&(lab>0)].tolist(),ring[(ring!=lab)&(lab>0)].tolist()))
    for a,d in sorted(pairs):
        while par[a]!=a:a=par[a]
        while par[d]!=d:d=par[d]
        if a==d:continue
        A,B=fit[a],fit[d]
        if not A[0][:2].any() and not B[0][:2].any() and abs(A[0][2]-B[0][2])<.7:
            fit[a]=[np.array([0,0,(A[0][2]*A[1]+B[0][2]*B[1])/(A[1]+B[1])]),A[1]+B[1]];par[d]=a
    def root(r):
        while par[r]!=r:r=par[r]
        return r
    lut=np.array([0]+[root(r) for r in range(1,k+1)]);lab=lut[lab]
    lab=lab[tuple(N.distance_transform_edt(lab==0,return_distances=False,return_indices=True))]
    lab=N.generic_filter(lab,lambda v:np.bincount(v.astype(int)).argmax(),5) if lab.size<400000 else lab
    ids=[r for r in np.unique(lab)]
    e=4;H,W=[-(-v//e)*e for v in lab.shape];lab=np.pad(lab,((0,H-lab.shape[0]),(0,W-lab.shape[1])),mode='edge')
    lab=np.apply_along_axis(lambda v:np.bincount(v).argmax(),2,lab.reshape(H//e,e,W//e,e).transpose(0,2,1,3).reshape(H//e,W//e,-1))
    big=N.generic_filter(lab,lambda v:np.bincount(v.astype(int)).argmax() if (v==v[4]).sum()<4 else v[4],3)
    lab=big;s2=s*e
    from rasterio import features
    from rasterio.transform import from_origin
    tr=None
    shp=[];rid=[]
    for g,v in features.shapes(lab.astype('int32'),connectivity=4):
        P=shapely.geometry.shape(g);P=affinity.affine_transform(P,[s2,0,0,s2,xs[0]-s/2,ys[0]-s/2]);shp.append(P);rid.append(int(v))
    shp=shapely.coverage_simplify(np.array(shp),1.1) if len(shp)>1 else shp
    out=[]
    for P,r in zip(shp,rid):
        P=P.buffer(0).intersection(Q)
        for g in (P.geoms if hasattr(P,'geoms') else [P]):
            if g.geom_type!='Polygon' or g.area<5 or g.buffer(-.4).is_empty:continue
            co=fit[r][0]
            if co[:2].any():
                hh=[co[0]*(x-o.x)+co[1]*(y-o.y)+co[2] for x,y in g.exterior.coords]
                if min(hh)<1.5 or max(hh)>hm[m].max()+1.5:co=np.array([0,0,float(np.clip(np.median(hh),2.5,None))])
            if not co[:2].any() and co[2]<1.6:continue
            W=affinity.rotate(shapely.simplify(g,.15),t,origin=o,use_radians=True)
            rg=[[[round(x,1),round(y,1)] for x,y in q.coords[:-1]] for q in [W.exterior,*W.interiors] if len(q.coords)>3]
            if not co[:2].any():hv=round(float(co[2]),1)
            else:
                a,d=co[0]*c_-co[1]*s_,co[0]*s_+co[1]*c_ ;hv=[round(float(a),3),round(float(d),3),round(float(co[2]-a*o.x-d*o.y),2)]
            out.append([hv,*rg])
    return ix,out or None
if __name__=='__main__':
    with ProcessPoolExecutor(8) as ex:res=dict(ex.map(build,range(len(D['buildings'])),chunksize=4))
    json.dump(res,open('mass.json','w'),separators=(',',':'))
    v=[r for r in res.values() if isinstance(r,list)];print(len(v),'scanned',sum(map(len,v)),'sections',sum(isinstance(s[0],list) for r in v for s in r),'sloped; new:',[(D['buildings'][i]['n'],D['buildings'][i]['h']) for i,r in res.items() if r=='new'],'none',sum(r is None for r in res.values()))
    import os;print(os.path.getsize('mass.json'))
