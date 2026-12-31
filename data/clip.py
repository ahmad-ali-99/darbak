"""Iraq + governorate outlines, then keep only roads and places inside the country"""
import os, sys, json, pyarrow.parquet as pq, pyarrow.compute as pc, shapely
RAW=os.environ.get("DARBAK_RAW","/home/user/raw"); os.chdir(RAW); R={}
for r in pq.read_table("division_area.parquet",filters=[("country","=","IQ")]).select(["subtype","class","region","geometry"]).to_pylist():
    if r["subtype"] in("region","country") and r["class"]=="land": R["IQ" if r["subtype"]=="country" else r["region"] or "IQ-HA"]=shapely.from_wkb(r["geometry"])
assert len(R)==20, sorted(R)
json.dump({k:shapely.to_wkt(g,rounding_precision=7) for k,g in R.items()},open("iq.json","w")); iq=R["IQ"]; shapely.prepare(iq)
if sys.argv[1:]==["outline"]: sys.exit()
def inside(f):
    t=pq.read_table(f); return t.filter(shapely.intersects(iq,shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False))))
if os.path.exists("osm_date.txt"): s=pq.read_table("iq_seg.parquet",columns=["id"]) # fresher roads already made by roads.py
else: s=inside("segment.parquet"); s=s.filter(pc.equal(s["subtype"],"road")); pq.write_table(s,"iq_seg.parquet",compression="zstd")
p=inside("place.parquet"); pq.write_table(p,"iq_place.parquet",compression="zstd"); print("roads",len(s),"places",len(p))
assert len(s)>500_000 and len(p)>40_000, "source looks incomplete"
