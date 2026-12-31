"""usage: tiles_in.py roads|water|land|buildings PART NPARTS -> newline GeoJSON"""
import sys, json, pyarrow.parquet as pq, pyarrow.compute as pc, numpy as np, shapely
from common import *
w,part,np_=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); shapely.prepare(IRAQ)
f=open(f"{OUT}/gj/{w}.{part}.json","w",buffering=1<<22)
def put(g,props,mz=None):
    js=shapely.to_geojson(g)
    for j,p,z in zip(js,props,mz if mz is not None else [None]*len(js)):
        t=f'"tippecanoe":{{"minzoom":{z}}},' if z is not None else ""
        f.write(f'{{"type":"Feature",{t}"properties":{p},"geometry":{j}}}\n')
rd=lambda g:shapely.set_precision(g,1e-6,mode="pointwise")
J=lambda d:json.dumps(d,ensure_ascii=False)
if w=="buildings":
    pf=pq.ParquetFile(RAW+"/building.parquet"); n=0; mosque={"mosque","religious"}
    for k in range(pf.num_row_groups):
        if k%np_!=part: continue
        t=pf.read_row_group(k,columns=["geometry","height","num_floors","class","is_underground"])
        g=shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False)); m=shapely.intersects(IRAQ,g); a=shapely.area(g)*1.05e10; m&=a>18
        if not m.any(): continue
        ix=np.flatnonzero(m); h=t["height"].to_pylist(); fl=t["num_floors"].to_pylist(); c=t["class"].to_pylist(); P=[]
        for i in ix:
            # real height when mapped; otherwise only a size-based guess, flagged e=1
            if h[i]: P.append(f'{{"h":{min(round(h[i]),400)}}}')
            elif fl[i]: P.append(f'{{"h":{min(round(fl[i]*3.3),400)}}}')
            else: P.append(f'{{"h":{4 if a[i]<60 else 7 if a[i]<900 else 9},"e":1}}')
        put(rd(g[ix]),P); n+=len(ix)
    print("buildings",part,n)
elif w=="roads":
    t=pq.read_table(RAW+"/iq_seg.parquet",columns=["geometry","names","class","subclass","road_flags","routes","access_restrictions"]); g=shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False)); P=[];Z=[];K=[]
    mz=dict(motorway=5,trunk=6,primary=7,secondary=9,tertiary=10,unclassified=11,residential=12,living_street=12,service=13,track=13,pedestrian=13,footway=14,path=14,steps=14)
    ab=dict(motorway="mw",trunk="tr",primary="pr",secondary="se",tertiary="te",unclassified="un",residential="re",living_street="re",service="sv",track="tk",unknown="sv",footway="ft",path="ft",steps="ft",pedestrian="ft",cycleway="ft",bridleway="ft")
    for i,(n,c,s,fl,rt,ar) in enumerate(zip(*[t[x].to_pylist() for x in t.column_names[1:]])):
        v={x for q in fl or [] for x in q["values"]}
        if "is_abandoned" in v: continue
        d={"c":ab[c]}
        if n: d["n"]=pretty(dict(n["common"] or []).get("ar") or n["primary"]).split(" محلة")[0]
        if "is_under_construction" in v: d["x"]=1
        if "is_bridge" in v: d["b"]=1
        if "is_tunnel" in v: d["t"]=1
        if "is_link" in v or s=="link": d["l"]=1
        if any(a["access_type"]=="denied" and (a["when"] or {}).get("heading")=="backward" for a in ar or []): d["o"]=1
        r=[q["ref"] for q in rt or [] if q["ref"]]
        if r: d["r"]=r[0]
        z=mz.get(c,13); K.append(i);P.append(J(d));Z.append(max(z,10) if d.get("l") else z)
    put(rd(g[K]),P,Z)
else:
    t=pq.read_table(f"{RAW}/{'water' if w=='water' else 'land_use'}.parquet",columns=["geometry","subtype","class","names"]); g=shapely.make_valid(shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False))); m=shapely.intersects(IRAQ.buffer(.4) if w=="water" else IRAQ,g); P=[];Z=[];K=[]; a=shapely.area(g)*1.05e10; ty=shapely.get_type_id(g)
    LU=dict(farmland="farm",orchard="green",garden="green",grass="green",meadow="green",park="park",cemetery="cem",grave_yard="cem",residential="res",industrial="ind",commercial="com",retail="com",school="edu",university="edu",college="edu",hospital="med",military="mil",pitch="pitch",stadium="pitch",forest="green")
    for i,(s,c,n) in enumerate(zip(*[t[x].to_pylist() for x in ("subtype","class","names")])):
        if not m[i] or ty[i] in(0,4): continue
        nm=(dict(n["common"] or []).get("ar") or n["primary"]) if n else None
        if w=="water":
            line=ty[i] in(1,5)
            if s=="physical" or c in("wastewater","sewage"): continue
            d={"k":c if line else "poly"}; z=(6 if c=="river" else 10 if c=="canal" else 13) if line else (4 if a[i]>2e7 else 7 if a[i]>2e6 else 10 if a[i]>1e5 else 12)
        else:
            if c not in LU or ty[i] in(1,5): continue
            d={"k":LU[c]}; z=8 if a[i]>5e6 else 10 if a[i]>5e5 else 12 if a[i]>3e4 else 13
        if nm: d["n"]=nm
        K.append(i);P.append(J(d));Z.append(z)
    put(rd(g[K]),P,Z)
    if w=="land":
        b=open(OUT+"/gj/border.json","w")
        for c,q in POLY.items(): b.write(J({"type":"Feature","tippecanoe":{"minzoom":4},"properties":{"k":"region"},"geometry":json.loads(shapely.to_geojson(q.boundary))})+"\n")
        b.write(J({"type":"Feature","properties":{"k":"country"},"geometry":json.loads(shapely.to_geojson(IRAQ.boundary))})+"\n")
        o=shapely.box(34,25,53.5,41.5).difference(IRAQ); open(OUT+"/gj/outside.json","w").write(J({"type":"Feature","tippecanoe":{"maxzoom":11},"properties":{},"geometry":json.loads(shapely.to_geojson(o))})+"\n")
