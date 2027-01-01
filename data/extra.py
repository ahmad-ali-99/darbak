"""More open place names for Iraq, beside Overture and OpenStreetMap. Made once and kept with the release (they rarely change).
- Foursquare Open Source Places 2025-02-06 (Apache 2.0, (c) 2025 Foursquare Labs, Inc.), from the slim public copy by Contrail Labs
- GeoNames (CC BY 4.0)
- Iraq populated places 2021, UN OCHA via HDX (CC BY-IGO)"""
import io, json, re, time, requests, zipfile, urllib.request, collections, pyarrow as pa, pyarrow.parquet as pq, pyarrow.compute as pc, fsspec
from concurrent.futures import ThreadPoolExecutor
import os
RAW=os.environ.get("DARBAK_RAW","/home/user/raw") # runs before the country outline exists
X0,X1,Y0,Y1=38.7,48.8,29.0,37.5; HF="https://huggingface.co/datasets/"
def part(i):
    u=HF+"contrail-labs/os-places-slim/resolve/main/2025-02-06/places/part-%03d.parquet"%i
    for k in range(6): # ask for the file's address once, and wait when told to
        h=requests.head(u,allow_redirects=False,timeout=60)
        if h.status_code!=429: break
        time.sleep(min(300,int(h.headers.get("retry-after",0)) or 30*(k+1)))
    f=fsspec.filesystem("http",client_kwargs=dict(trust_env=True)).open(h.headers["location"],size=int(h.headers["x-linked-size"]),block_size=4<<20); p=pq.ParquetFile(f); m=p.metadata; n=[m.schema.column(k).name for k in range(m.num_columns)]; lo,la=n.index("longitude"),n.index("latitude"); o=[]
    for g in range(m.num_row_groups):
        a,b=m.row_group(g).column(lo).statistics,m.row_group(g).column(la).statistics
        if a and b and (a.max<X0 or a.min>X1 or b.max<Y0 or b.min>Y1): continue
        t=p.read_row_group(g,columns=["name","latitude","longitude","country","date_refreshed","date_closed","fsq_category_labels"]); o.append(t.filter(pc.equal(t["country"],"IQ")))
    return o
with ThreadPoolExecutor(2) as e: F=pa.concat_tables([q for l in e.map(part,range(8)) for q in l if len(q)],promote_options="permissive").to_pylist()
print("foursquare Iraq",len(F)); assert len(F)>10000
at=collections.Counter((round(r["latitude"],5),round(r["longitude"],5)) for r in F if r["latitude"]); SKIP=re.compile(r"Military|Home \(private\)|Apartment or Condo|Assisted Living|Campaign|Event|Residential Building|Checkpoint|Border|States and Municip|Police|> Road|Airport (Gate|Lounge|Terminal)|Platform|Structure$",re.I)
P=[]; N=[]; TOWN={"Neighborhood":"microhood","Village":"locality","Town":"locality","City":"locality","Housing Development":"microhood"}
for r in F:
    nm=re.sub(r"\s+"," ",r["name"] or "").strip(); c=(r["fsq_category_labels"] or [""])[0]
    if r["date_closed"] or len(nm)<2 or not r["latitude"] or at[round(r["latitude"],5),round(r["longitude"],5)]>6: continue # many on one spot: a city centre, not the place
    leaf=c.split(" > ")[-1]
    if leaf in TOWN: N.append([nm,"",TOWN[leaf],round(r["longitude"],6),round(r["latitude"],6)]); continue
    if SKIP.search(c): continue
    P.append([nm,c,round(r["longitude"],6),round(r["latitude"],6),int((r["date_refreshed"] or "0")[:4])])
print("kept",len(P),"areas",len(N))
z=zipfile.ZipFile(io.BytesIO(urllib.request.urlopen("https://download.geonames.org/export/dump/IQ.zip",timeout=120).read())); AR=re.compile("[؀-ۿ]")
KIND={"PPLX":"microhood","PPLQ":"","PPLW":"","PPLH":""}; GC=dict(SCH="school",SCHT="school",SCHC="university",UNIV="university",MSQE="mosque",SHRN="mosque",CH="church",MSTY="church",HSP="hospital",HSPC="clinic",CLG="university",PRK="park",ZOO="park",STDM="sport",RSTN="transport",RSTP="transport",BUSTN="transport",MKT="market",HTL="hotel",MUS="tourism",RUIN="tourism",ANS="tourism",CSTL="tourism",TMB="tourism",CMTY="tourism",BDG="nature",DAM="nature",HLL="nature",HLLS="nature",MT="nature",MTS="nature",PK="nature",LK="nature",MRSH="nature",ISL="nature",SPNG="nature",VAL="nature",STM="nature",CNL="nature",RD="",GDN="park",BLDG="",MALL="mall",AIRP="airport",PO="gov",GOVL="gov",CTHSE="gov",FY="nature",OILF="",PS="")
for l in z.read("IQ.txt").decode().split("\n"):
    a=l.split("\t")
    if len(a)<15: continue
    alts=[v for v in a[3].split(",") if v]; ar=next((v for v in alts if AR.search(v)),None); nm=ar or a[1]; alt="; ".join(dict.fromkeys(v for v in [a[1],*alts] if v!=nm))[:160]; x,y,k=round(float(a[5]),6),round(float(a[4]),6),a[7]
    if k.startswith("PPL"):
        s=KIND.get(k,"locality")
        if s: N.append([nm,alt,s,x,y])
    elif k in("LCTY","AREA","FRM","FRMT","EST","GROVE","RGN"): N.append([nm,alt,"microhood",x,y])
    elif GC.get(k): P.append([nm,"="+GC[k],x,y,2020,alt])
for s in("train","test"):
    t=pq.read_table(io.BytesIO(urllib.request.urlopen(HF+f"electricsheepasia/asia-settlements-iraq-populated-places-2021/resolve/main/data/{s}-00000-of-00001.parquet",timeout=120).read())).to_pylist()
    for r in t:
        nm=r["place_ar"] or r["place_en"]
        try: x,y=float(r["longitude"]),float(r["latituate"])
        except (TypeError,ValueError): continue
        if nm and str(nm)[0]!="#": N.append([nm.strip(),(r["place_en"] or "") if r["place_ar"] else "","locality",round(x,6),round(y,6)])
print("places",len(P),"names",len(N)); json.dump(dict(p=P,n=N),open(f"{RAW}/extra.json","w"),ensure_ascii=False)
