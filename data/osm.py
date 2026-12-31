"""Everyday places and road hazards from OpenStreetMap (Overpass): fuel, mosques, pharmacies, banks, bumps, cameras...
Small polite queries, one at a time; places outside Iraq are dropped here."""
import json, sys, time, urllib.request, urllib.parse, numpy as np, shapely
from common import RAW, IRAQ
F=lambda k,v,extra="":f'nwr["{k}"~"^({v})$"]{extra}'
Q=[("places",[F("amenity",v)]) for v in ("fuel|charging_station|car_wash|parking","place_of_worship","pharmacy|hospital|clinic|doctors|dentist","bank|atm|bureau_de_change|police|fire_station|post_office|townhall|courthouse","restaurant|fast_food|cafe|ice_cream|marketplace|cinema|theatre|community_centre","school|university|college|kindergarten|library|bus_station")]
Q+=[("places",['nwr["shop"]["name"]',F("shop","supermarket|bakery|car_repair|mall|tyres")]),("places",[F("tourism","hotel|motel|guest_house|museum|attraction|viewpoint|zoo"),'nwr["historic"]["name"]']),("places",[F("leisure","park|stadium|sports_centre|water_park",'["name"]'),F("office","government|diplomatic"),'nwr["healthcare"]["name"]','nwr["aeroway"="aerodrome"]["name"]'])]
Q+=[("road",['node["highway"="speed_camera"]','node["traffic_calming"]'])]
out={"places":{},"road":{}}; shapely.prepare(IRAQ); B="(29.0,38.7,37.4,48.7)"
for k,qs in Q:
    body=urllib.parse.urlencode({"data":f'[out:json][timeout:60];({"".join(q+B+";" for q in qs)});out tags center qt;'}).encode()
    for n in range(5):
        try:
            r=json.load(urllib.request.urlopen(urllib.request.Request("https://overpass-api.de/api/interpreter",data=body,headers={"User-Agent":"iraq-map-build/1.0"}),timeout=100))
            if r.get("remark"): raise RuntimeError(r["remark"])
            break
        except Exception as e:
            print(qs[0][:50],"retry",e,file=sys.stderr,flush=True)
            if n==4: raise
            time.sleep(15*(n+1))
    e=[(q["type"][0]+str(q["id"]),q.get("lon",q.get("center",{}).get("lon")),q.get("lat",q.get("center",{}).get("lat")),q.get("tags")) for q in r["elements"]]; e=[q for q in e if q[1] and q[3]]
    if e: m=shapely.intersects(IRAQ,shapely.points([q[1] for q in e],[q[2] for q in e])); e=[q for q,i in zip(e,m) if i]
    out[k].update({q[0]:q[1:] for q in e}); print(qs[0][:60],len(e),flush=True); time.sleep(4)
assert len(out["places"])>5000, len(out["places"])
for k,v in out.items(): json.dump(list(v.values()),open(f"{RAW}/osm_{k}.json","w"),ensure_ascii=False)
