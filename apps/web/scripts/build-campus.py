"""Builds public/campus-data/campus.json, the geometry behind the 3D campus.

Usage: python3 -I scripts/build-campus.py OSM.json MAP.json public/campus-data/campus.json

OSM.json  Overpass API result for the query in QUERY below (ODbL, credit
          "OpenStreetMap contributors").
MAP.json  GET /api/map?west=-123.27&south=49.24&east=-123.22&north=49.28

Coordinates are metres from a point on Main Mall: x is east, z is south. No
washroom data goes in: the page reads that live, so it never goes stale here.
"""
import collections
import json
import math
import sys

BBOX = "49.2600,-123.2580,49.2705,-123.2440"
QUERY = "[out:json][timeout:60];(" + "".join(
    f'{kind}["{key}"]({BBOX});'
    for kind, key in [("way", "building"), ("relation", "building"), ("way", "highway"), ("way", "natural"),
                      ("way", "landuse"), ("way", "leisure"), ("node", "natural"), ("node", "entrance")]
) + ");out body geom;"
osm=json.load(open(sys.argv[1]));api=json.load(open(sys.argv[2]))
LAT0,LNG0=49.2662,-123.2512
KX=111320*math.cos(math.radians(LAT0));KY=111132
def P(lng,lat):return (round((lng-LNG0)*KX,1),round(-(lat-LAT0)*KY,1))
def ring(g):
  r=[P(p['lon'],p['lat']) for p in g if p]
  if len(r)>1 and r[0]==r[-1]:r=r[:-1]
  return r
def area(r):return sum(r[i][0]*r[(i+1)%len(r)][1]-r[(i+1)%len(r)][0]*r[i][1] for i in range(len(r)))/2
def cen(r):
  a=area(r)
  if abs(a)<1:return r[0]
  cx=cy=0
  for i in range(len(r)):
    x,y=r[i];X,Y=r[(i+1)%len(r)];c=x*Y-X*y;cx+=(x+X)*c;cy+=(y+Y)*c
  return (cx/6/a,cy/6/a)
def inside(p,r):
  x,y=p;c=False
  for i in range(len(r)):
    x1,y1=r[i];x2,y2=r[i-1]
    if (y1>y)!=(y2>y) and x<(x2-x1)*(y-y1)/(y2-y1)+x1:c=not c
  return c
ab=[]
for b in api['buildings']:
  f=b['footprint'];polys=[f['coordinates']] if f['type']=='Polygon' else f['coordinates']
  ab.append((b,[[P(*q[:2]) for q in poly[0]][:-1] for poly in polys]))
def match(r):
  c=cen(r);best=None
  for b,ps in ab:
    for p in ps:
      if inside(c,p) or inside(cen(p),r):
        d=math.dist(c,cen(p))
        if best is None or d<best[0]:best=(d,b)
  return best and best[1]
bl=[];used=set()
def add(r,holes,t):
  if abs(area(r))<12:return
  m=match(r);
  if m:used.add(m['id'])
  h=None
  try:h=float(t.get('height','').replace('m',''))
  except:pass
  try:lv=float(t.get('building:levels',''))
  except:lv=None
  if not h:h=m['heightM'] if m and m['heightM'] else (max(lv,1)*3.7+1 if lv is not None else 8)
  o={'n':t.get('name') or (m['name'] if m else None),'h':round(h,1),'o':r}
  if holes:o['i']=holes
  if m:o['c']=m['code'];o['b']=m['id']
  if t.get('building')=='roof':o['roof']=1
  bl.append(o)
paths=[];areas=[];trees=[];ents=[];water=[]
W={'primary':12,'secondary':10,'tertiary':9,'residential':7,'living_street':6,'service':4.5,'pedestrian':6,'footway':2.6,'path':2,'cycleway':3,'steps':3}
for e in osm['elements']:
  t=e.get('tags',{})
  if e['type']=='node':
    if t.get('natural')=='tree':trees.append(P(e['lon'],e['lat']))
    elif 'entrance' in t and t['entrance'] in('yes','main','yes;main','secondary'):ents.append((P(e['lon'],e['lat']),'main' in t['entrance']))
    continue
  if e['type']=='relation':
    if 'building' in t:
      outs=[ring(m['geometry']) for m in e['members'] if m.get('role')=='outer' and 'geometry' in m]
      ins=[ring(m['geometry']) for m in e['members'] if m.get('role')=='inner' and 'geometry' in m]
      for o in outs:
        if len(o)>2:add(o,[i for i in ins if len(i)>2 and inside(i[0],o)],t)
    continue
  r=ring(e['geometry'])
  closed=e['nodes'][0]==e['nodes'][-1] and len(r)>2
  if 'building' in t and closed:add(r,[],t)
  elif 'highway' in t and t['highway'] in W:
    if t.get('tunnel') in('yes',) or t.get('indoor')=='yes':continue
    if closed and (t.get('area')=='yes'):areas.append({'k':'plaza','o':r})
    raw=[P(p['lon'],p['lat']) for p in e['geometry']]
    o={'k':t['highway'],'w':W[t['highway']],'p':raw,'ids':e['nodes']}
    if t.get('name'):o['n']=t['name']
    if t.get('wheelchair')=='no':o['nw']=1
    if t.get('area')=='yes':o['area']=1
    paths.append(o)
  elif closed:
    k=t.get('natural') or t.get('landuse') or t.get('leisure')
    k={'grass':'grass','garden':'garden','park':'grass','meadow':'grass','recreation_ground':'grass','wood':'wood','scrub':'wood','shrubbery':'garden','water':'water','pitch':'pitch','allotments':'garden'}.get(k)
    if k:areas.append({'k':k,'o':r})
for b,ps in ab:
  if b['id'] in used:continue
  for p in ps:
    c=cen(p)
    if -500<c[0]<560 and -500<c[1]<700:bl.append({'n':b['name'],'h':b['heightM'] or 8,'o':p,'c':b['code'],'b':b['id']});used.add(b['id'])
# graph
idx={};nodes=[];edges=[]
def nid(i,p):
  if i not in idx:idx[i]=len(nodes);nodes.append(p)
  return idx[i]
for o in paths:
  ids=o.pop('ids')
  for i in range(len(ids)-1):
    a,b=nid(ids[i],o['p'][i]),nid(ids[i+1],o['p'][i+1])
    edges.append([a,b,1 if o['k']=='steps' or o.get('nw') else 0])
par=list(range(len(nodes)))
def f(x):
  while par[x]!=x:par[x]=par[par[x]];x=par[x]
  return x
for a,b,s in edges:
  if not s:par[f(a)]=f(b)
cnt=collections.Counter(f(i) for i in range(len(nodes)));main=cnt.most_common(1)[0][0]
good=[i for i in range(len(nodes)) if f(i)==main]
print('nodes',len(nodes),'main step-free comp',len(good))
# One door per mapped building: a mapped entrance if there is one, else the
# point on its outline nearest a step-free path. The page only uses doors of
# buildings that have washrooms, which can change without a rebuild.
def segd(p,a,b):
  dx,dy=b[0]-a[0],b[1]-a[1];L=dx*dx+dy*dy or 1;t=max(0,min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/L));q=(a[0]+t*dx,a[1]+t*dy);return math.dist(p,q),q
doors=[];allo=[x['o'] for x in bl];gn=[(i,nodes[i]) for i in good]
for b,ps in ab:
  outs=[x['o'] for x in bl if x.get('b')==b['id']]
  if not outs or not b['code']:continue
  cand=[]
  for e,mn in ents:
    if min(segd(e,o[i],o[(i+1)%len(o)])[0] for o in outs for i in range(len(o)))<1.5:
      cand.append((min(math.dist(e,p) for _,p in gn)+(0 if mn else 25),e,mn))
  if cand:cand.sort();e,src=cand[0][1],'main' if cand[0][2] else 'entrance'
  else:
    c=cen(outs[0]);R=max(math.dist(c,p) for o in outs for p in o)+60
    near=[(i,p) for i,p in gn if math.dist(c,p)<R and not any(inside(p,q) for q in outs)] or gn
    e=min((segd(p,o[j],o[(j+1)%len(o)]) for _,p in near for o in outs for j in range(len(o))),key=lambda z:z[0])[1];src='side'
  loc=[o for o in allo if min(math.dist(e,p) for p in o)<150]
  pos=None
  for rad in(2.5,3.5,5,7,9,12,16):
    opts=[]
    for k in range(24):
      p=(e[0]+rad*math.cos(k*math.pi/12),e[1]+rad*math.sin(k*math.pi/12))
      if any(inside(p,o) for o in loc) or min(segd(p,o[j],o[(j+1)%len(o)])[0] for o in loc for j in range(len(o)))<1.6:continue
      opts.append((min(math.dist(p,q) for _,q in gn),p))
    if opts:pos=min(opts)[1];break
  if not pos:print('no free spot',b['code']);continue
  n=min(gn,key=lambda g:math.dist(pos,g[1]))[0]
  doors.append({'code':b['code'],'x':round(pos[0],1),'z':round(pos[1],1),'node':n,'at':src})
for x in bl:x.pop('b',None)
json.dump({'buildings':bl,'paths':paths,'areas':areas,'trees':trees,'nodes':nodes,'edges':edges,'stepFree':good,'doors':doors},open(sys.argv[3],'w',encoding='utf-8'),separators=(',',':'),ensure_ascii=False)
print(len(bl),'buildings',len(doors),'doors')
