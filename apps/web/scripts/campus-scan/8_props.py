import json,math,urllib.request,urllib.parse,collections
q='''[out:json][timeout:50][bbox:49.2590,-123.2590,49.2712,-123.2420];
(nwr[amenity~"^(bench|fountain|bicycle_parking|waste_basket)$"];nwr[highway=street_lamp];nwr[man_made~"flagpole|totem_pole|street_cabinet"];nwr[tourism=artwork];nwr[historic];node[barrier=bollard];node[emergency~"phone|fire_hydrant"];node[highway=bus_stop];);out center tags;'''
r=urllib.request.Request('https://overpass-api.de/api/interpreter',data=urllib.parse.urlencode({'data':q}).encode(),headers={'User-Agent':'campus-map-build/1.0'})
o=json.load(urllib.request.urlopen(r,timeout=55));json.dump(o,open('props_osm.json','w'))
c=collections.Counter()
for e in o['elements']:
    t=e['tags'];k=t.get('amenity') or t.get('highway') or t.get('man_made') or t.get('tourism') or t.get('historic') or t.get('barrier') or t.get('emergency');c[k]+=1
    la,lo=(e.get('lat'),e.get('lon')) if 'lat' in e else (e['center']['lat'],e['center']['lon'])
    if k in('fountain','flagpole','totem_pole','artwork') or 'historic' in t:print(k,t.get('name'),t.get('artwork_type'),t.get('height'),round((lo+123.2512)*111320*math.cos(math.radians(49.2662))),round(-(la-49.2662)*111132))
print(c)
