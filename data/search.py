"""Places + areas + streets -> small per-governorate search files, and poi/label GeoJSON for the tiles."""
import pyarrow.parquet as pq, numpy as np, shapely, gzip, json, os, re, collections, sys
from common import *
os.makedirs(OUT+"/search",exist_ok=True); os.makedirs(OUT+"/gj",exist_ok=True)
CATS="other food cafe shop mall market pharmacy hospital clinic mosque church school university hotel fuel bank gov police park sport car office beauty tourism airport transport parking nature entertainment bakery area street".split()
RULES=[("fuel","gas_station|fuel|petrol|charging_station"),("pharmacy","pharmacy"),("hospital","^hospital|_hospital|emergency_room"),("clinic","clinic|doctor|dental|health|medical|surgery|laborator|diagnostic|outpatient|care_facility|womens_care|vision|physical_therapy"),
("mosque","muslim|mosque"),("church","christian|church"),("bakery","bakery|dessert|sweet|ice_cream|patisserie"),("cafe","cafe|coffee|tea_room|hookah"),("food","restaurant|eatery|food_court|diner|pizz|burger|bar$|food_stand|grill|kebab"),
("mall","shopping_mall|department_store|warehouse_club"),("market","grocery|supermarket|market|food_and_beverage_store|convenience"),("bank","bank|atm|money|currency|financial"),("university","university|college"),("school","school|education|learning|tutoring|library|kindergarten"),
("hotel","hotel|lodging|resort|motel|accommodation"),("airport","airport"),("police","police|fire_department"),("gov","government|embassy|court|civic|community|post_office|public_service"),("car","auto|car_|vehicle|tire"),("parking","parking"),
("transport","bus_station|train|taxi|transportation|transit"),("sport","gym|sport|fitness|stadium|swimming"),("park","park|garden|playground|zoo"),("tourism","historic|museum|monument|landmark|tourist|attraction|castle|archaeolog|travel_service"),
("nature","mountain|river|lake|island|valley|beach"),("entertainment","entertainment|cinema|theatre|event_or_party|music_venue|game"),("beauty","beauty|salon|barber|spa|wellness"),("shop","store|shop|retail|dealer|supplier"),("office","office|service|company|business|manufactur|industr|law|agency|organization")]
RULES=[(c,re.compile(p)) for c,p in RULES]
def cat(r):
    b=r["basic_category"]; tx=r["taxonomy"] or {}
    for s in [b,tx.get("primary")]+list(reversed(tx.get("hierarchy") or [])):
        if s:
            for c,p in RULES:
                if p.search(s): return c
    return "other"
NAMEHINT=[("mosque",r"^(جامع|مسجد|حسينية|مرقد|مزار)\b"),("hospital",r"^(مستشفى|مستشفي)\b"),("pharmacy",r"^صيدلية\b"),("fuel",r"^(محطة (وقود|تعبئة|بنزين|بانزين)|بانزينخانة|بنزينخانة)"),("school",r"^(مدرسة|ثانوية|اعدادية|إعدادية|متوسطة|روضة)\b"),("university",r"^(جامعة|كلية)\b"),("bank",r"^(مصرف|بنك)\b"),("food",r"^مطعم\b"),("hotel",r"^فندق\b"),("mall",r"(^|\s)مول(\s|$)"),("bakery",r"^(مخبز|افران|أفران|صمون|حلويات)\b"),("cafe",r"^(كافيه|مقهى|كوفي)\b"),("park",r"^(متنزه|منتزه|حديقة)\b"),("police",r"^مركز شرطة\b")]
NAMEHINT=[(c,re.compile(p)) for c,p in NAMEHINT]
rows=pq.read_table(RAW+"/iq_place.parquet",columns=["geometry","confidence","names","basic_category","taxonomy","phones","operating_status","brand"]).to_pylist()
P=[]; seen=set()
for r in rows:
    n=r["names"]; 
    if not n or not n["primary"] or r["operating_status"]=="permanently_closed": continue
    c=cat(r); cm=dict(n["common"] or []); nm=(cm.get("ar") or n["primary"]).strip()
    for k,p in NAMEHINT:
        if p.search(nm): c=k; break
    conf=r["confidence"] or 0
    # low-confidence rows without any category are mostly personal pages, not places
    if conf<.3 or (c=="other" and conf<.6) or len(nm)<2 or len(nm)>90: continue
    x,y=shapely.get_coordinates(shapely.from_wkb(r["geometry"]))[0]; k=(nm,round(x,3),round(y,3))
    if k in seen: continue
    seen.add(k); alt=cm.get("en") or (n["primary"] if n["primary"]!=nm else ""); ph=(r["phones"] or [""])[0]
    P.append([nm,alt,c,x,y,conf,ph])
imp={"airport":5,"hospital":4,"mall":4,"university":4,"park":3,"tourism":3,"fuel":3,"mosque":3,"hotel":3,"police":3,"gov":2,"bank":2,"market":2,"food":2,"cafe":2,"school":2,"pharmacy":2,"sport":2,"church":3}
px=np.array([p[3] for p in P]); py=np.array([p[4] for p in P]); preg=region_of(px,py)
print("places kept",len(P),collections.Counter(p[2] for p in P).most_common())
# areas
A=[]
d=pq.read_table(RAW+"/division.parquet",filters=[("country","=","IQ")]).to_pylist()
RANK=dict(region=5,county=3,localadmin=2,locality=3,macrohood=2,neighborhood=2,microhood=1)
for r in d:
    if r["subtype"] not in RANK or not r["names"]: continue
    cm=dict(r["names"]["common"] or []); nm=pretty(cm.get("ar") or r["names"]["primary"])
    x,y=shapely.get_coordinates(shapely.from_wkb(r["geometry"]))[0]
    A.append([nm,cm.get("en") or "",r["subtype"],x,y,r.get("population") or 0,r.get("class") or "",(r.get("cartography") or {}).get("prominence") or 0])
print("areas",collections.Counter((a[2],a[6]) for a in A))
ax=np.array([a[3] for a in A]); ay=np.array([a[4] for a in A]); areg=region_of(ax,ay)
# streets: one entry per name per ~4km cluster
s=pq.read_table(RAW+"/iq_seg.parquet",columns=["names","class","geometry"]); g=shapely.from_wkb(s["geometry"].to_numpy(zero_copy_only=False)); cen=shapely.get_coordinates(shapely.line_interpolate_point(g,.5,normalized=True)); ln=shapely.length(g)*105
S=collections.defaultdict(list); w=dict(motorway=5,trunk=4,primary=4,secondary=3,tertiary=2)
for i,(n,c) in enumerate(zip(s["names"].to_pylist(),s["class"].to_pylist())):
    if n and n["primary"]:
        cm=dict(n["common"] or []); S[pretty(cm.get("ar") or n["primary"]),round(cen[i,0]/.05),round(cen[i,1]/.05)].append((ln[i],i,w.get(c,1),cm.get("en") or ""))
ST=[]
for (n,_,_),l in S.items():
    L=sum(a[0] for a in l); b=max(l); ST.append([n,b[3],cen[b[1]][0],cen[b[1]][1],max(a[2] for a in l),L])
sreg=region_of(np.array([a[2] for a in ST]),np.array([a[3] for a in ST])); print("streets",len(ST))
cl=lambda t:re.sub(r"[\t\n\r]+"," ",t or "").strip()
tot=0
for ri,rc in enumerate(REGIONS[1:],1):
    L=[]
    for k in np.flatnonzero(areg==ri):
        a=A[k]; L.append((RANK[a[2]]+3,"area",a[0],a[1],a[3],a[4],""))
    for k in np.flatnonzero(sreg==ri):
        a=ST[k]; L.append((a[4],"street",a[0],a[1],a[2],a[3],""))
    for k in np.flatnonzero(preg==ri):
        p=P[k]; L.append((imp.get(p[2],1)+(1 if p[5]>.8 else 0),p[2],p[0],p[1],p[3],p[4],p[6]))
    L.sort(key=lambda r:(r[1],r[4],r[5])); 
    out="\n".join("\t".join([str(CATS.index(r[1])),str(r[0]),str(round(r[4]*1e5)),str(round(r[5]*1e5)),cl(r[2]),cl(r[3]),cl(r[6])]) for r in L)
    z=gzip.compress(out.encode(),9); open(f"{OUT}/search/{rc}.tsv","wb").write(z); tot+=len(z)
print("search MB",tot/1e6)
json.dump(CATS,open(OUT+"/search/cats.json","w"))
def feat(x,y,p,mz): return json.dumps({"type":"Feature","tippecanoe":{"minzoom":mz},"properties":p,"geometry":{"type":"Point","coordinates":[round(x,6),round(y,6)]}},ensure_ascii=False)
with open(OUT+"/gj/poi.json","w") as f:
    for p in P:
        i=imp.get(p[2],1)+(1 if p[5]>.8 else 0); f.write(feat(p[3],p[4],{"n":p[0],"c":p[2],"r":i},12 if i>=5 else 13 if i>=4 else 14)+"\n")
with open(OUT+"/gj/label.json","w") as f:
    for a in A:
        kind={"region":"region","county":"county","locality":"city" if a[6]=="city" else "town" if a[6]=="town" else "village"}.get(a[2],"hood")
        if a[2]=="localadmin": continue
        mz={"region":4,"city":4,"county":7,"town":7,"village":10,"hood":11}[kind]
        f.write(feat(a[3],a[4],{"n":a[0],"k":kind,"p":a[5]},mz)+"\n")
