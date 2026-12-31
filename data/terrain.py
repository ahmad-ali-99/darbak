"""Terrarium elevation -> compact webp PMTiles for Iraq (1 m steps, z5-9)."""
import math, io, urllib.request, numpy as np, concurrent.futures as cf
from PIL import Image
from common import OUT
from pmtiles.writer import Writer
from pmtiles.tile import zxy_to_tileid, TileType, Compression
B=(38.7,29.0,48.7,37.45); tx=lambda x,z:int((x+180)/360*2**z); ty=lambda y,z:int((1-math.asinh(math.tan(math.radians(y)))/math.pi)/2*2**z)
L=[(z,x,y) for z in range(5,10) for x in range(tx(B[0],z),tx(B[2],z)+1) for y in range(ty(B[3],z),ty(B[1],z)+1)]
def get(t):
    d=urllib.request.urlopen("https://elevation-tiles-prod.s3.amazonaws.com/terrarium/%d/%d/%d.png"%t,timeout=40).read()
    a=np.asarray(Image.open(io.BytesIO(d)).convert("RGB")).astype(np.int32); h=np.round(a[...,0]*256+a[...,1]+a[...,2]/256-32768).clip(-5,4000).astype(np.int32)+32768
    o=io.BytesIO(); Image.fromarray(np.stack([h>>8,h&255,h*0],-1).astype(np.uint8)).save(o,"WEBP",lossless=True,quality=60,method=3); return t,o.getvalue()
with cf.ThreadPoolExecutor(12) as ex: R=dict(ex.map(get,L))
with open(OUT+"/terrain.pmtiles","wb") as f:
    w=Writer(f)
    for t in sorted(L,key=lambda t:zxy_to_tileid(*t)): w.write_tile(zxy_to_tileid(*t),R[t])
    e=lambda v:int(v*1e7)
    w.finalize(dict(tile_type=TileType.WEBP,tile_compression=Compression.NONE,min_zoom=5,max_zoom=9,min_lon_e7=e(B[0]),min_lat_e7=e(B[1]),max_lon_e7=e(B[2]),max_lat_e7=e(B[3]),center_zoom=6,center_lon_e7=e(44.4),center_lat_e7=e(33.3)),{})
print(len(L),"tiles",sum(map(len,R.values()))/1e6,"MB")
