"""Split national tilesets into: national overview (z<=11) + one file per governorate (z12-14).
Every z12 tile belongs to exactly one governorate, so the pieces join seamlessly."""
import sqlite3, json, os, sys, numpy as np, math
from pmtiles.writer import Writer
from pmtiles.tile import zxy_to_tileid, TileType, Compression
from common import *
D=OUT+"/tiles"; os.makedirs(D,exist_ok=True)
lon=lambda x,z:x/2**z*360-180; lat=lambda y,z:np.degrees(np.arctan(np.sinh(np.pi*(1-2*y/2**z))))
def rows(db):
    c=sqlite3.connect(db)
    for z,x,y,d in c.execute("select zoom_level,tile_column,tile_row,tile_data from tiles"): yield z,x,2**z-1-y,d
def meta(db): return dict(sqlite3.connect(db).execute("select name,value from metadata"))
own={}; _t={}; shapely.prepare(IRAQ)
def touches(x,y):
    v=_t.get((x,y))
    if v is None: v=_t[x,y]=bool(shapely.intersects(IRAQ,shapely.box(lon(x,12),lat(y+1,12),lon(x+1,12),lat(y,12))))
    return v
def owners(keys):
    k=[q for q in keys if q not in own]
    if k:
        a=np.array(k,float); r=region_of(lon(a[:,0]+.5,12),lat(a[:,1]+.5,12)); own.update({q:int(v) for q,v in zip(k,r)})
info={}
for db,suffix in [q for q in (("map",""),("bld","-b")) if q[0] in (sys.argv[1:] or ["map","bld"])]:
    p=f"{OUT}/{db}.mbtiles"; idx={}
    for z,x,y in sqlite3.connect(p).execute("select zoom_level,tile_column,tile_row from tiles"): 
        y=2**z-1-y
        if z<12:
            k=2**z  # keep what the app's map bounds can show
            if lon(x+1,z)<36 or lon(x,z)>51.5 or lat(y+1,z)>39.6 or lat(y,z)<27: continue
        elif not touches(x>>(z-12),y>>(z-12)): continue
        idx.setdefault("base" if z<12 else (x>>(z-12),y>>(z-12)),[]).append((z,x,y))
    owners([k for k in idx if k!="base"]); per={}
    for k,v in idx.items(): per.setdefault("base" if k=="base" else REGIONS[own[k]],[]).extend(v)
    c=sqlite3.connect(p); js=json.loads(meta(p).get("json","{}"))
    for r,t in per.items():
        fn=f"{D}/{r}{suffix}.pmtiles"
        with open(fn,"wb") as f:
            w=Writer(f); t.sort(key=lambda q:zxy_to_tileid(*q))
            for z,x,y in t: w.write_tile(zxy_to_tileid(z,x,y),c.execute("select tile_data from tiles where zoom_level=? and tile_column=? and tile_row=?",(z,x,2**z-1-y)).fetchone()[0])
            zs=[q[0] for q in t]; e=lambda v:int(v*1e7); b=IRAQ.bounds if r=="base" else POLY[r].bounds
            w.finalize(dict(tile_type=TileType.MVT,tile_compression=Compression.GZIP,min_zoom=min(zs),max_zoom=max(zs),min_lon_e7=e(b[0]),min_lat_e7=e(b[1]),max_lon_e7=e(b[2]),max_lat_e7=e(b[3]),center_zoom=min(zs),center_lon_e7=e((b[0]+b[2])/2),center_lat_e7=e((b[1]+b[3])/2)),js)
        info[r+suffix]=os.path.getsize(fn); print(r+suffix,len(t),round(info[r+suffix]/1e6,1),"MB",flush=True)
# z12 ownership table: "x,y" -> region, run-length packed per row
rowsd={}
for (x,y),r in own.items(): rowsd.setdefault(y,{})[x]=r
json.dump({str(y):[[x,r] for x,r in sorted(v.items())] for y,v in sorted(rowsd.items())},open(D+"/own.json","w"),separators=(",",":"))
old=json.load(open(D+"/info.json")) if os.path.exists(D+"/info.json") else {}; json.dump({**old,**info},open(D+"/info.json","w")); print("total",sum({**old,**info}.values())/1e6,"MB")
