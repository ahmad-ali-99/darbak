"""Everyday places and road hazards from the daily OpenStreetMap extract of Iraq (Geofabrik).
usage: osm.py iraq-latest.osm.pbf"""
import json, sys, collections, osmium
from common import RAW
NAMED=("place","landuse","building","junction","man_made","residential","natural","waterway","bridge","railway")
ALT=("alt_name","old_name","loc_name","short_name","name:en","official_name","alt_name:ar","old_name:ar","name:ku","name:ckb","int_name")
KEYS=("amenity","shop","tourism","historic","leisure","office","healthcare","aeroway","craft")
KEEP=("name","name:ar","name:en","official_name","religion","phone","contact:phone","opening_hours","brand","brand:ar","operator","operator:ar","access","traffic_calming","highway","railway","military","alt_name","man_made","surveillance","surveillance:type","crossing","crossing:signals")+KEYS
AM=set("fuel charging_station car_wash parking place_of_worship pharmacy hospital clinic doctors dentist bank atm bureau_de_change police fire_station post_office townhall courthouse restaurant fast_food cafe ice_cream marketplace cinema theatre community_centre school university college kindergarten library bus_station".split())
VAL=dict(tourism=set("hotel motel guest_house museum attraction viewpoint zoo".split()),leisure=set("park stadium sports_centre water_park garden".split()),office={"government","diplomatic"},aeroway={"aerodrome"})
SHOP_NO_NAME=set("supermarket bakery car_repair mall tyres".split())
def wanted(t):
    named="name" in t or "name:ar" in t
    if t.get("amenity") in AM: return True
    if named and ("amenity" in t or "office" in t or "craft" in t or "leisure" in t or "tourism" in t or t.get("highway") in("bus_stop","services") or t.get("railway") in("station","halt")): return t.get("tourism")!="information"
    if "shop" in t: return named or t["shop"] in SHOP_NO_NAME
    for k,v in VAL.items():
        if t.get(k) in v: return named or k=="tourism" and t[k]!="viewpoint"
    return named and ("historic" in t or "healthcare" in t)
places=[]; road=[]; names=[]
for o in osmium.FileProcessor(sys.argv[1]).with_locations().with_areas(osmium.filter.KeyFilter(*KEYS,*NAMED)).with_filter(osmium.filter.KeyFilter(*KEYS,*NAMED,"traffic_calming","highway")):
    if o.is_node(): x,y=o.lon,o.lat
    elif o.is_area():
        X=[];Y=[]
        for r in o.outer_rings():
            for n in r: X.append(n.lon);Y.append(n.lat)
        if not X: continue
        x,y=(min(X)+max(X))/2,(min(Y)+max(Y))/2
    else: continue
    t={k:o.tags[k] for k in KEEP if k in o.tags}
    kind=next((k for k in NAMED if k in o.tags),None); nm=o.tags.get("name:ar") or o.tags.get("name")
    if nm and kind and o.tags.get("landuse")!="military" and "military" not in o.tags: names.append([round(x,6),round(y,6),kind,o.tags[kind],nm,[o.tags[k] for k in ALT if k in o.tags and o.tags[k]!=nm]+([o.tags["name"]] if o.tags.get("name") not in(None,nm) else [])])
    if wanted(t): places.append([round(x,6),round(y,6),t])
    elif o.is_node() and (t.get("highway") in("speed_camera","traffic_signals") or "traffic_calming" in t or t.get("highway")=="crossing" and (t.get("crossing")=="traffic_signals" or t.get("crossing:signals")=="yes") or t.get("man_made")=="surveillance" and t.get("surveillance")!="indoor" and t.get("surveillance:type")!="guard"): road.append([round(x,6),round(y,6),t])
print("osm places",len(places),collections.Counter(t.get("amenity") for *_,t in places).most_common(12)); print("hazards",len(road),collections.Counter(t.get("highway") or t.get("man_made") or "calming" for *_,t in road))
if len(sys.argv)<3: assert len(places)>5000
print("named features",len(names),collections.Counter(n[2] for n in names).most_common(12))
for k,v in(("places",places),("road",road),("names",names)): json.dump(v,open(f"{RAW}/osm_{k}.json","w"),ensure_ascii=False)
