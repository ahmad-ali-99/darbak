"""Houses seen from higher up. At zoom 13 single houses are smaller than a dot, so rows of them become blocks; tall buildings stay themselves.
Reads the finished zoom 14 tiles of bld.mbtiles and adds the zoom 13 ones. far.py [test x y]"""
import sqlite3, gzip, sys, os, numpy as np, shapely
from multiprocessing import Pool
from common import OUT
DB=f"{OUT}/bld.mbtiles"
def varint(b,p):
    v=s=0
    while True:
        c=b[p]; p+=1; v|=(c&127)<<s; s+=7
        if c<128: return v,p
def read(d):
    """polygons (outer ring only) and heights of one tile"""
    if d[:2]==b"\x1f\x8b": d=gzip.decompress(d)
    R=[]; H=[]; p=0
    while p<len(d):
        t,p=varint(d,p); n,p=varint(d,p)
        if t>>3!=3: p+=n; continue
        e=p+n; keys=[]; vals=[]; feats=[]; ext=4096
        while p<e:
            t,p=varint(d,p); f=t>>3
            if t&7==0: v,p=varint(d,p); ext=v if f==5 else ext; continue
            n,p=varint(d,p)
            if f==3: keys.append(d[p:p+n])
            elif f==2: feats.append((p,p+n))
            elif f==4: q,_=varint(d,p); v,_=varint(d,p+1); vals.append(v//2 if q>>3==6 else v)
            p+=n
        k=4096/ext; kh=keys.index(b"h")
        for a,b in feats:
            h=4; g=None
            while a<b:
                t,a=varint(d,a); f=t>>3
                if t&7==0: _,a=varint(d,a); continue
                n,a=varint(d,a); z=a+n
                if f==2:
                    while a<z:
                        i,a=varint(d,a); v,a=varint(d,a)
                        if i==kh: h=vals[v]
                elif f==4: g=(a,z)
                a=z
            a,z=g; x=y=0; ring=[]
            while a<z:
                c,a=varint(d,a)
                if c&7==7: break
                for _ in range(c>>3):
                    u,a=varint(d,a); w,a=varint(d,a); x+=(u>>1)^-(u&1); y+=(w>>1)^-(w&1); ring.append((x*k,y*k))
            if len(ring)>2: R.append(np.array(ring)); H.append(h)
    return R,H
def pack(v,o):
    while v>127: o.append(v&127|128); v>>=7
    o.append(v)
def field(n,b): o=bytearray(); pack(n<<3|2,o); pack(len(b),o); return bytes(o)+bytes(b)
def write(items):
    hs=sorted({h for _,h in items}); at={h:i for i,h in enumerate(hs)}; out=bytearray(field(1,b"b")); zz=lambda v:v<<1 if v>=0 else -v*2-1
    for g,h in items:
        o=bytearray(); x=y=0
        for r in [g.exterior,*g.interiors]:
            c=np.rint(np.array(r.coords)[:-1]).astype(int); c=c[np.r_[True,np.any(np.diff(c,axis=0)!=0,axis=1)]]
            if len(c)<3: continue
            pack(9,o); pack(zz(int(c[0,0])-x),o); pack(zz(int(c[0,1])-y),o); pack((len(c)-1)<<3|2,o); x,y=map(int,c[0])
            for a,b in c[1:].tolist(): pack(zz(a-x),o); pack(zz(b-y),o); x,y=a,b
            pack(15,o)
        if not o: continue
        t=bytearray(); pack(0,t); pack(at[h],t); out+=field(2,field(2,t)+b"\x18\x03"+field(4,o))
    out+=field(3,b"h")
    for h in hs: v=bytearray(b"\x28"); pack(h,v); out+=field(4,v)
    out+=b"\x28\x80\x20\x78\x02"; return gzip.compress(field(3,out),9)
def blocks(P,gap,keep,tol):
    g=shapely.union_all(shapely.buffer(P,gap,quad_segs=1,join_style="mitre",mitre_limit=2)); g=shapely.simplify(shapely.buffer(g,-gap,quad_segs=1,join_style="mitre",mitre_limit=2),tol); p=shapely.get_parts(g); p=p[shapely.get_type_id(p)==3]; return p[shapely.area(p)>=keep]
def make(k):
    X,Y=k; c=sqlite3.connect(DB); R=[]; H=[]
    for i in (0,1):
        for j in (0,1):
            x,y=X*2+i,Y*2+j; q=c.execute("select tile_data from tiles where zoom_level=14 and tile_column=? and tile_row=?",(x,16383-y)).fetchone()
            if q: r,h=read(q[0]); R+=[(v+(i*4096,j*4096))/2 for v in r]; H+=h
    if not R: return k,None,0
    L=[np.vstack([r,r[:1]]) for r in R]; P=shapely.make_valid(shapely.polygons(shapely.linearrings(np.vstack(L),indices=np.repeat(np.arange(len(L)),[len(v) for v in L])))); H=np.array(H); o=[]
    for lo,hi,h in ((0,5,4),(6,9,7)):
        m=(H>=lo)&(H<=hi)
        if m.any(): o+=[(g,h) for g in blocks(P[m],2.4,110,5.0)]
    for g,h in zip(shapely.simplify(P[H>9],.8),H[H>9]):
        for q in shapely.get_parts(g):
            if q.geom_type=="Polygon" and q.area>=60: o.append((q,int(h)))
    box=shapely.box(-24,-24,4120,4120); e=[]
    for g,h in o:
        g=g if g.is_valid else shapely.make_valid(g)
        for q in shapely.get_parts(shapely.intersection(g,box)):
            if q.geom_type=="Polygon" and q.area>=60: e.append((shapely.orient_polygons(shapely.Polygon(q.exterior,[i for i in q.interiors if shapely.Polygon(i).area>260]),exterior_cw=False),h))
    e.sort(key=lambda q:-q[0].area*(1+q[1]/8)); e=e[:3200]; return k,write(e) if e else None,len(e)
if __name__=="__main__":
    c=sqlite3.connect(DB); keys=sorted({(x>>1,(16383-y)>>1) for x,y in c.execute("select tile_column,tile_row from tiles where zoom_level=14")})
    if sys.argv[1:2]==["test"]:
        import time; t=time.time(); k,b,n=make((int(sys.argv[2]),int(sys.argv[3]))); print(k,len(b),"bytes",n,"shapes",round(time.time()-t,1),"s"); sys.exit()
    c.close(); got=[]  # every reader opens the file for itself; nobody writes while they read
    with Pool(int(os.environ.get("JOBS",os.cpu_count()))) as p:
        for k,b,m in p.imap_unordered(make,keys,chunksize=8):
            if b: got.append((k,b))
    c=sqlite3.connect(DB); c.execute("delete from map where zoom_level=13"); c.execute("delete from images where zoom_level=13")
    for (x,y),b in got: c.execute("insert into images values (13,?,?)",(b,f"f{x}-{y}")); c.execute("insert into map values (13,?,?,?)",(x,8191-y,f"f{x}-{y}"))
    c.execute("update metadata set value='13' where name='minzoom'"); c.commit(); print("zoom 13:",len(got),"tiles",round(sum(len(b) for _,b in got)/1e6,1),"MB")
