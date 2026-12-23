"""Joins every step into campus.json, ground.webp and shade.webp."""
import json,math,sys
from PIL import Image,ImageDraw,ImageFilter
A=sys.argv[1].rstrip('/')+'/'  # apps/web/public/campus-data
D=json.load(open('campus_base.json'));M=json.load(open('mass.json'))
UB={f['properties'].get('BLDG_CODE'):f['properties'] for f in json.load(open('ubcv_buildings.geojson'))['features']}
H={'Octopus House':27.7,'Sea Otter House':24.9,'Herring House':24.4,'Sturgeon House':32.9,'Orca House':29.9}
for i,b in enumerate(D['buildings']):
    r=M.get(str(i))
    b.pop('s',None)
    if isinstance(r,list):
        b['s']=r;b['h']=round(max(s[0] if not isinstance(s[0],list) else max(s[0][0]*x+s[0][1]*z+s[0][2] for x,z in s[1]) for s in r),1)
    else:b['h']=H.get(b['n'],b['h'])
D['trees']=json.load(open('trees.json'));D['skyline']=json.load(open('skyline.json'));D['shrubs']=json.load(open('shrubs.json'))
json.dump(D,open(A+'campus.json','w'),ensure_ascii=False,separators=(',',':'))
X0,Z0,W,Hh=-560,-540,1240,1300
im=Image.new('L',(W,Hh));d=ImageDraw.Draw(im)
for b in D['buildings']:d.polygon([(x-X0,z-Z0) for x,z in b['o']],fill=255)
t=Image.new('L',(W,Hh));e=ImageDraw.Draw(t)
for x,z,h,r,k in D['trees']:
    r=r*(.8 if k else .5);e.ellipse([x-X0-r,z-Z0-r,x-X0+r,z-Z0+r],fill=150 if k else 60)
im=im.filter(ImageFilter.GaussianBlur(2.6));t=t.filter(ImageFilter.GaussianBlur(1.6))
Image.merge('RGB',(im,t,Image.new('L',im.size))).save(A+'shade.webp',quality=70,method=6)
import shutil,os;shutil.copy('ground.webp',A+'ground.webp')
for f in('campus.json','ground.webp','shade.webp'):print(f,os.path.getsize(A+f))
KIND={'bench':'bench','bicycle_parking':'rack','street_lamp':'lamp','bollard':'bollard','fire_hydrant':'hydrant','waste_basket':'bin','fountain':'fountain','flagpole':'flag'}
KX=111320*math.cos(math.radians(49.2662));props=[]
from shapely.geometry import Polygon,Point as Pt
solid=[Polygon(b['o']).buffer(0) for b in D['buildings'] if not b.get('roof')]
for e in json.load(open('props_osm.json'))['elements']:
    t=e['tags'];k=next((KIND[t[q]] for q in('amenity','highway','man_made','barrier','emergency') if t.get(q) in KIND),None)
    if t.get('artwork_type')=='totem_pole':k='pole'
    if t.get('name')=='Goddess of Democracy':k='goddess'
    if t.get('historic')in('monument','memorial') and t.get('name')in('Great Trek Cairn','Engineering Cairn'):k='cairn'
    if not k:continue
    c=e if 'lat' in e else e['center'];x=round((c['lon']+123.2512)*KX,1);z=round(-(c['lat']-49.2662)*111132,1)
    if not(-545<x<670 and -520<z<755) or any(s.contains(Pt(x,z)) for s in solid):continue
    props.append([k,x,z]+([float(t['direction'])] if t.get('direction','').replace('.','').isdigit() else []))
D['props']=props
# The Chan Centre's drum is missing from the map outline, so it comes from the scan.
from shapely.ops import unary_union
from shapely import affinity
r=lambda g:[[round(x,1),round(z,1)] for x,z in list(g.exterior.coords)[:-1]]
drum=affinity.rotate(affinity.scale(Pt(-283.2,-390.4).buffer(1,quad_segs=9),24.6,18.6),-52,origin=(-283.2,-390.4))
box=Polygon([(-303.5,-429.5),(-283,-433.5),(-278,-417),(-298,-411),(-303,-413),(-306,-420)])
office=Polygon([(-259,-410),(-248.5,-418),(-237,-399),(-245,-392)])
foyer=Polygon([(-283,-433.5),(-274,-434),(-250,-416),(-258,-407),(-262,-402),(-275,-405),(-300,-396),(-300,-374),(-296,-366),(-305,-358),(-312,-368),(-311,-388),(-303,-411)])
cafe=Pt(-311.5,-359).buffer(8.7,quad_segs=6)
whole=unary_union([drum,box,office,foyer.buffer(.2),cafe])
assert whole.geom_type=='Polygon',whole.geom_type
sec=[[21.6,drum],[14.3,box.difference(drum)],[9.7,office.difference(drum)],[8.9,cafe.difference(drum)],[6.2,foyer.difference(unary_union([drum,box,office,cafe]))]]
S2=[]
for h,g in sec:
    for q in(g.geoms if hasattr(g,'geoms') else [g]):
        if q.area>6:S2.append([h,r(q.simplify(.1))])
new={'n':'Chan Centre for the Performing Arts','h':21.6,'c':'CHAN','o':r(whole.simplify(.15)),'s':S2}
D['buildings']=[b for b in D['buildings'] if b.get('c') not in('CHAN','ULOT')]+[new] # ULOT is under MacInnes Field
# Narrow unnamed links that a path runs beneath are overhead walkways, not walls.
from shapely.geometry import LineString
for b in D['buildings']:
    if b.get('n') or b.get('c') or b.get('roof'):continue
    g=Polygon(b['o']).buffer(0);box=g.minimum_rotated_rectangle.exterior.coords
    if min(math.dist(box[0],box[1]),math.dist(box[1],box[2]))>8:continue
    if any(not s and LineString([D['nodes'][x],D['nodes'][y]]).intersection(g).length>.5 for x,y,s in D['edges']):
        b['roof']=1;b.pop('s',None);b['h']=min(b['h'],6);print('overhead link at',[round(v) for v in g.centroid.coords[0]],b['h'])
# Buildings are solid in the game, so routes can't cut through them.
from shapely.geometry import LineString
from shapely.strtree import STRtree
import collections
solid=[Polygon(b['o'],b.get('i',[])).buffer(0) for b in D['buildings'] if not b.get('roof')];tree=STRtree(solid)
def open_line(p,q,slack=.3):
    l=LineString([p,q]);return all(solid[i].intersection(l).length<=slack for i in tree.query(l))
N_=D['nodes'];before=len(D['edges'])
# half a metre of clearance for the player's shoulders
D['edges']=[e for e in D['edges'] if open_line(N_[e[0]],N_[e[1]])]
links=collections.defaultdict(list)
for x,y,stairs in D['edges']:
    if not stairs:links[x].append(y);links[y].append(x)
seen=set();best=set()
for n in links:
    if n in seen:continue
    group={n};todo=[n]
    while todo:
        for k in links[todo.pop()]:
            if k not in group:group.add(k);todo.append(k)
    seen|=group
    if len(group)>len(best):best=group
D['stepFree']=[i for i in D['stepFree'] if i in best];main=set(D['stepFree'])
print(before-len(D['edges']),'edges through buildings dropped;',len(main),'connected nodes')
for q in D['doors']:
    at=(q['x'],q['z'])
    if q['node'] not in main or not open_line(at,N_[q['node']],1.2):
        near=sorted(main,key=lambda i:math.dist(N_[i],at))[:60]
        pick=next((i for i in near if open_line(at,N_[i],1.2)),None)
        if pick is None:print('no stair-free way outdoors to',q['code'],q['at']);continue
        print('door',q['code'],q['at'],'moved to a path',round(math.dist(N_[pick],at)),'m away',open_line(at,N_[pick],1.2));q['node']=pick
# Nudge trees and street furniture off the lines people walk.
ways=[LineString([N_[x],N_[y]]) for x,y,_ in D['edges']]+[LineString([(q['x'],q['z']),N_[q['node']]]) for q in D['doors']]
way=STRtree(ways)
def nudge(x,z,gap):
    for _ in range(12):
        p=Pt(x,z);hits=[ways[i] for i in way.query(p.buffer(gap)) if ways[i].distance(p)<gap]
        if not hits:return round(x,1),round(z,1)
        w=min(hits,key=p.distance);c=w.interpolate(w.project(p));dx,dz=x-c.x,z-c.y;d=math.hypot(dx,dz)
        if d<.05:(ax,az),(bx,bz)=w.coords[0],w.coords[-1];L=math.dist(w.coords[0],w.coords[-1]) or 1;dx,dz,d=-(bz-az)/L,(bx-ax)/L,1
        x,z=c.x+dx/d*(gap+.1),c.y+dz/d*(gap+.1)
    return None
moved=gone=0;kept=[]
for t in D['trees']:
    r=nudge(t[0],t[1],.35*min(1.7,max(.4,t[2]/11))+.75)
    if r is None:gone+=1;continue
    moved+=r!=(t[0],t[1]);kept.append([*r,*t[2:]])
D['trees']=kept;print(moved,'trees moved,',gone,'removed')
json.dump(D,open(A+'campus.json','w'),ensure_ascii=False,separators=(',',':'));print(len(props),'props',os.path.getsize(A+'campus.json'))
