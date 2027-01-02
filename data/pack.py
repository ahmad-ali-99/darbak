"""Collect everything the app downloads into one folder and write its index.json"""
import json, os, shutil, sys
from common import *
S=sys.argv[1]; date=sys.argv[2]; T=json.load(open(OUT+"/tiles/info.json")); shutil.rmtree(S,ignore_errors=True)
for d in("tiles","graph","search","hazard"): os.makedirs(f"{S}/{d}")
ln=lambda a,b: os.link(a,b)
for r in REGIONS:
    for x in("","-b"):
        if r+x in T: ln(f"{OUT}/tiles/{r}{x}.pmtiles",f"{S}/tiles/{r}{x}.pmtiles")
    ln(f"{OUT}/graph/{r}.bin",f"{S}/graph/{r}.bin")
    if r!="base": ln(f"{OUT}/search/{r}.tsv",f"{S}/search/{r}.bin"); ln(f"{OUT}/hazard/{r}.bin",f"{S}/hazard/{r}.bin"); ln(f"{OUT}/hazard/{r}-s.bin",f"{S}/hazard/{r}-s.bin")
ln(OUT+"/terrain.pmtiles",S+"/terrain.pmtiles"); own=json.load(open(OUT+"/tiles/own.json")); R=[]
order=["IQ-BG","IQ-BA","IQ-NI","IQ-AR","IQ-NA","IQ-KA","IQ-SU","IQ-KI","IQ-BB","IQ-AN","IQ-SD","IQ-DI","IQ-WA","IQ-DQ","IQ-MA","IQ-QA","IQ-MU","IQ-DA","IQ-HA"]
for r in order:
    g=POLY[r]; c=g.representative_point(); R.append(dict(id=r,i=REGIONS.index(r),ar=AR[r],box=[round(v,3) for v in g.bounds],c=[round(c.x,3),round(c.y,3)],size=T[r],bsize=T.get(r+"-b",0)))
json.dump(dict(v=date.replace("-","")+os.environ.get("DARBAK_REV",""),date=date,base=T["base"],terrain=os.path.getsize(OUT+"/terrain.pmtiles"),regions=R,own=own),open(S+"/index.json","w"),ensure_ascii=False,separators=(",",":"))
tot=sum(os.path.getsize(os.path.join(p,f)) for p,_,l in os.walk(S) for f in l); big=max((os.path.getsize(os.path.join(p,f)),f) for p,_,l in os.walk(S) for f in l)
print("site data %.0f MB, biggest file %s %.0f MB"%(tot/1e6,big[1],big[0]/1e6)); assert big[0]<100e6 and tot<950e6
