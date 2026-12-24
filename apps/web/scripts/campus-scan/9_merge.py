"""Joins every step into campus.json, ground.webp and shade.webp."""
import json,math,sys
from PIL import Image,ImageDraw,ImageFilter
A=sys.argv[1].rstrip('/')+'/'  # apps/web/public/campus-data
KIOSK=[[-347.3, -337.4], [-344.2, -339.1], [-342.7, -336.3], [-345.8, -334.6]]
D=json.load(open('campus_base.json'));M=json.load(open('mass.json'))
UB={f['properties'].get('BLDG_CODE'):f['properties'] for f in json.load(open('ubcv_buildings.geojson'))['features']}
H={'Octopus House':27.7,'Sea Otter House':24.9,'Herring House':24.4,'Sturgeon House':32.9,'Orca House':29.9}
for i,b in enumerate(D['buildings']):
    r=M.get(str(i))
    b.pop('s',None)
    if isinstance(r,list):
        b['s']=r;b['h']=round(max(s[0] if not isinstance(s[0],list) else max(s[0][0]*x+s[0][1]*z+s[0][2] for x,z in s[1]) for s in r),1)
    else:b['h']=H.get(b['n'],b['h'])
# Exchange Residence (2019) is newer than the scan: its blocks are laid out by hand from the
# architect's published photos and storey counts. `m` names each section's walls in styles.ts.
from shapely.geometry import Polygon,Point as Pt
def frame(o,to,side):
    L=math.dist(o,to);u=((to[0]-o[0])/L,(to[1]-o[1])/L);v=(-u[1]*side,u[0]*side)
    def quad(s0,s1,d0,d1):return Polygon([(o[0]+u[0]*s+v[0]*d,o[1]+u[1]*s+v[1]*d) for s,d in((s0,d0),(s1,d0),(s1,d1),(s0,d1))])
    return quad
ring=lambda g:[[round(x,1),round(z,1)] for x,z in list(g.exterior.coords)[:-1]]
west=frame((232.1,-314.3),(192.2,-292.9),-1)
legs=[(frame((253.8,-324.7),(267.6,-280.4),1),42,11.5,46,15.9,18.2),(frame((267.7,-274.4),(282.6,-238.3),1),33,1,39,19,19),(frame((283.1,-229.9),(303.3,-192.5),1),24,1,42.4,16,16)]
parts=[]
def block(q,top,s0,s1,d0,d1):
    parts.extend([(top-3,'white',q(s0,s1,d0,d1)),(top,'crown',q(s0+.35,s1-.35,d0+.35,d1-.35))])
block(west,30,5,40,2,17.6)
parts+=[(30,'brown',west(.5,5,2.4,17.2)),(29.4,'link',west(-5.5,.5,4,15.5)),(33,'core',west(40,45.4,2,9)),(29.4,'link',west(40,44.6,9,17))]
for q,top,s0,s1,wide,deck in legs:
    end=s1-6.5
    block(q,top,s0+2,end-4.5,1.6,deck)
    parts+=[(top,'brown',q(end-4.5,end,2,deck-.4)),(top+3.2,'core',q(end,s1,1.6,8.5)),(top-.6,'link',q(end,s1-.6,8.5,deck-1))]
    if s0==1:parts.append((top-.6,'link',q(-5.6,s0+2,4,deck-1.5)))
A_=legs[0][0]
parts+=[(49.8,'dark',A_(0,9.5,.3,15.6)),(45.8,'corner',A_(-.15,3.6,.15,5.4)),(41.4,'link',A_(9.5,13.5,1.4,15))]
for i,b in enumerate(D['buildings']):
    if b['n']=='Exchange Residence':
        whole=Polygon(b['o']).buffer(0)
        # The podium steps back from the street behind its concrete portals, and leaves room for the west stair.
        base=whole.buffer(.15,join_style=2)
        for strip in(west(-4,60,-9,1.6),west(45.4,60,-9,30),*(q(-1,s1+(9 if q is legs[2][0] else 1),-9,1.6) for q,_,_,s1,_,_ in legs),legs[0][0](-9,1.6,-9,30)):base=base.difference(strip)
        base=base.buffer(-.3,join_style=2).buffer(.3,join_style=2)
        for g in(base.geoms if hasattr(base,'geoms') else [base]):parts.append((7.4,'base',g))
        parts.sort(key=lambda p:-p[0])
        b.update(h=49.8,s=[[h,ring(g)] for h,_,g in parts],m=[m for _,m,_ in parts])
# Solid things drawn by landmarks.ts: the deck over the bus loop (walk-under) and the stairs up to it.
D['buildings']+=[
 {'n':None,'h':6.6,'roof':1,'s':[],'o':[[197.3,-275.8],[242.3,-299.7],[249.2,-277],[249.9,-267.4],[264.9,-231.4],[269.3,-222.6],[288.9,-186.1],[262.4,-185],[216.6,-271.6]]},
 {'n':None,'h':5,'s':[],'o':[[303.3,-192.5],[314.7,-171.6],[310.3,-169.2],[298.9,-190.1]]},
]
# The Rose Garden Parkade is underground: only its stair pavilion stands above the garden's plaza.
for b in D['buildings']:
    if b.get('c')=='PARR':b.update(h=3.2,o=KIOSK,s=[[3.2,KIOSK]])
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
# Benches along the Rose Garden's north walk, as in photos
for u in(-16,-8,8,16):props.append(['bench',round(-383.3+.882*u-.471*13.75,1),round(-353.8-.471*u-.882*13.75,1)])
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
    if b.get('n') or b.get('c') or b.get('roof') or b.get('s')==[]:continue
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
