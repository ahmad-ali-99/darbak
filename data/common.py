import os, numpy as np, shapely
RAW=os.environ.get("DARBAK_RAW","/home/user/raw"); OUT=os.environ.get("DARBAK_OUT","/home/user/out")
# region index is stable: it is part of every road id. 0 = national main roads.
HAZARDS=["camera","bump","signal","cctv"]
REGIONS=["base","IQ-BG","IQ-BA","IQ-NI","IQ-AR","IQ-SU","IQ-DA","IQ-KI","IQ-AN","IQ-SD","IQ-DI","IQ-BB","IQ-KA","IQ-NA","IQ-QA","IQ-WA","IQ-DQ","IQ-MA","IQ-MU","IQ-HA"]
AR={"IQ-BG":"بغداد","IQ-BA":"البصرة","IQ-NI":"نينوى","IQ-AR":"أربيل","IQ-SU":"السليمانية","IQ-DA":"دهوك","IQ-KI":"كركوك","IQ-AN":"الأنبار","IQ-SD":"صلاح الدين","IQ-DI":"ديالى","IQ-BB":"بابل","IQ-KA":"كربلاء","IQ-NA":"النجف","IQ-QA":"القادسية","IQ-WA":"واسط","IQ-DQ":"ذي قار","IQ-MA":"ميسان","IQ-MU":"المثنى","IQ-HA":"حلبجة"}
import json as _json 
_R=_json.load(open(RAW+"/iq.json")); IRAQ=shapely.from_wkt(_R["IQ"]); POLY={k:shapely.from_wkt(v) for k,v in _R.items() if k!="IQ"}
import re as _re
def pretty(n):
    """Baghdad-style codes: 609 -> محلة 609, 609-18 -> زقاق 18 (with its mahalla when full)"""
    n=(n or "").strip()
    if _re.fullmatch(r"\d{3}",n): return "محلة "+n
    m=_re.fullmatch(r"(\d{3})\s*[-/]\s*(\d{1,3})",n); return f"زقاق {m[2]} محلة {m[1]}" if m else n
_order=["IQ-HA"]+[r for r in REGIONS[1:] if r!="IQ-HA"]
def region_of(x,y):
    """governorate index for each point; border slivers go to the nearest one"""
    p=shapely.points(x,y); r=np.zeros(len(p),np.uint8)
    for c in _order:
        g=POLY[c]; shapely.prepare(g); m=(r==0); m[m]=shapely.intersects(g,p[m]); r[m]=REGIONS.index(c)
    m=np.flatnonzero(r==0)
    if len(m):
        d=np.stack([shapely.distance(POLY[c].simplify(.002),p[m]) for c in REGIONS[1:]]); r[m]=d.argmin(0)+1
    return r
