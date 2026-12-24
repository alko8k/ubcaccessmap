import json,math
from PIL import Image,ImageDraw
LAT0,LNG0=49.2662,-123.2512;KX=111320*math.cos(math.radians(LAT0));KY=111132;X0,Z0,W,H=-560,-540,1240,1300;S=4
P=lambda c:(((c[0]-LNG0)*KX-X0)*S,(-(c[1]-LAT0)*KY-Z0)*S);Q=lambda c:((c[0]-X0)*S,(c[1]-Z0)*S)
im=Image.new('RGB',(W*S,H*S));d=ImageDraw.Draw(im)
D=json.load(open('campus_base.json'))
PAVE,ROAD,BED,GRASS=(255,0,0),(0,255,0),(0,0,255),(0,0,0)
def poly(f,c):
    g=f['geometry']
    if not g:return
    for pg in ([g['coordinates']] if g['type']=='Polygon' else g['coordinates']):
        # holes keep whatever was underneath
        m=Image.new('L',im.size) if len(pg)>1 else None
        if m:
            e=ImageDraw.Draw(m);e.polygon([P(p) for p in pg[0]],fill=255)
            for r in pg[1:]:e.polygon([P(p) for p in r],fill=0)
            im.paste(c,mask=m)
        else:d.polygon([P(p) for p in pg[0]],fill=c)
for a in D['areas']:
    if a['k'] in('wood','garden'):d.polygon([Q(p) for p in a['o']],fill=BED)
for f in json.load(open('ubcv_landscape_soft.geojson'))['features']:
    t=f['properties']['LSSOFT_TYPE'];poly(f,BED if t in('PlantingBed','OSPlantingBed','Wild','Garden','Farm') else GRASS)
# UBC maps these two lawns as garden beds
d.polygon([Q((-383.3+.882*u+.471*v,-353.8-.471*u+.882*v)) for u,v in((-21.5,-14),(21.5,-14),(21.5,16),(13,16),(8,14.6),(3,13.3),(-.2,12.8),(-6,14),(-10,15.6),(-21.5,16.4))],fill=GRASS)
x,y=Q((-360.3,-299.7));d.ellipse([x-10.5*S,y-10.5*S,x+10.5*S,y+10.5*S],fill=GRASS)
for f in json.load(open('ubcv_landscape_hard.geojson'))['features']:
    poly(f,ROAD if f['properties']['LSHARD_TYPE'] in('Driveway','Parking','Road') else PAVE)
for a in D['areas']:
    if a['k']=='plaza':d.polygon([Q(p) for p in a['o']],fill=PAVE)
def path(p,c,g=0):
    w=int((p['w']+g)*S);pts=[Q(q) for q in p['p']]
    if p.get('area'):return
    d.line(pts,fill=c,width=w,joint='curve')
    for x,y in pts:d.ellipse([x-w/2,y-w/2,x+w/2,y+w/2],fill=c)
R=("primary","secondary","tertiary","residential","living_street")
for p in D['paths']:
    if p['k'] in R:path(p,PAVE,3.2)
for p in D['paths']:
    if p['k'] in("footway","path","cycleway","pedestrian","steps"):path(p,PAVE)
for p in D['paths']:
    if p['k']=='service':path(p,ROAD)
for p in D['paths']:
    if p['k'] in R:path(p,ROAD)
for a in D['areas']:
    if a['k']=='water':d.polygon([Q(p) for p in a['o']],fill=BED)
# The paved circle and cross walks between the Rose Garden's beds
x,y=Q((-383.3,-353.8));d.ellipse([x-5.6*S,y-5.6*S,x+5.6*S,y+5.6*S],fill=PAVE)
for a,b in(((-22,0),(22,0)),((0,-13),(0,11.5))):d.line([Q((-383.3+.882*u+.471*v,-353.8-.471*u+.882*v)) for u,v in(a,b)],fill=PAVE,width=int(3.4*S))
im=im.resize((W*2,H*2),Image.LANCZOS);im.save('ground.webp',quality=82,method=6);im.resize((W,H)).save('ground.png')
import os;print(os.path.getsize('ground.webp'))
