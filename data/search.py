"""Places + areas + streets -> small per-governorate search files, and poi/label GeoJSON for the tiles."""
import pyarrow.parquet as pq, numpy as np, shapely, gzip, json, os, re, collections, sys
from common import *
os.makedirs(OUT+"/search",exist_ok=True); os.makedirs(OUT+"/gj",exist_ok=True)
CATS="other food cafe shop mall market pharmacy hospital clinic mosque church school university hotel fuel bank gov police park sport car office beauty tourism airport transport parking nature entertainment bakery area street building gate".split()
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
    known=any(p.search(nm) for _,p in NAMEHINT) or re.search(r"^(كراج|سوق|أسواق|اسواق|مجمع|عمارة|دائرة|مديرية|معهد|معرض|قاعة|نادي|ملعب|محطة|مركز|عيادة|مختبر)\b",nm) # says what it is: worth keeping even when the source is unsure
    if conf<(.08 if known else .15) or (c=="other" and conf<.6) or len(nm)<2 or len(nm)>90: continue
    x,y=shapely.get_coordinates(shapely.from_wkb(r["geometry"]))[0]; k=(nm,round(x,3),round(y,3))
    if k in seen: continue
    seen.add(k); alt=cm.get("en") or (n["primary"] if n["primary"]!=nm else ""); ph=(r["phones"] or [""])[0]
    P.append([nm,alt,c,x,y,conf,ph,""])
# ---- OpenStreetMap: mapped by people on the ground, so it wins over a page-derived pin nearby
AM=dict(fuel="fuel",charging_station="fuel",car_wash="car",parking="parking",pharmacy="pharmacy",hospital="hospital",clinic="clinic",doctors="clinic",dentist="clinic",bank="bank",atm="bank",bureau_de_change="bank",police="police",fire_station="gov",post_office="gov",townhall="gov",courthouse="gov",restaurant="food",fast_food="food",cafe="cafe",ice_cream="bakery",marketplace="market",cinema="entertainment",theatre="entertainment",community_centre="gov",school="school",kindergarten="school",library="school",university="university",college="university",bus_station="transport")
SH=dict(supermarket="market",convenience="market",greengrocer="market",butcher="market",bakery="bakery",pastry="bakery",confectionery="bakery",mall="mall",department_store="mall",car="car",car_repair="car",car_parts="car",tyres="car",hairdresser="beauty",beauty="beauty",cosmetics="beauty",travel_agency="tourism",chemist="pharmacy")
TO=dict(hotel="hotel",motel="hotel",guest_house="hotel",museum="tourism",attraction="tourism",viewpoint="tourism",zoo="park")
LE=dict(park="park",garden="park",stadium="sport",sports_centre="sport",water_park="entertainment")
GENERIC=dict(fuel="محطة وقود",mosque="جامع",church="كنيسة",pharmacy="صيدلية",bank="مصرف",hospital="مستشفى",police="مركز شرطة",parking="موقف سيارات",school="مدرسة",market="أسواق",bakery="مخبز",clinic="عيادة",car="خدمات سيارات",transport="كراج نقل")
def oname(t): return t.get("name:ar") or t.get("name") or t.get("official_name") or ""
def ocat(t):
    a=t.get("amenity")
    if a=="place_of_worship": return {"muslim":"mosque","christian":"church"}.get(t.get("religion"),"mosque" if re.search(r"جامع|مسجد|حسيني",oname(t)) else "tourism")
    return AM.get(a) or SH.get(t.get("shop")) or ("shop" if t.get("shop") else None) or TO.get(t.get("tourism")) or LE.get(t.get("leisure")) or ("airport" if t.get("aeroway") else None) or ("clinic" if t.get("healthcare") else None) or ("gov" if t.get("office") else None) or ("tourism" if t.get("historic") or t.get("tourism") else None) or ("transport" if t.get("highway")=="bus_stop" or t.get("railway") else None) or ("office" if t.get("craft") else None) or ("sport" if t.get("leisure") in("fitness_centre","pitch","swimming_pool","golf_course","sports_hall") else "entertainment" if t.get("leisure") else None) or ("gov" if a in("social_facility","public_building") else "entertainment" if a in("events_venue","nightclub","studio","arts_centre","internet_cafe") else "food" if a in("food_court","bbq") else "school" if a in("language_school","driving_school","training","prep_school","childcare") else "other" if a else None)
O=[]
def loadj(f): return json.load(open(f"{RAW}/{f}")) if os.path.exists(f"{RAW}/{f}") else []
for x,y,t in loadj("osm_places.json"):
    c=ocat(t); 
    if not c or t.get("military") or t.get("access") in("private","no") or any(k.startswith(("disused","abandoned")) for k in t): continue
    nm=oname(t).strip()
    if re.search(r"سيطر[ةه]|تفتيش|check ?point",nm,re.I): continue # security positions stay off the map
    if t.get("amenity")=="atm": nm=("صراف آلي "+(nm or t.get("operator:ar") or t.get("operator") or "")).strip()
    generic=not nm
    if generic: 
        if c not in GENERIC or c in("school","clinic"): continue
        b=t.get("brand:ar") or t.get("brand") or t.get("operator:ar") or t.get("operator"); nm=GENERIC[c]+(" "+b if b else "")
    O.append([nm[:90],"; ".join(dict.fromkeys(x for x in(t.get("name:en"),t.get("alt_name"),t.get("name")) if x and x!=nm)),c,x,y,.6 if generic else .95,t.get("phone") or t.get("contact:phone") or "",(t.get("opening_hours") or "")[:60]])
# Overture's own building / land-use / infrastructure outlines (also from OSM): covers us if the fetch above is missing
shapely.prepare(IRAQ)
def outlines(f,key,m,named=True):
    if not os.path.exists(f"{RAW}/{f}.parquet"): return
    t=pq.read_table(f"{RAW}/{f}.parquet",columns=["class","names","geometry"],filters=[("class","in",list(m))]); g=shapely.point_on_surface(shapely.make_valid(shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False)))); ok=shapely.intersects(IRAQ,g); xy=shapely.get_coordinates(g)
    for k,(c,n) in enumerate(zip(t["class"].to_pylist(),t["names"].to_pylist())):
        if not ok[k]: continue
        q=m[c]; nm=(dict(n["common"] or []).get("ar") or n["primary"]) if n else ""
        if not nm and (q not in GENERIC or named and q not in("mosque","church","parking","hospital","fuel")): continue
        O.append([(("صراف آلي "+nm).strip() if c=="atm" else nm or GENERIC[q])[:90],(dict(n["common"] or []).get("en") or "") if n else "",q,xy[k][0],xy[k][1],.9 if nm else .55,"",""])
outlines("building","class",dict(mosque="mosque",hospital="hospital",school="school",university="university",church="church",hotel="hotel",supermarket="market"))
outlines("land_use","class",dict(school="school",university="university",college="university",hospital="hospital",clinic="clinic",stadium="sport",park="park",cemetery="tourism",theme_park="entertainment"))
outlines("infrastructure","class",dict(bus_stop="transport",railway_station="transport",subway_station="transport",ferry_terminal="transport",fountain="tourism",dam="tourism",viewpoint="tourism",plant="office",marina="transport",recycling="office"))
outlines("infrastructure","class",dict(parking="parking",atm="bank",bus_station="transport",charging_station="fuel",international_airport="airport",regional_airport="airport",airport="airport"),named=False)
norm=lambda s:re.sub(r"[^\w]+","",re.sub("[أإآ]","ا",s).replace("ة","ه").replace("ى","ي"))
SECURITY=re.compile(r"مكافح[ةه] ال[اإ]رهاب|استخبارات|مخابرات|ال[أا]من الوطني|جهاز ال[أا]من|عمليات (بغداد|البصرة|نينوى|الأنبار|الانبار)|معسكر|ثكن[ةه]|مفارز|كلاب بوليسي|لواء \d|فوج |الحشد الشعبي|قاعد[ةه] (عسكري|جوي)|وزار[ةه] الدفاع|counter.?terror|intelligence (agency|service)|military|army base",re.I)
n0=len(O)+len(P); O=[p for p in O if not SECURITY.search(p[0]+" "+p[1])]; P=[p for p in P if not SECURITY.search(p[0]+" "+p[1])]; print("security sites left out",n0-len(O)-len(P))
gen=set(GENERIC.values()); near=collections.defaultdict(list); allp=[]
cosl=np.cos(np.radians(33.3))
def dup(p,rad):
    a,b=round(p[3]/.003),round(p[4]/.003); n=norm(p[0])
    for i in(-1,0,1):
        for j in(-1,0,1):
            for q in near[a+i,b+j]:
                d=np.hypot((q[3]-p[3])*cosl,q[4]-p[4])*111195
                if q[2]==p[2] and (d<rad and (p[0] in gen or q[0] in gen) or d<250 and norm(q[0])==n or d<60 and (n in norm(q[0]) or norm(q[0]) in n) or p[2] in("fuel","mosque","airport") and d<80): return q
before=collections.Counter(p[2] for p in P)
for p in sorted(O,key=lambda p:-p[5]-(.02 if re.search("[؀-ۿ]",p[0]) else 0))+sorted(P,key=lambda p:-p[5]):
    q=dup(p,120 if p[2] in("mosque","hospital","school") else 50)
    if q: q[6]=q[6] or p[6]; q[7]=q[7] or p[7]; q[1]=q[1] or p[1]; continue
    near[round(p[3]/.003),round(p[4]/.003)].append(p); allp.append(p)
# ---- Foursquare, GeoNames: only what nobody above already has
EX=json.load(open(RAW+"/extra.json")) if os.path.exists(RAW+"/extra.json") else dict(p=[],n=[]); TOP=[("Dining","food"),("Retail","shop"),("Health","clinic"),("Business","office"),("Landmarks","tourism"),("Travel","transport"),("Sports","sport"),("Arts","entertainment"),("Community","gov")]; ex0=len(allp)
for q in EX["p"]:
    nm,k,x,y,yr=q[:5]; c=k[1:] if k[:1]=="=" else None
    if not c:
        t=k.split(" > ")[-1].lower().replace(" ","_").replace("é","e"); c=next((c for c,p in RULES if t and p.search(t)),None) or next((c for a,c in TOP if k.startswith(a)),None)
        c=next((h for h,p in NAMEHINT if p.search(nm)),c)
    if not c or len(nm)>90 or SECURITY.search(nm) or re.search(r"سيطر[ةه]|check ?point|شرط[ةه]",nm,re.I): continue
    p=[nm,q[5] if len(q)>5 else "",c,x,y,.45 if yr>=2021 or k[:1]=="=" else .25,"",""]; n=norm(nm); a,b=round(x/.003),round(y/.003)
    if dup(p,120 if c in("mosque","hospital","school") else 50) or any(norm(v[0])==n or n and n in norm(v[1]) for i in(-1,0,1) for j in(-1,0,1) for v in near[a+i,b+j]): continue
    near[a,b].append(p); allp.append(p)
print("added from Foursquare and GeoNames",len(allp)-ex0)
P=allp; after=collections.Counter(p[2] for p in P); print("sources: osm/outlines",len(O)); print("places by kind (before -> after):",{c:(before[c],after[c]) for c in ("fuel","mosque","pharmacy","hospital","bank","school","market","parking","food","police")})
# ---- places people added in the app, already reviewed: they win over everything, and closed or corrected entries go
PE=(json.load(open(RAW+"/people.json")) if os.path.exists(RAW+"/people.json") else {}).get("add",[])
for q in PE:
    if q["kind"]!="add": P=[p for p in P if not(p[0]==q["was"] and np.hypot((p[3]-q["wx"])*cosl,p[4]-q["wy"])*111195<120)]
for q in PE:
    if q["kind"]!="gone" and not any(o["kind"]!="add" and o is not q and o["was"]==q["n"] and np.hypot((o["wx"]-q["x"])*cosl,o["wy"]-q["y"])*111195<120 for o in PE): P.append([q["n"],"",q["c"] if q["c"] in CATS else "other",q["x"],q["y"],1.,q["ph"],""])
print("places from people",len(PE))
# ---- entrances of the big places: nobody has named most of them, but the ground is mapped. An entrance is a mapped gate on the
# edge, or a road crossing it. It is named by its side and the street outside, never by an invented name
VK={"park":"park","theme_park":"park","zoo":"park","university":"university","college":"university","hospital":"hospital","stadium":"sport","cemetery":"tourism","fairground":"entertainment"}
GATEN=re.compile(r"بواب[ةه]|^باب |مدخل|[Gg]ate\b|[Ee]ntrance"); M=111195; gates=[]; core=lambda s:{w for w in re.sub(r"[^\w ]"," ",re.sub("[أإآ]","ا",s).replace("ة","ه").replace("ى","ي")).split() if w not in("متنزه","منتزه","حديقه","جامعه","مستشفي","كليه","ملعب","مدينه","مقبره","العام","التعليمي","Al","al","the")}
def entrances():
    lu=pq.read_table(RAW+"/land_use.parquet",columns=["class","names","geometry"],filters=[("class","in",list(VK))]); lu=lu.take([i for i,n in enumerate(lu["names"].to_pylist()) if n and n["primary"]])
    vg=shapely.make_valid(shapely.from_wkb(lu["geometry"].to_numpy(zero_copy_only=False))); ar=shapely.area(vg)*M*M*cosl; ok=(ar>12000)&shapely.intersects(IRAQ,vg)
    sg=pq.read_table(RAW+"/iq_seg.parquet",columns=["class","names","geometry","road_flags"]); sc=sg["class"].to_pylist(); sn=sg["names"].to_pylist(); sf=sg["road_flags"]; g=shapely.from_wkb(sg["geometry"].to_numpy(zero_copy_only=False)); rt=shapely.STRtree(g)
    it=pq.read_table(RAW+"/infrastructure.parquet",columns=["class","names","geometry"],filters=[("class","in",["gate","lift_gate","entrance","swing_gate"])]); ig=shapely.centroid(shapely.from_wkb(it["geometry"].to_numpy(zero_copy_only=False))); inn=it["names"].to_pylist(); gt=shapely.STRtree(ig); pt=shapely.STRtree(shapely.points([(p[3],p[4]) for p in P]))
    CAR={"primary","secondary","tertiary","residential","unclassified","service","living_street"}; FOOT={"footway","pedestrian","path","track","steps"}; done=[]
    for i in sorted(np.flatnonzero(ok),key=lambda i:-ar[i]):
        n=lu["names"][int(i)].as_py(); nm=(dict(n["common"] or []).get("ar") or n["primary"]).strip(); v=vg[i]
        if SECURITY.search(nm) or not re.search("[؀-ۿ]",nm) or any(k==norm(nm) and shapely.distance(v,w)*M<300 for k,w in done): continue
        done.append((norm(nm),v)); c=VK[lu["class"][int(i)].as_py()]; cx,cy=shapely.get_coordinates(shapely.point_on_surface(v))[0]; cen=shapely.centroid(v); edge=shapely.boundary(v); cand=[]
        # one entry for the place itself: copies of it from other sources inside the same ground become other names of it
        near_=v.buffer(60/M); inside=[P[j] for j in pt.query(near_,predicate="intersects")]; me=next((p for p in inside if norm(p[0])==norm(nm)),None)
        if me is None: me=[nm,"",c,cx,cy,.95,"",""]; P.append(me)
        me[2]=c; me[5]=.95; me.append(float(ar[i])); K=core(nm)
        for p in inside:
            if p is not me and p[2] in(c,"entertainment" if c=="park" else c) and core(p[0]) and core(p[0])<=K and len(p[0])<40: me[1]="; ".join(dict.fromkeys(x for x in (me[1],p[0],p[1]) if x)); me[6]=me[6] or p[6]; me[7]=me[7] or p[7]; p[2]=None
        for j in gt.query(edge.buffer(18/M),predicate="intersects"): cand.append((3,*shapely.get_coordinates(ig[j])[0],(inn[j] or {}).get("primary") or ""))
        for j in rt.query(edge,predicate="intersects"):
            if sc[j] not in CAR|FOOT: continue
            f=str(sf[int(j)].as_py() or "")
            if "is_tunnel" in f or "is_bridge" in f: continue
            # it must really go in: a road along the fence is not an entrance
            if shapely.length(shapely.intersection(g[j],v))*M<12: continue
            for q in shapely.get_coordinates(shapely.intersection(edge,g[j]))[:2]: cand.append((2 if sc[j] in CAR else 1,*q,""))
        cand.sort(key=lambda q:(-q[0],-len(q[3]))); pick=[]; gap=max(70,min(250,np.sqrt(ar[i])*.28))
        for q in cand:
            if all(np.hypot((q[1]-o[1])*cosl,q[2]-o[2])*M>gap for o in pick): pick.append(q)
            if len(pick)>=(8 if ar[i]>3e5 else 5): break
        used=collections.Counter(); out=[]
        for q in pick:
            dx,dy=(q[1]-cen.x)*cosl,q[2]-cen.y; a=(np.degrees(np.arctan2(dx,dy))+360)%360; side=["الشمالي","الشمالي الشرقي","الشرقي","الجنوبي الشرقي","الجنوبي","الجنوبي الغربي","الغربي","الشمالي الغربي"][int((a+22.5)//45)%8]; here=shapely.Point(q[1],q[2]); best=None
            for j in rt.query(here.buffer(130/M),predicate="intersects"):
                if sc[j] in FOOT or sc[j] in("motorway","motorway_link") or not(sn[j] and sn[j]["primary"]): continue
                s=pretty(dict(sn[j]["common"] or []).get("ar") or sn[j]["primary"]); d=shapely.distance(g[j],here)*M+(0 if not s.startswith("زقاق") else 60)
                if re.search("[؀-ۿ]",s) and not SECURITY.search(s) and (best is None or d<best[0]): best=(d,s)
            out.append([q,side,best and best[1]])
        for q,side,street in out:
            if q[3] and re.search("[؀-ۿ]",q[3]): label=q[3]
            else: label=f"المدخل {side}"+(f"، {street}" if street else "")
            used[label]+=1; label+=f" ({used[label]})" if used[label]>1 else ""
            gates.append([f"{nm}: {label}"[:110],nm,"gate",q[1],q[2],.9,"",""])
entrances(); P=[p for p in P if p[2]]; print("entrances",len(gates),"of",len({g[1] for g in gates}),"places"); P+=gates
imp={"gate":1,"airport":5,"hospital":4,"mall":4,"university":4,"park":3,"tourism":3,"fuel":3,"mosque":3,"hotel":3,"police":3,"gov":2,"bank":2,"market":2,"food":2,"cafe":2,"school":2,"pharmacy":2,"sport":2,"church":3}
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
    A.append([nm,"; ".join(v for v in {cm.get("en"),r["names"]["primary"],*[q["value"] for q in r["names"]["rules"] or []]} if v and v!=nm),r["subtype"],x,y,r.get("population") or 0,r.get("class") or "",(r.get("cartography") or {}).get("prominence") or 0])
# ---- every other named area: sectors, housing compounds, old quarter names, industrial zones, named buildings
B=[]; seenA=collections.defaultdict(list)
def addA(nm,alt,sub,x,y):
    nm=pretty(nm); n=norm(nm); 
    if len(nm)<2 or len(nm)>90 or SECURITY.search(nm): return
    for q in seenA[n]:
        if np.hypot((q[3]-x)*cosl,q[4]-y)*111195<(900 if sub!="building" else 150):
            if alt and alt not in q[1]: q[1]=(q[1]+"; "+alt).strip("; ")
            return
    e=[nm,alt,sub,x,y,0,"",0]; seenA[n].append(e); (B if sub=="building" else A).append(e)
for a in A: seenA[norm(a[0])].append(a)
PL=dict(city="locality",town="locality",village="locality",hamlet="locality",isolated_dwelling="locality",suburb="macrohood",quarter="neighborhood",neighbourhood="neighborhood",city_block="microhood",square="microhood",locality="microhood",farm="microhood",island="microhood",plot="microhood",allotments="microhood")
for x,y,kind,val,nm,alts in loadj("osm_names.json"):
    alt="; ".join(dict.fromkeys(a for v in alts for a in v.split(";")))
    if kind=="place":
        if val in PL: addA(nm,alt,PL[val],x,y)
    elif kind in("landuse","residential","natural"):
        if val not in("grass","forest","basin","reservoir","tree","tree_row"): addA(nm,alt,"microhood",x,y)
    elif kind in("building","man_made","railway"): addA(nm,alt,"building",x,y)
    elif kind=="junction": addA(nm,alt,"microhood",x,y)
a0=len(A)
for nm,alt,sub,x,y in EX["n"]:
    if not shapely.intersects_xy(IRAQ,x,y): continue
    k=next((q for v in [nm,*alt.split("; ")][:6] if v for q in seenA.get(norm(pretty(v)),()) if np.hypot((q[3]-x)*cosl,q[4]-y)*111195<2500),None)
    if k is None:
        n1=len(A); addA(nm,alt,sub,x,y)
        if len(A)>n1: A[-1][6]="gn" # findable, not drawn: these points can be a few hundred metres off
    elif alt and re.search("[؀-ۿ]",nm) and nm!=k[0] and nm not in k[1]: k[1]=(k[1]+"; "+nm).strip("; ")
print("areas added from GeoNames and OCHA",len(A)-a0)
def named(f,cls,sub):
    t=pq.read_table(f"{RAW}/{f}.parquet",columns=["class","subtype","names","geometry"]); k=[i for i,(n,c) in enumerate(zip(t["names"].to_pylist(),t["class"].to_pylist())) if n and n["primary"] and (cls is None or c in cls) and c!="military"]; t=t.take(k); g=shapely.point_on_surface(shapely.make_valid(shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False)))); ok=shapely.intersects(IRAQ,g); xy=shapely.get_coordinates(g)
    for i,n in enumerate(t["names"].to_pylist()):
        if ok[i]: cm=dict(n["common"] or []); nm=cm.get("ar") or n["primary"]; addA(nm,"; ".join(v for v in {cm.get("en"),n["primary"]} if v and v!=nm),sub,xy[i][0],xy[i][1])
named("land_use",{"residential","commercial","retail","industrial","construction","brownfield","garages","religious"},"microhood"); named("building",None,"building")
ph={(norm(p[0]),round(p[3],3),round(p[4],3)) for p in P}; B=[b for b in B if not any((norm(b[0]),round(b[3]+i/1000,3),round(b[4]+j/1000,3)) in ph for i in(-1,0,1) for j in(-1,0,1))]; print("areas",len(A),"named buildings not already places",len(B))
print("areas",collections.Counter((a[2],a[6]) for a in A))
ax=np.array([a[3] for a in A]); ay=np.array([a[4] for a in A]); areg=region_of(ax,ay)
# streets: one entry per name per ~4km cluster
s=pq.read_table(RAW+"/iq_seg.parquet",columns=["names","class","geometry"]); g=shapely.from_wkb(s["geometry"].to_numpy(zero_copy_only=False)); cen=shapely.get_coordinates(shapely.line_interpolate_point(g,.5,normalized=True)); ln=shapely.length(g)*105
S=collections.defaultdict(list); w=dict(motorway=5,trunk=4,primary=4,secondary=3,tertiary=2)
for i,(n,c) in enumerate(zip(s["names"].to_pylist(),s["class"].to_pylist())):
    if n and n["primary"]:
        cm=dict(n["common"] or []); nm=pretty(cm.get("ar") or n["primary"]); S[nm,round(cen[i,0]/.05),round(cen[i,1]/.05)].append((ln[i],i,w.get(c,1),"; ".join(v for v in dict.fromkeys([cm.get("en"),cm.get("alt"),n["primary"]]) if v and v!=nm)))
ST=[]
for (n,_,_),l in S.items():
    L=sum(a[0] for a in l); b=max(l); ST.append([n,"; ".join(dict.fromkeys(v for a in l for v in a[3].split("; ") if v))[:160],cen[b[1]][0],cen[b[1]][1],max(a[2] for a in l),L])
sreg=region_of(np.array([a[2] for a in ST]),np.array([a[3] for a in ST])); print("streets",len(ST))
# ---- which district is each thing in: shown under the name and searchable ("pharmacy karrada", "sector 14 sadr city")
da=pq.read_table(RAW+"/division_area.parquet",filters=[("country","=","IQ")]).select(["subtype","class","names","geometry"]).to_pylist(); da=[q for q in da if q["subtype"] in("county","localadmin","locality","macrohood","neighborhood","microhood") and q["names"]]
dg=shapely.make_valid(shapely.from_wkb([q["geometry"] for q in da])); tree=shapely.STRtree(dg); LV=dict(county=0,localadmin=1,locality=2,macrohood=3,neighborhood=4,microhood=5)
AKA=[(re.compile("الصدر"),"مدينة الصدر الثورة المدينة"),(re.compile("الكاظمي"),"الكاظمية"),(re.compile("الاعظمي|الأعظمي"),"الاعظمية"),(re.compile("الموصل"),"الموصل نينوى"),(re.compile("السيدية"),"السيدية"),(re.compile("العراصات"),"العرصات عرصات الهندية")]
PAR=[""]; pid={"":0}
CAP={"IQ-BG":"بغداد","IQ-BA":"البصرة","IQ-NI":"نينوى الموصل","IQ-AR":"اربيل هولير","IQ-SU":"السليمانية","IQ-DA":"دهوك","IQ-KI":"كركوك","IQ-AN":"الانبار الرمادي","IQ-SD":"صلاح الدين تكريت","IQ-DI":"ديالى بعقوبة","IQ-BB":"بابل الحلة","IQ-KA":"كربلاء","IQ-NA":"النجف","IQ-QA":"القادسية الديوانية","IQ-WA":"واسط الكوت","IQ-DQ":"ذي قار الناصرية","IQ-MA":"ميسان العمارة","IQ-MU":"المثنى السماوة","IQ-HA":"حلبجة"}
# a district answers to every name people have for it: things in الكندي are found under الحارثية too
akaD=[""]*len(da); ai=collections.defaultdict(list)
for a in A: ai[norm(a[0])].append(a)
for j,q in enumerate(da):
    if q["subtype"] in("county","localadmin"): continue
    n=pretty(dict(q["names"]["common"] or []).get("ar") or q["names"]["primary"]); v=[x.strip() for a in ai.get(norm(n),()) if a[1] and shapely.intersects_xy(dg[j],a[3],a[4]) for x in re.split("[;,،]",a[1])]; akaD[j]=" ".join(dict.fromkeys(x for x in v if re.search("[؀-ۿ]",x) and len(x)<30))
def parents(xs,ys):
    rg=region_of(xs,ys)
    a,b=tree.query(shapely.points(xs,ys),predicate="within"); by=collections.defaultdict(list)
    for i,j in zip(a,b): by[i].append(j)
    o=np.zeros(len(xs),np.int32)
    for i in range(len(xs)):
        js=by.get(i,[]); js.sort(key=lambda j:LV[da[j]["subtype"]]); ns=[pretty(dict(da[j]["names"]["common"] or []).get("ar") or da[j]["names"]["primary"]) for j in js]; good=[n for n in ns if not n.startswith("محلة")] or ns
        big=next((n for j,n in zip(js,ns) if da[j]["subtype"]=="macrohood" and not n.startswith("محلة")),None); show=big or next((n for n in reversed(good) if not re.match("قضاء|ناحية",n)),good[-1] if good else ""); k=" ".join(dict.fromkeys(ns)); k+=" "+" ".join(v for v in dict.fromkeys(akaD[j] for j in js) if v)+" "+" ".join(v for p,v in AKA if p.search(k))+" "+CAP[REGIONS[rg[i]]]; key=show+"|"+k
        if key not in pid: pid[key]=len(PAR); PAR.append(key)
        o[i]=pid[key]
    return o
apar=parents(ax,ay); spar=parents(np.array([a[2] for a in ST]),np.array([a[3] for a in ST])); ppar=parents(px,py); bx=np.array([b[3] for b in B]); by_=np.array([b[4] for b in B]); breg=region_of(bx,by_); bpar=parents(bx,by_); print("districts",len(PAR))
cl=lambda t:re.sub(r"[\t\n\r]+"," ",t or "").strip()
tot=0
# the size of the ground says how well known a place is
rank=lambda p:0 if p[2]=="gate" or p[5]<.3 else imp.get(p[2],1)+(1 if p[5]>.8 else 0)+(0 if len(p)<9 else 3 if p[8]>4e5 else 2 if p[8]>1e5 else 1 if p[8]>3e4 else 0)
for ri,rc in enumerate(REGIONS[1:],1):
    L=[]
    for k in np.flatnonzero(areg==ri):
        a=A[k]; L.append(({"city":9,"town":7,"village":5,"hamlet":4,"gn":2}.get(a[6],RANK[a[2]]+3),"area",a[0],a[1],a[3],a[4],"","",apar[k]))
    for k in np.flatnonzero(sreg==ri):
        a=ST[k]; L.append((a[4],"street",a[0],a[1],a[2],a[3],"","",spar[k]))
    for k in np.flatnonzero(preg==ri):
        p=P[k]; L.append((rank(p),p[2],p[0],p[1],p[3],p[4],p[6],p[7],ppar[k]))
    for k in np.flatnonzero(breg==ri):
        b=B[k]; L.append((2,"building",b[0],b[1],b[3],b[4],"","",bpar[k]))
    L.sort(key=lambda r:(r[1],r[4],r[5])); 
    used=sorted({r[8] for r in L}); num={v:i for i,v in enumerate(used)}
    out="#"+"\t".join(cl(PAR[v]) for v in used)+"\n"+"\n".join("\t".join([str(CATS.index(r[1])),str(r[0]),str(round(r[4]*1e5)),str(round(r[5]*1e5)),cl(r[2]),cl(r[3]),cl(r[6]),cl(r[7]),str(num[r[8]])]) for r in L)
    z=gzip.compress(out.encode(),9); open(f"{OUT}/search/{rc}.tsv","wb").write(z); tot+=len(z)
print("search MB",tot/1e6)
# cameras and speed bumps
os.makedirs(OUT+"/hazard",exist_ok=True); kind=lambda t: 0 if t.get("highway")=="speed_camera" else 2 if t.get("highway") in("traffic_signals","crossing") and "traffic_calming" not in t else 3 if t.get("man_made")=="surveillance" else 1
H=[(kind(t),x,y) for x,y,t in loadj("osm_road.json") if kind(t)!=1 or "traffic_calming" in t and t["traffic_calming"] not in("no","island","choker","chicane","painted_island")]
hr=region_of(np.array([h[1] for h in H]),np.array([h[2] for h in H])) if H else np.zeros(0); print("hazards",dict(collections.Counter(HAZARDS[h[0]] for h in H)))
for ri,rc in enumerate(REGIONS[1:],1): # signals and street cameras in a file of their own: older apps know only the first two kinds
    for name,ks in((rc,(0,1)),(rc+"-s",(2,3))): open(f"{OUT}/hazard/{name}.bin","wb").write(gzip.compress(json.dumps([[H[k][0],round(H[k][1]*1e5),round(H[k][2]*1e5)] for k in np.flatnonzero(hr==ri) if H[k][0] in ks],separators=(",",":")).encode(),9))
json.dump(CATS,open(OUT+"/search/cats.json","w"))
def feat(x,y,p,mz): return json.dumps({"type":"Feature","tippecanoe":{"minzoom":mz},"properties":p,"geometry":{"type":"Point","coordinates":[round(x,6),round(y,6)]}},ensure_ascii=False)
with open(OUT+"/gj/poi.json","w") as f:
    for p in P:
        if p[2]=="gate": f.write(feat(p[3],p[4],{"n":p[0].split(": ",1)[1],"c":"gate","r":0},16)+"\n"); continue
        if p[5]<.3: continue # findable, but too unsure to draw on the map
        i=rank(p); f.write(feat(p[3],p[4],{"n":p[0],"c":p[2],"r":i},12 if i>=5 else 13 if i>=4 else 14)+"\n")
with open(OUT+"/gj/label.json","w") as f:
    for a in A:
        kind={"region":"region","county":"county","locality":"city" if a[6]=="city" else "town" if a[6]=="town" else "village"}.get(a[2],"hood")
        if a[2]=="localadmin" or a[6]=="gn": continue
        mz={"region":4,"city":4,"county":7,"town":7,"village":10,"hood":13 if a[2]=="microhood" else 11}[kind]
        f.write(feat(a[3],a[4],{"n":a[0],"k":kind,"p":a[5]},mz)+"\n")
