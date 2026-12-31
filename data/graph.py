"""Road network for the on-phone routing engine: one national file (main roads) + one per governorate."""
import pyarrow.parquet as pq, numpy as np, shapely, gzip, struct, os, time, json, collections
from common import *
import sys; VER=int(sys.argv[1]) if len(sys.argv)>1 else 1 # all files of one release must match
T=time.time(); log=lambda *a: print(f"[{time.time()-T:.0f}s]",*a,flush=True)
CLS=["motorway","trunk","primary","secondary","tertiary","unclassified","residential","living_street","service","track","unknown"]
SPD=dict(motorway=100,trunk=80,primary=60,secondary=50,tertiary=40,unclassified=35,residential=25,living_street=15,service=15,track=12,unknown=20)
ONEWAY_F,ONEWAY_B,LINK,BRIDGE,TUNNEL,PRIVATE,ROUND,LIMIT=1,2,4,8,16,32,64,128  # bits 1/2 = travel allowed fwd/back
t=pq.read_table(RAW+"/iq_seg.parquet",columns=["id","names","class","subclass","connectors","road_flags","access_restrictions","speed_limits","prohibited_transitions","routes","geometry"])
geoms=shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False))
rows=t.drop(["geometry"]).to_pylist(); log("loaded",len(rows))
def name_of(r):
    n=r["names"]
    if not n: return ""
    return pretty(dict(n["common"] or []).get("ar") or n["primary"])
def ref_of(r):
    for x in r["routes"] or []:
        if x["ref"]: return x["ref"]
    return ""
nid={}; nx=[]; ny=[]
def node(cid,x,y):
    i=nid.get(cid)
    if i is None: i=nid[cid]=len(nx); nx.append(x); ny.append(y)
    return i
E=[]; G=[]; names={"":0}; segedges={}; turns=[]
drop=collections.Counter()
K=np.pi/180*6371008.8
for r,g in zip(rows,geoms):
    c=r["class"]
    if c not in SPD: drop[c]+=1; continue
    fl=[(v,f["between"]) for f in r["road_flags"] or [] for v in f["values"]]
    fs={v for v,b in fl}
    if "is_under_construction" in fs or "is_abandoned" in fs: drop["construction"]+=1; continue
    fwd=back=True; priv=False; carden=False
    for a in r["access_restrictions"] or []:
        w=a["when"] or {}; mode=w.get("mode"); veh=not mode or "motor_vehicle" in mode or "car" in mode
        cond=w.get("during") or w.get("vehicle") or w.get("using") 
        if a["access_type"]=="denied" and veh and not cond:
            h=w.get("heading")
            if h=="backward": back=False
            elif h=="forward": fwd=False
            elif a["between"] is None: carden=True
        elif a["access_type"]=="allowed" and (w.get("recognized") or w.get("using")): priv=True
        elif a["access_type"]=="allowed" and mode and veh: carden=False
    if carden or not(fwd or back): drop["no-cars"]+=1; continue
    xy=shapely.get_coordinates(g); 
    dx=np.diff(xy[:,0])*np.cos(np.radians(xy[:-1,1])); d=np.hypot(dx,np.diff(xy[:,1]))*K
    cum=np.concatenate([[0],np.cumsum(d)]); L=cum[-1]
    if L<=0: continue
    flags=(ONEWAY_F if fwd else 0)|(ONEWAY_B if back else 0)|(PRIVATE if priv else 0)
    if "is_link" in fs or r["subclass"]=="link": flags|=LINK
    if (xy[0]==xy[-1]).all() and fwd!=back and L<900: flags|=ROUND
    if "is_roundabout" in fs and fwd!=back: flags|=ROUND
    sp=[(s["max_speed"]["value"]*(1.609 if s["max_speed"]["unit"]=="mph" else 1),s["between"]) for s in r["speed_limits"] or [] if s["max_speed"]]
    nm=name_of(r); rf=ref_of(r); key=nm+("\t"+rf if rf else ""); ni=names.setdefault(key,len(names))
    cs=sorted(r["connectors"],key=lambda c:c["at"]); prev=None; lst=[]
    for k in cs:
        dist=k["at"]*L; j=int(np.searchsorted(cum,dist)); 
        if j>=len(cum): j=len(cum)-1
        if j>0 and abs(cum[j-1]-dist)<abs(cum[j]-dist): j-=1
        if abs(cum[j]-dist)<1: p=xy[j]; lo=hi=j
        else:
            j=int(np.searchsorted(cum,dist)); f=(dist-cum[j-1])/(cum[j]-cum[j-1]); p=xy[j-1]+f*(xy[j]-xy[j-1]); lo=j-1; hi=j
        n=node(k["connector_id"],p[0],p[1]); cur=(n,lo,hi,dist)
        if prev and cur[3]>prev[3]:
            mid=xy[prev[1]+1:cur[2]]; a0,b0=prev[3]/L,cur[3]/L; m=(a0+b0)/2
            f2=flags
            for v,b in fl:
                if v in("is_bridge","is_tunnel") and (b is None or b[0]<=m<=b[1]): f2|=BRIDGE if v=="is_bridge" else TUNNEL
            s=0
            for v,b in sp:
                if b is None or b[0]<=m<=b[1]: s=v
            if s and 10<=s<=140: f2|=LIMIT
            else: s=SPD[c]*(.6 if flags&LINK else 1)
            lst.append(len(E)); E.append((prev[0],n,cur[3]-prev[3],ni,CLS.index(c),int(round(s)),f2)); G.append(mid)
        if not prev or cur[3]>=prev[3]: prev=cur
    segedges[r["id"]]=lst
    for p in r["prohibited_transitions"] or []:
        w=p["when"] or {}
        if len(p["sequence"])==1 and not w.get("during") and (not w.get("mode") or "motor_vehicle" in w["mode"] or "car" in w["mode"]):
            turns.append((r["id"],w.get("heading"),p["sequence"][0]["connector_id"],p["sequence"][0]["segment_id"],p["final_heading"]))
log("edges",len(E),"nodes",len(nx),dict(drop)); del rows
nx=np.array(nx); ny=np.array(ny); e=np.array([x[:2]+x[3:] for x in E],np.int64); ln=np.array([x[2] for x in E])
# spatial (Morton) order so deltas are tiny
def morton(x,y):
    a=((x-38)/11*65535).astype(np.uint64); b=((y-29)/9*65535).astype(np.uint64); r=np.zeros(len(x),np.uint64)
    for i in range(16): r|=((a>>np.uint64(i))&np.uint64(1))<<np.uint64(2*i); r|=((b>>np.uint64(i))&np.uint64(1))<<np.uint64(2*i+1)
    return r
o=np.argsort(morton(nx,ny),kind="stable"); rank=np.empty(len(o),np.int64); rank[o]=np.arange(len(o)); nx=nx[o]; ny=ny[o]; e[:,0]=rank[e[:,0]]; e[:,1]=rank[e[:,1]]
X=np.round(nx*1e6).astype(np.int64); Y=np.round(ny*1e6).astype(np.int64)
# keep only roads you can both reach and leave: a pin on an isolated road should snap to one that connects
from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
from collections import defaultdict
f=(e[:,5]&ONEWAY_F)>0; k=(e[:,5]&ONEWAY_B)>0; A=np.concatenate([e[f,0],e[k,1]]); B=np.concatenate([e[f,1],e[k,0]])
n,lab=connected_components(coo_matrix((np.ones(len(A),np.int8),(A,B)),shape=(len(nx),)*2),directed=True,connection="strong"); big=np.bincount(lab).argmax()
keep=(lab[e[:,0]]==big)&(lab[e[:,1]]==big); log("strong components",n,"edges dropped",int((~keep).sum()),"km",int(ln[~keep].sum()/1000),"by class",dict(collections.Counter(CLS[c] for c in e[~keep,3])))
mx=(nx[e[:,0]]+nx[e[:,1]])/2; my=(ny[e[:,0]]+ny[e[:,1]])/2
reg=region_of(mx,my); reg[e[:,3]<=4]=0; log("regions")
# roundabouts: the source has no flag, so find small counter-clockwise one-way rings that are really round
def pts(i,rev=False):
    a,b=e[i,0],e[i,1]; q=np.vstack([[nx[a],ny[a]],G[i].reshape(-1,2),[nx[b],ny[b]]]); return q[::-1] if rev else q
cosl=np.cos(np.radians(33.3)); brg=lambda p,q:np.degrees(np.arctan2((q[0]-p[0])*cosl,q[1]-p[1]))
ow={}; out=defaultdict(list)
for i in np.flatnonzero(((e[:,5]&3)!=3)&((e[:,5]&LINK)==0)&(ln<260)):
    rev=(e[i,5]&3)==2; q=pts(i,rev); a,b=(e[i,1],e[i,0]) if rev else (e[i,0],e[i,1]); ow[int(i)]=(a,b,brg(q[0],q[1]),brg(q[-2],q[-1]),rev); out[a].append(int(i))
rnd=0
for i0,(a0,b,_,ib,_r) in ow.items():
    if e[i0,5]&ROUND: continue
    ring=[i0]; L=ln[i0]; cur=b
    while cur!=a0 and len(ring)<24 and L<500:
        c=[(((ow[j][2]-ib+540)%360)-180,j) for j in out[cur] if j not in ring]; c=[q for q in c if abs(q[0])<100]
        if not c: break
        j=min(c)[1]; ring.append(j); L+=ln[j]; ib=ow[j][3]; cur=ow[j][1]
    if cur!=a0 or not 25<L<500: continue
    q=np.vstack([pts(j,ow[j][4])[:-1] for j in ring]); x,y=q[:,0]*cosl*111195,q[:,1]*111195; A=(np.dot(x-x[0],np.roll(y-y[0],-1))-np.dot(y-y[0],np.roll(x-x[0],-1)))/2
    if A>0 and len(q)>=6 and 4*np.pi*A/L**2>.86:
        rnd+=1
        for j in ring: e[j,5]|=ROUND
log("roundabouts",rnd)
def varint(a):
    a=np.asarray(a,np.int64); z=((a<<1)^(a>>63)).astype(np.uint64); out=np.zeros((len(z),6),np.uint8); n=np.ones(len(z),np.int64)
    for i in range(6):
        out[:,i]=(z&np.uint64(127)).astype(np.uint8); z=z>>np.uint64(7); more=z>0; out[more,i]|=128; n+=more
        if not more.any(): break
    m=np.arange(6)[None]<n[:,None]; return out[m].tobytes()
delta=lambda a:varint(np.diff(np.asarray(a,np.int64),prepend=0))
nl=list(names); os.makedirs(OUT+"/graph",exist_ok=True); gid={}; info={}
geo=shapely.linestrings
for ri,rc in enumerate(REGIONS):
    ix=np.flatnonzero((reg==ri)&keep); ix=ix[np.lexsort((e[ix,1],e[ix,0]))]
    for k,i in enumerate(ix): gid[int(i)]=(ri<<20)|k
    ns=np.unique(e[ix,:2]); la=np.searchsorted(ns,e[ix,0]); lb=np.searchsorted(ns,e[ix,1])
    un,nm=np.unique(e[ix,2],return_inverse=True)
    if un[0]!=0: un=np.concatenate([[0],un]); nm=nm+1
    nb="\n".join(nl[k].replace("\n"," ") for k in un).encode()
    gc=[]; gv=[]
    for i in ix:
        a=e[i,0]; m=G[i]
        if len(m):
            pts=np.vstack([[nx[a],ny[a]],m,[nx[e[i,1]],ny[e[i,1]]]]); q=shapely.get_coordinates(shapely.simplify(shapely.linestrings(pts),1.5e-5)); q=np.round(q[1:-1]*1e6).astype(np.int64)
        else: q=np.zeros((0,2),np.int64)
        gc.append(len(q))
        if len(q): gv.append(np.diff(q,axis=0,prepend=[[X[a],Y[a]]]).ravel())
    gv=np.concatenate(gv) if gv else np.zeros(0,np.int64)
    cols=[delta(ns),delta(X[ns]),delta(Y[ns]),delta(la),varint(lb-la),varint(np.round(ln[ix]*10)),varint(nm),(e[ix,3]).astype(np.uint8).tobytes(),e[ix,4].astype(np.uint8).tobytes(),e[ix,5].astype(np.uint8).tobytes(),varint(gc),varint(gv),nb]
    extra=b""
    if ri==0: base=(ix,cols,ns); info[rc]=None; continue
    blob=b"DGR1"+struct.pack("<IIII",len(ns),len(ix),len(gv)//2,VER)+b"".join(struct.pack("<I",len(c))+c for c in cols+[extra])
    z=gzip.compress(blob,9); open(f"{OUT}/graph/{rc}.bin","wb").write(z); info[rc]=dict(edges=len(ix),bytes=len(z)); 
# turn restrictions reference edges in any file -> national file
tl=[]
for s,h,cn,s2,fh in turns:
    n=nid.get(cn); 
    if n is None: continue
    n=rank[n]
    for i in segedges.get(s,[]):
        if not((h!="backward" and e[i,1]==n) or (h!="forward" and e[i,0]==n)) or i not in gid: continue
        for j in segedges.get(s2,[]):
            if j in gid and ((fh!="backward" and e[j,0]==n) or (fh!="forward" and e[j,1]==n)): tl+= [gid[i],gid[j],int(n)]
ix,cols,ns=base; blob=b"DGR1"+struct.pack("<IIII",len(ns),len(ix),0,VER)+b"".join(struct.pack("<I",len(c))+c for c in cols+[varint(tl)])
z=gzip.compress(blob,9); open(f"{OUT}/graph/base.bin","wb").write(z); info["base"]=dict(edges=len(ix),bytes=len(z)); log("turns",len(tl)//3)
json.dump(info,open(OUT+"/graph/info.json","w")); [print(k,v) for k,v in info.items()]
