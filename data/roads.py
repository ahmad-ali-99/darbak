"""Roads straight from the daily OpenStreetMap extract, written in the layout the rest of the build reads.
Gains over the monthly source: days-old edits, tagged roundabouts, 'only' turn rules, concrete blocks that close a street.
usage: roads.py iraq-latest.osm.pbf"""
import sys, re, collections, numpy as np, shapely, osmium, pyarrow as pa, pyarrow.parquet as pq
from common import RAW, IRAQ
CLS=set("motorway trunk primary secondary tertiary unclassified residential living_street service track footway path pedestrian steps cycleway bridleway".split())
CARS=set("motorway trunk primary secondary tertiary unclassified residential living_street service track unknown".split())
BLOCK=set("bollard block jersey_barrier log debris wall fence".split())
f=sys.argv[1]; date=osmium.io.Reader(f).header().get("osmosis_replication_timestamp")[:10]; open(RAW+"/osm_date.txt","w").write(date)
blocks=set(); W=[]; use=collections.Counter(); R=[]
for o in osmium.FileProcessor(f).with_locations().with_filter(osmium.filter.KeyFilter("highway","barrier","restriction","restriction:motorcar")):
    if o.is_node():
        t=o.tags
        if t.get("barrier") in BLOCK and t.get("access") not in("yes","permissive") and t.get("motor_vehicle")!="yes": blocks.add(o.id)
    elif o.is_way():
        t=dict(o.tags); h=t.get("highway")
        if not h or t.get("area")=="yes": continue
        con=False
        if h=="construction": con=True; h=t.get("construction","road")
        link=h.endswith("_link"); h=h.removesuffix("_link")
        if h in("road","minor","yes"): h="unknown"
        if h not in CLS and h!="unknown": continue
        n=[(q.ref,q.lon,q.lat) for q in o.nodes if q.location.valid()]; n=[q for i,q in enumerate(n) if i==0 or q[0]!=n[i-1][0]]
        if len(n)<2: continue
        W.append((o.id,h,link,con,t,n)); s=set(q[0] for q in n)
        for r,_,_ in n: use[r]+=1
        use[n[0][0]]+=1; use[n[-1][0]]+=1
    elif o.is_relation():
        t=o.tags; k=t.get("restriction:motorcar") or t.get("restriction")
        if t.get("type")!="restriction" or not k: continue
        if re.search("motorcar|motor_vehicle",t.get("except","")): continue
        m=collections.defaultdict(list)
        for q in o.members: m[q.role].append((q.type,q.ref))
        v=[r for ty,r in m["via"] if ty=="n"]
        if len(v)==1 and m["from"] and m["to"]: R.append((k,[r for _,r in m["from"]],v[0],[r for _,r in m["to"]]))
print("ways",len(W),"blocked points",len(blocks),"turn rules",len(R),"data of",date)
shapely.prepare(IRAQ); lines=np.array([shapely.linestrings([q[1:] for q in w[5]]) for w in W]); ok=shapely.intersects(IRAQ,lines)
def access(t):
    for k in("motorcar","motor_vehicle","vehicle","access"):
        v=t.get(k)
        if v in("no","agricultural","forestry","military"): return "no"
        if v in("private","delivery","customers","destination","permit"): return "private"
        if v: return "yes"
    return "yes"
def kph(v):
    m=re.match(r"\s*(\d+)(\s*mph)?",v or ""); return int(m[1]) and round(int(m[1])*(1.609 if m[2] else 1)) if m else 0
segs=[]; at_node=collections.defaultdict(set)
K=np.pi/180*6371008.8
for w,good in zip(W,ok):
    if not good: continue
    wid,h,link,con,t,n=w; ids=[q[0] for q in n]; cuts=[i for i in range(1,len(n)-1) if ids[i] in blocks and use[ids[i]]==1] if h in CARS else []
    acc=access(t); ow=t.get("oneway"); rb=t.get("junction") in("roundabout","circular"); one=0
    if ow in("yes","true","1"): one=1
    elif ow in("-1","reverse"): one=-1
    elif ow is None and (rb or h=="motorway"): one=1
    fl=[k for k,c in(("is_under_construction",con),("is_link",link),("is_bridge",t.get("bridge") not in(None,"no")),("is_tunnel",t.get("tunnel") not in(None,"no","building_passage")),("is_roundabout",rb)) if c]
    nm=t.get("name") or t.get("name:ar") or t.get("name:ku") or t.get("name:en"); cm=[(k[5:],v) for k,v in t.items() if k in("name:ar","name:en","name:ku","name:ckb")]; al=";".join(t[k] for k in("alt_name","old_name","loc_name","short_name","official_name") if k in t); cm+=[("alt",al)] if al else []
    ar=[]
    if one: ar.append(dict(access_type="denied",when=dict(heading="backward" if one>0 else "forward"),between=None))
    if acc=="no": ar.append(dict(access_type="denied",when=dict(mode=["motor_vehicle"]),between=None))
    if acc=="private": ar.append(dict(access_type="allowed",when=dict(recognized=["as_private"]),between=None))
    sp=kph(t.get("maxspeed")); parts=[]; a=0
    for c in cuts+[len(n)-1]: parts.append((a,c)); a=c
    for pi,(a,b) in enumerate(parts):
        q=n[a:b+1]; xy=np.array([p[1:] for p in q]); d=np.hypot(np.diff(xy[:,0])*np.cos(np.radians(xy[:-1,1])),np.diff(xy[:,1]))*K; cum=np.concatenate([[0],np.cumsum(d)])
        if cum[-1]<=0: continue
        sid=f"w{wid}" if len(parts)==1 else f"w{wid}.{pi}"; cs=[]
        for i,p in enumerate(q):
            end=i in(0,len(q)-1)
            if end or use[p[0]]>1:
                cid=f"n{p[0]}"+(f"|{sid}" if p[0] in blocks and end and use[p[0]]==1 else ""); cs.append(dict(connector_id=cid,at=float(cum[i]/cum[-1]))); at_node[p[0]].add(sid)
        segs.append(dict(id=sid,wid=wid,names=dict(primary=nm,common=cm) if nm else None,**{"class":h},subclass="link" if link else None,connectors=cs,road_flags=[dict(values=fl,between=None)] if fl else None,access_restrictions=ar or None,speed_limits=[dict(max_speed=dict(value=sp,unit="km/h"),between=None)] if 5<=sp<=160 else None,prohibited_transitions=[],routes=[dict(ref=t["ref"].split(";")[0].strip())] if t.get("ref") else None,geometry=shapely.to_wkb(shapely.linestrings(xy))))
by=collections.defaultdict(list)
for s in segs: by[s["wid"]].append(s)
nt=0
for k,fr,via,to in R:
    here=at_node.get(via,set()); F=[s for w in fr for s in by[w] if s["id"] in here]; T=[s for w in to for s in by[w] if s["id"] in here]
    if not F or not T: continue
    if k.startswith("no_"): ban=[s["id"] for s in T]
    elif k.startswith("only_"): ban=[i for i in here if i not in {s["id"] for s in T} and i not in {s["id"] for s in F}]
    else: continue
    for s in F: s["prohibited_transitions"]+=[dict(sequence=[dict(connector_id=f"n{via}",segment_id=b)],final_heading=None,when=None) for b in ban]; nt+=len(ban)
for s in segs: del s["wid"]; s["prohibited_transitions"]=s["prohibited_transitions"] or None
st=pa.string(); L=pa.list_; O=lambda **k:pa.struct(list(k.items())); btw=L(pa.float64())
when=O(heading=st,mode=L(st),during=st,vehicle=L(st),using=L(st),recognized=L(st))
schema=pa.schema([("id",st),("names",O(primary=st,common=pa.map_(st,st))),("class",st),("subclass",st),("connectors",L(O(connector_id=st,at=pa.float64()))),("road_flags",L(O(values=L(st),between=btw))),("access_restrictions",L(O(access_type=st,when=when,between=btw))),("speed_limits",L(O(max_speed=O(value=pa.int32(),unit=st),between=btw))),("prohibited_transitions",L(O(sequence=L(O(connector_id=st,segment_id=st)),final_heading=st,when=when))),("routes",L(O(ref=st))),("geometry",pa.binary())])
pq.write_table(pa.Table.from_pylist(segs,schema=schema),RAW+"/iq_seg.parquet",compression="zstd")
print("segments",len(segs),"turn bans",nt,"roundabout ways",sum(any("is_roundabout" in f["values"] for f in s["road_flags"] or []) for s in segs)); assert len(segs)>500_000
