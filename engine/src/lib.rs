//! Darbak routing engine. Runs on the phone, no network.
//! Search state is a *directed edge*, so turn costs and turn bans are exact, and
//! there is no preprocessing, so live speeds and closures apply immediately.
pub mod ffi;
use std::cmp::Ordering;
use std::collections::{BinaryHeap, HashMap, HashSet};
use std::fmt::Write;

const FWD: u16 = 1; const BWD: u16 = 2; const LINK: u16 = 4; const PRIVATE: u16 = 32; const ROUND: u16 = 64;
const NONE: u32 = u32::MAX;
const M_PER_DEG: f64 = 111_194.93;
const CELL: i32 = 5000; // micro-degrees
const VMAX: f64 = 110.0 / 3.6; const WALK: f64 = 1.3; // 4.7 km/h

#[derive(Clone, Copy)]
pub struct Edge { a: u32, b: u32, len: f32, name: u32, gi: u32, gn: u16, class: u8, kph: u8, flags: u16, gid: u32 }

#[derive(Default)]
pub struct Engine {
    node_of: HashMap<u32, u32>, pos: Vec<(i32, i32)>,
    pub edges: Vec<Edge>, geom: Vec<(i32, i32)>, names: Vec<String>,
    region: HashMap<u32, (u32, u32)>, // region -> (first edge, count)
    raw_turns: Vec<(u32, u32, u32)>, bans: HashSet<(u32, u32)>,
    adj_off: Vec<u32>, adj: Vec<u32>, grid: Vec<(u64, u32)>, dirty: bool,
    // what the outside world says, by permanent road id; and the same resolved to the roads now in memory
    said_live: HashMap<u32, f32>, said_block: HashSet<u32>, said_delay: HashMap<u32, f32>, ids: Vec<(u32, u32)>,
    live: HashMap<u32, f32>, blocked: HashSet<u32>, delay: HashMap<u32, f32>, pub avoid: u32, /// on foot: one-way signs, traffic and turn bans do not count
    pub walk: bool, foot_off: Vec<u32>, foot: Vec<u32>,
    ver: usize, g: Vec<f32>, from: Vec<u32>, stamp: Vec<u32>, cur: u32,
}

struct Rd<'a> { b: &'a [u8], p: usize }
impl<'a> Rd<'a> {
    fn v(&mut self) -> i64 {
        let (mut r, mut s) = (0u64, 0);
        loop { let c = self.b[self.p]; self.p += 1; r |= ((c & 127) as u64) << s; if c < 128 { break; } s += 7; }
        ((r >> 1) as i64) ^ -((r & 1) as i64)
    }
}
#[derive(Clone, Copy, PartialEq)]
struct Q(f32, u32);
impl Eq for Q {}
impl Ord for Q { fn cmp(&self, o: &Self) -> Ordering { o.0.total_cmp(&self.0).then(o.1.cmp(&self.1)) } }
impl PartialOrd for Q { fn partial_cmp(&self, o: &Self) -> Option<Ordering> { Some(self.cmp(o)) } }

#[derive(Clone, Copy, Debug)]
pub struct Snap { pub edge: u32, pub frac: f32, pub dist: f32, pub x: f64, pub y: f64, pub bearing: f64 }
#[derive(Clone)]
struct Path { des: Vec<u32>, secs: f64 }

fn dist(a: (f64, f64), b: (f64, f64)) -> f64 {
    let k = ((a.1 + b.1) / 2.0).to_radians().cos();
    (((b.0 - a.0) * k).powi(2) + (b.1 - a.1).powi(2)).sqrt() * M_PER_DEG
}
fn bearing(a: (f64, f64), b: (f64, f64)) -> f64 {
    let k = ((a.1 + b.1) / 2.0).to_radians().cos();
    ((b.0 - a.0) * k).atan2(b.1 - a.1).to_degrees().rem_euclid(360.0)
}
fn turn(a: f64, b: f64) -> f64 { (b - a + 540.0).rem_euclid(360.0) - 180.0 }
fn ll(p: (i32, i32)) -> (f64, f64) { (p.0 as f64 / 1e6, p.1 as f64 / 1e6) }

impl Engine {
    pub fn new() -> Self { Self::default() }
    pub fn loaded(&self, r: u32) -> bool { self.region.contains_key(&r) }

    pub fn load(&mut self, reg: u32, b: &[u8]) -> Result<(), &'static str> {
        if self.loaded(reg) { return Ok(()); }
        if b.len() < 20 || &b[..4] != b"DGR1" { return Err("bad file"); }
        let u = |p: usize| u32::from_le_bytes([b[p], b[p + 1], b[p + 2], b[p + 3]]) as usize;
        let (nn, ne, ver) = (u(4), u(8), u(16));
        if self.ver != 0 && self.ver != ver { return Err("mixed releases"); }
        let mut cols = vec![]; let mut p = 20;
        while p + 4 <= b.len() { let l = u(p); p += 4; if p + l > b.len() { return Err("truncated"); } cols.push(&b[p..p + l]); p += l; }
        if cols.len() < 14 { return Err("columns"); }
        let r = |i: usize| Rd { b: cols[i], p: 0 };
        let (mut id, mut x, mut y) = (r(0), r(1), r(2)); let (mut i, mut xx, mut yy) = (0i64, 0i64, 0i64);
        let mut local = Vec::with_capacity(nn);
        for _ in 0..nn {
            i += id.v(); xx += x.v(); yy += y.v();
            let next = self.pos.len() as u32; let k = *self.node_of.entry(i as u32).or_insert(next);
            if k == next { self.pos.push((xx as i32, yy as i32)); }
            local.push(k);
        }
        let nb = self.names.len() as u32;
        self.names.extend(std::str::from_utf8(cols[12]).map_err(|_| "names")?.split('\n').map(String::from));
        let (mut a, mut ba, mut ln, mut nm, mut gc, mut gv) = (r(3), r(4), r(5), r(6), r(10), r(11));
        let (mut ai, start) = (0i64, self.edges.len() as u32);
        self.edges.reserve(ne);
        for k in 0..ne {
            ai += a.v(); let bi = ai + ba.v(); let (na, nbn) = (local[ai as usize], local[bi as usize]);
            let gi = self.geom.len() as u32; let n = gc.v(); let (mut px, mut py) = self.pos[na as usize];
            for _ in 0..n { px += gv.v() as i32; py += gv.v() as i32; self.geom.push((px, py)); }
            self.edges.push(Edge { a: na, b: nbn, len: ln.v() as f32 / 10.0, name: nb + nm.v() as u32, gi, gn: n as u16, class: cols[7][k], kph: cols[8][k].max(5), flags: cols[9][k] as u16, gid: (reg << 20) | k as u32 });
        }
        let mut t = r(13); while t.p < cols[13].len() { let (a, b, n) = (t.v() as u32, t.v() as u32, t.v() as u32); self.raw_turns.push((a, b, n)); }
        self.ver = ver; self.region.insert(reg, (start, ne as u32)); self.dirty = true;
        Ok(())
    }

    fn by_gid(&self, gid: u32) -> Option<u32> { let (s, n) = *self.region.get(&(gid >> 20))?; let k = gid & 0xfffff; if k < n { Some(s + k) } else { None } }
    /// permanent id of a directed road: made of where it starts, bends and ends, so weekly map updates keep it
    pub fn key(&self, de: u32) -> u32 {
        let r = |p: (i32, i32)| ((p.0 + 5).div_euclid(10), (p.1 + 5).div_euclid(10)); let (a, b, c) = (r(self.pos[self.tail(de) as usize]), r(self.pos[self.head(de) as usize]), self.edges[(de / 2) as usize].len as i32 / 8);
        let mut h = 0x811c9dc5u32; for v in [a.0, a.1, b.0, b.1, c] { for x in v.to_le_bytes() { h = (h ^ x as u32).wrapping_mul(0x01000193); } } h ^= h >> 15; h = h.wrapping_mul(0x2c1b3c6d); h ^ (h >> 12)
    }
    fn de_of(&mut self, key: u32) -> Option<u32> {
        self.prepare(); if self.ids.is_empty() { self.ids = (0..self.edges.len() as u32 * 2).map(|d| (self.key(d), d)).collect(); self.ids.sort_unstable(); }
        let i = self.ids.partition_point(|x| x.0 < key); self.ids.get(i).filter(|x| x.0 == key).map(|x| x.1)
    }
    pub fn opposite(&mut self, key: u32) -> Option<u32> { let d = self.de_of(key)?; Some(self.key(d ^ 1)) }
    pub fn set_live(&mut self, k: u32, kph: f32) { let d = self.de_of(k); if kph > 0.0 { self.said_live.insert(k, kph); if let Some(d) = d { self.live.insert(d, kph); } } else { self.said_live.remove(&k); if let Some(d) = d { self.live.remove(&d); } } }
    /// closes or reopens both directions
    pub fn set_block(&mut self, k: u32, on: bool) { let d = self.de_of(k); if on { self.said_block.insert(k); if let Some(d) = d { self.blocked.extend([d, d ^ 1]); } } else { self.said_block.remove(&k); if let Some(d) = d { self.blocked.remove(&d); self.blocked.remove(&(d ^ 1)); } } }
    pub fn set_delay(&mut self, k: u32, s: f32) { let d = self.de_of(k); if s > 0.0 { self.said_delay.insert(k, s); if let Some(d) = d { self.delay.insert(d, s); self.delay.insert(d ^ 1, s); } } else { self.said_delay.remove(&k); if let Some(d) = d { self.delay.remove(&d); self.delay.remove(&(d ^ 1)); } } }
    pub fn clear(&mut self) { self.said_live.clear(); self.said_block.clear(); self.said_delay.clear(); self.live.clear(); self.blocked.clear(); self.delay.clear(); }
    /// more roads were loaded: some known ids may now exist
    fn resolve(&mut self) {
        self.ids.clear(); if self.said_live.is_empty() && self.said_block.is_empty() && self.said_delay.is_empty() { return; }
        for (k, v) in self.said_live.clone() { self.set_live(k, v); } for k in self.said_block.clone() { self.set_block(k, true); } for (k, v) in self.said_delay.clone() { self.set_delay(k, v); }
    }

    fn prepare(&mut self) {
        if !self.dirty { return; }
        self.dirty = false;
        let n = self.pos.len(); let mut off = vec![0u32; n + 1];
        let each = |f: &mut dyn FnMut(u32, u32)| for (i, e) in self.edges.iter().enumerate() {
            if e.flags & FWD != 0 { f(e.a, i as u32 * 2) }
            if e.flags & BWD != 0 { f(e.b, i as u32 * 2 + 1) }
        };
        each(&mut |v, _| off[v as usize + 1] += 1);
        for i in 0..n { off[i + 1] += off[i]; }
        let mut at = off.clone(); let mut adj = vec![0u32; off[n] as usize];
        each(&mut |v, de| { adj[at[v as usize] as usize] = de; at[v as usize] += 1; });
        let mut grid = vec![];
        for i in 0..self.edges.len() as u32 {
            let pts = self.points(i * 2); let mut last = u64::MAX;
            for w in pts.windows(2) {
                let (x0, x1) = (w[0].0.min(w[1].0).div_euclid(CELL), w[0].0.max(w[1].0).div_euclid(CELL));
                let (y0, y1) = (w[0].1.min(w[1].1).div_euclid(CELL), w[0].1.max(w[1].1).div_euclid(CELL));
                let (dx, dy) = ((w[1].0 - w[0].0) as f64, (w[1].1 - w[0].1) as f64); let l = (dx * dx + dy * dy).sqrt().max(1.0);
                for cx in x0..=x1 { for cy in y0..=y1 {
                    if x1 - x0 > 1 && y1 - y0 > 1 { // skip cells the long diagonal never touches
                        let (mx, my) = ((cx as f64 + 0.5) * CELL as f64 - w[0].0 as f64, (cy as f64 + 0.5) * CELL as f64 - w[0].1 as f64);
                        if (mx * dy - my * dx).abs() / l > CELL as f64 * 0.75 { continue; }
                    }
                    let c = cell(cx, cy); if c != last { grid.push((c, i)); last = c; }
                } }
            }
        }
        grid.sort_unstable(); grid.dedup();
        self.adj_off = off; self.adj = adj; self.grid = grid; self.foot_off.clear(); self.foot.clear();
        let mut bans = HashSet::new();
        for &(f, t, node) in &self.raw_turns {
            if let (Some(f), Some(t), Some(&v)) = (self.by_gid(f), self.by_gid(t), self.node_of.get(&node)) {
                let (e, h) = (self.edges[f as usize], self.edges[t as usize]);
                bans.insert((f * 2 + (e.b != v) as u32, t * 2 + (h.a != v) as u32));
            }
        }
        self.bans = bans;
        let m = self.edges.len() * 2; self.g = vec![0.0; m]; self.from = vec![0; m]; self.stamp = vec![0; m]; self.cur = 0; self.resolve();
    }

    fn tail(&self, de: u32) -> u32 { let e = &self.edges[(de / 2) as usize]; if de & 1 == 0 { e.a } else { e.b } }
    fn head(&self, de: u32) -> u32 { self.tail(de ^ 1) }
    /// micro-degree points along a directed edge, end points included
    fn points(&self, de: u32) -> Vec<(i32, i32)> {
        let e = &self.edges[(de / 2) as usize]; let mut v = Vec::with_capacity(e.gn as usize + 2);
        v.push(self.pos[e.a as usize]); v.extend_from_slice(&self.geom[e.gi as usize..e.gi as usize + e.gn as usize]); v.push(self.pos[e.b as usize]);
        if de & 1 == 1 { v.reverse(); } v
    }
    fn first_pt(&self, de: u32) -> (i32, i32) { // neighbour of the tail
        let e = &self.edges[(de / 2) as usize];
        if de & 1 == 0 { if e.gn > 0 { self.geom[e.gi as usize] } else { self.pos[e.b as usize] } }
        else if e.gn > 0 { self.geom[(e.gi + e.gn as u32) as usize - 1] } else { self.pos[e.a as usize] }
    }
    fn out_bearing(&self, de: u32) -> f64 { bearing(ll(self.pos[self.tail(de) as usize]), ll(self.first_pt(de))) }
    fn in_bearing(&self, de: u32) -> f64 { (self.out_bearing(de ^ 1) + 180.0) % 360.0 }

    fn free_secs(&self, de: u32) -> f64 {
        let e = &self.edges[(de / 2) as usize]; if self.walk { return e.len as f64 / WALK; }
        // limits are not what people average: junctions, bumps and checkpoints eat part of it
        let f = match e.class { 0 => 0.95, 1 => 0.88, 2 => 0.78, 3 => 0.74, 4 => 0.75, 5 => 0.8, _ => 0.8 };
        let v = (e.kph as f64 * f / 3.6).min(VMAX);
        e.len as f64 / v
    }
    fn secs(&self, de: u32) -> f64 {
        let e = &self.edges[(de / 2) as usize]; let mut t = self.free_secs(de); if self.walk { return t; }
        if !self.live.is_empty() || !self.delay.is_empty() {
            if let Some(v) = self.live.get(&de) { t = e.len as f64 / ((*v as f64).max(3.0) / 3.6).min(VMAX); }
            if let Some(d) = self.delay.get(&de) { t += *d as f64; }
        }
        t
    }
    fn cost(&self, de: u32) -> f64 {
        let e = &self.edges[(de / 2) as usize];
        if self.walk { return self.secs(de) * match e.class { 0 => 30.0, 1 => 2.2, 2 => 1.35, 3 => 1.15, _ => 1.0 } * if e.flags & PRIVATE != 0 { 1.6 } else { 1.0 }; }
        let pref = if self.avoid == 0 { 1.0 } else { (if self.avoid & 1 != 0 { match e.class { 0 => 6.0, 1 => 2.5, _ => 1.0 } } else { 1.0 }) * (if self.avoid & 2 != 0 { match e.class { 6 => 1.7, 7..=10 => 3.0, _ => 1.0 } } else { 1.0 }) };
        pref * self.secs(de) * if e.flags & PRIVATE != 0 { 4.0 } else { match e.class { 8 => 1.35, 9 => 2.0, 10 => 1.5, _ => 1.0 } }
    }
    fn turn_cost(&self, a: u32, b: u32) -> f64 {
        if self.walk { return 0.0; }
        if a ^ 1 == b { return 45.0; }
        let (ea, eb) = (&self.edges[(a / 2) as usize], &self.edges[(b / 2) as usize]);
        if ea.flags & ROUND != 0 || eb.flags & ROUND != 0 { return 1.0; }
        let t = turn(self.in_bearing(a), self.out_bearing(b)); // + = right
        let v = self.head(a) as usize; let busy = self.adj_off[v + 1] - self.adj_off[v] > 2;
        if !busy { return if t.abs() > 150.0 { 6.0 } else { 0.0 }; }
        if t > 150.0 || t < -150.0 { 14.0 } else if t < -45.0 { 7.0 } else if t > 45.0 { 4.0 } else { 0.8 }
    }

    pub fn snap(&mut self, lon: f64, lat: f64, heading: f64, maxm: f64, k: usize) -> Vec<Snap> {
        self.prepare();
        let (x, y) = ((lon * 1e6) as i32, (lat * 1e6) as i32); let kx = lat.to_radians().cos();
        let mut best: HashMap<u32, (f64, Snap)> = HashMap::new(); let mut ring = 0;
        let rings = (maxm / (CELL as f64 * 1e-6 * M_PER_DEG * kx)).ceil() as i32 + 1;
        while ring <= rings {
            for cx in -ring..=ring { for cy in -ring..=ring {
                if cx.abs() != ring && cy.abs() != ring { continue; }
                let c = cell(x.div_euclid(CELL) + cx, y.div_euclid(CELL) + cy);
                let mut i = self.grid.partition_point(|g| g.0 < c);
                while i < self.grid.len() && self.grid[i].0 == c {
                    let e = self.grid[i].1; i += 1;
                    if best.contains_key(&e) { continue; }
                    let pts = self.points(e * 2); let (mut acc, mut b) = (0.0, (f64::MAX, 0.0, 0.0, 0.0, 0.0));
                    for w in pts.windows(2) {
                        let (p, q) = (ll(w[0]), ll(w[1])); let (dx, dy) = ((q.0 - p.0) * kx, q.1 - p.1); let l2 = dx * dx + dy * dy;
                        let t = if l2 > 0.0 { (((lon - p.0) * kx * dx + (lat - p.1) * dy) / l2).clamp(0.0, 1.0) } else { 0.0 };
                        let s = (p.0 + (q.0 - p.0) * t, p.1 + (q.1 - p.1) * t); let (d, sl) = (dist((lon, lat), s), dist(p, q));
                        if d < b.0 { b = (d, acc + sl * t, s.0, s.1, bearing(p, q)); }
                        acc += sl;
                    }
                    if b.0 > maxm { continue; }
                    let ed = &self.edges[e as usize]; let mut score = b.0 + if ed.flags & PRIVATE != 0 { 25.0 } else if ed.class >= 8 { 8.0 } else { 0.0 };
                    if heading >= 0.0 {
                        let f = turn(heading, b.4).abs();
                        let off = match ed.flags & 3 { 1 => f, 2 => 180.0 - f, _ => f.min(180.0 - f) };
                        score += off * 0.35;
                    }
                    best.insert(e, (score, Snap { edge: e, frac: if acc > 0.0 { (b.1 / acc) as f32 } else { 0.0 }, dist: b.0 as f32, x: b.2, y: b.3, bearing: b.4 }));
                }
            } }
            // one more ring after the first hit guarantees the true nearest
            if best.len() >= k && ring > 0 { break; }
            ring += 1;
        }
        let mut v: Vec<_> = best.into_values().collect(); v.sort_by(|a, b| a.0.total_cmp(&b.0)); v.truncate(k); v.into_iter().map(|s| s.1).collect()
    }

    fn search(&mut self, o: &Snap, d: &Snap, heading: f64, pen: &HashSet<u32>, local_km: f64) -> Option<Path> {
        self.cur += 1; let cur = self.cur; let goal = (d.x, d.y); let start = (o.x, o.y);
        let mut h: BinaryHeap<Q> = BinaryHeap::new();
        let walk = self.walk; let okdir = |e: &Edge, dir: u32| walk || e.flags & if dir == 0 { FWD } else { BWD } != 0;
        let (eo, ed) = (self.edges[o.edge as usize], self.edges[d.edge as usize]);
        let est = |s: &Self, v: u32| (dist(ll(s.pos[v as usize]), goal) / if walk { WALK * 1.02 } else { VMAX }) as f32;
        let mult = |de: u32| if pen.contains(&(de / 2)) { 1.5 } else { 1.0 };
        let blocked = |s: &Self, de: u32| !walk && !s.blocked.is_empty() && s.blocked.contains(&de);
        let mut best = (f32::MAX, NONE, NONE); // total, last de before goal edge, goal de
        for dir in 0..2u32 {
            if !okdir(&eo, dir) { continue; }
            let de = o.edge * 2 + dir; let f = if dir == 0 { o.frac } else { 1.0 - o.frac };
            let mut c = self.cost(de) * mult(de) * (1.0 - f as f64);
            if heading >= 0.0 { let b = if dir == 0 { o.bearing } else { (o.bearing + 180.0) % 360.0 }; if turn(heading, b).abs() > 100.0 { c += 40.0; } }
            if o.edge == d.edge { let gf = if dir == 0 { d.frac } else { 1.0 - d.frac }; if gf >= f { let t = (self.cost(de) * (gf - f) as f64) as f32; if t < best.0 { best = (t, NONE, de); } } }
            let i = de as usize; self.g[i] = c as f32; self.from[i] = NONE; self.stamp[i] = cur; h.push(Q(c as f32 + est(self, self.head(de)), de));
        }
        while let Some(Q(f, de)) = h.pop() {
            if f >= best.0 { break; }
            let g = self.g[de as usize]; let v = self.head(de);
            if f > g + est(self, v) + 0.05 { continue; }
            let off = if walk { &self.foot_off } else { &self.adj_off }; let (s, t) = (off[v as usize] as usize, off[v as usize + 1] as usize);
            for i in s..t {
                let n = if walk { self.foot[i] } else { self.adj[i] }; let e = self.edges[(n / 2) as usize];
                if n == de ^ 1 && t - s > 1 { continue; } // u-turn on the spot only at dead ends
                if !walk && self.bans.contains(&(de, n)) || blocked(self, n) { continue; }
                if e.class >= 6 && local_km > 0.0 {
                    let p = ll(self.pos[v as usize]); if dist(p, goal) > local_km * 1e3 && dist(p, start) > local_km * 1e3 { continue; }
                }
                let base = g as f64 + self.turn_cost(de, n); let c = self.cost(n) * mult(n);
                if n / 2 == d.edge && okdir(&ed, n & 1) {
                    let gf = if n & 1 == 0 { d.frac } else { 1.0 - d.frac } as f64; let tot = (base + c * gf) as f32;
                    if tot < best.0 { best = (tot, de, n); }
                }
                let ng = (base + c) as f32; let k = n as usize;
                if self.stamp[k] != cur || ng < self.g[k] - 1e-3 { self.stamp[k] = cur; self.g[k] = ng; self.from[k] = de; h.push(Q(ng + est(self, self.head(n)), n)); }
            }
        }
        if best.2 == NONE { return None; }
        let mut des = vec![best.2]; let mut p = best.1; while p != NONE { des.push(p); p = self.from[p as usize]; } des.reverse();
        let mut secs = 0.0; let n = des.len();
        for (i, &de) in des.iter().enumerate() { secs += self.secs(de) * self.part(i, n, de, o, d); if i > 0 { secs += self.turn_cost(des[i - 1], de); } }
        Some(Path { des, secs })
    }
    fn part(&self, i: usize, n: usize, de: u32, o: &Snap, d: &Snap) -> f64 {
        let s = if i == 0 { if de & 1 == 0 { o.frac } else { 1.0 - o.frac } } else { 0.0 };
        let e = if i == n - 1 { if de & 1 == 0 { d.frac } else { 1.0 - d.frac } } else { 1.0 };
        (e - s).max(0.0) as f64
    }

    /// every road both ways, made the first time somebody walks
    fn on_foot(&mut self) {
        if !self.foot_off.is_empty() { return; } let n = self.pos.len(); let mut off = vec![0u32; n + 1];
        for e in &self.edges { off[e.a as usize + 1] += 1; off[e.b as usize + 1] += 1; } for i in 0..n { off[i + 1] += off[i]; }
        let mut at = off.clone(); let mut v = vec![0u32; off[n] as usize];
        for (i, e) in self.edges.iter().enumerate() { for (node, de) in [(e.a, i as u32 * 2), (e.b, i as u32 * 2 + 1)] { v[at[node as usize] as usize] = de; at[node as usize] += 1; } }
        self.foot_off = off; self.foot = v;
    }
    pub fn route(&mut self, o: (f64, f64), d: (f64, f64), heading: f64, alts: usize) -> String {
        self.prepare(); if self.walk { self.on_foot(); }
        let os = self.snap(o.0, o.1, heading, 3000.0, 4); let ds = self.snap(d.0, d.1, -1.0, 3000.0, 4);
        if os.is_empty() { return r#"{"error":"origin"}"#.into(); }
        if ds.is_empty() { return r#"{"error":"destination"}"#.into(); }
        let mut found = None; let none = HashSet::new();
        'x: for km in if self.walk { [0.0, 0.0] } else { [12.0, 0.0] } { for i in 0..os.len() { for j in 0..ds.len() {
            if i + j > 3 { continue; }
            if let Some(p) = self.search(&os[i], &ds[j], heading, &none, km) { found = Some((p, os[i], ds[j], km)); break 'x; }
        } } }
        let Some((p, o, d, km)) = found else { return r#"{"error":"noroute"}"#.into() };
        let best = p.secs; let mut out = vec![p]; let mut pen: HashSet<u32> = HashSet::new();
        for _ in 0..alts * 2 {
            if out.len() > alts { break; }
            for p in &out { pen.extend(p.des.iter().map(|x| x / 2)); }
            let Some(q) = self.search(&o, &d, heading, &pen, km) else { break };
            let len = |s: &Self, v: &mut dyn Iterator<Item = &u32>| v.map(|x| s.edges[(x / 2) as usize].len as f64).sum::<f64>();
            let tot = len(self, &mut q.des.iter());
            let distinct = out.iter().all(|r| { let set: HashSet<u32> = r.des.iter().cloned().collect(); len(self, &mut q.des.iter().filter(|x| set.contains(x))) < tot * 0.72 });
            pen.extend(q.des.iter().map(|x| x / 2));
            if q.secs <= best * 1.35 + 60.0 && distinct { out.push(q); }
        }
        out[1..].sort_by(|a, b| a.secs.total_cmp(&b.secs));
        let mut s = String::from(r#"{"routes":["#);
        for (i, p) in out.iter().enumerate() { if i > 0 { s.push(','); } self.describe(p, &o, &d, &mut s); }
        s.push_str("]}"); s
    }

    fn describe(&self, p: &Path, o: &Snap, d: &Snap, s: &mut String) {
        let n = p.des.len(); let mut pts: Vec<(i32, i32)> = vec![]; let mut at = vec![]; let (mut len, mut free) = (0.0, 0.0);
        let mut cl = vec![]; // cumulative metres at the start of each edge
        for (i, &de) in p.des.iter().enumerate() {
            let e = &self.edges[(de / 2) as usize]; let mut g = self.points(de);
            let f0 = if i == 0 { if de & 1 == 0 { o.frac } else { 1.0 - o.frac } } else { 0.0 } as f64;
            let f1 = if i == n - 1 { if de & 1 == 0 { d.frac } else { 1.0 - d.frac } } else { 1.0 } as f64;
            if f0 > 0.0 || f1 < 1.0 { g = cut(&g, f0, f1); }
            at.push(pts.len().saturating_sub(1)); cl.push(len);
            for q in g { if pts.last() != Some(&q) { pts.push(q); } }
            len += e.len as f64 * (f1 - f0); free += self.free_secs(de) * (f1 - f0);
            if i > 0 { free += self.turn_cost(p.des[i - 1], de); }
        }
        let _ = write!(s, r#"{{"t":{:.0},"free":{:.0},"d":{:.0},"g":["#, p.secs, free, len);
        for (i, q) in pts.iter().enumerate() { let _ = write!(s, "{}{},{}", if i > 0 { "," } else { "" }, q.0, q.1); }
        s.push_str(r#"],"e":["#);
        for (i, &de) in p.des.iter().enumerate() { let _ = write!(s, "{}[{},{},{:.1},{}]", if i > 0 { "," } else { "" }, self.key(de), at[i], self.secs(de) * self.part(i, n, de, o, d), self.edges[(de / 2) as usize].kph); }
        s.push_str(r#"],"s":["#);
        // manoeuvres: (kind, edge index, exit no)
        let mut m: Vec<(&str, usize, u32)> = vec![("depart", 0, 0)]; let mut i = 1;
        while i < n {
            let (a, b) = (p.des[i - 1], p.des[i]); let (ea, eb) = (self.edges[(a / 2) as usize], self.edges[(b / 2) as usize]);
            if eb.flags & ROUND != 0 && ea.flags & ROUND == 0 {
                let (st, mut ex) = (i, 0);
                while i < n && self.edges[(p.des[i] / 2) as usize].flags & ROUND != 0 {
                    let v = self.head(p.des[i]) as usize;
                    if self.adj[self.adj_off[v] as usize..self.adj_off[v + 1] as usize].iter().any(|&x| self.edges[(x / 2) as usize].flags & ROUND == 0) { ex += 1; }
                    i += 1;
                }
                m.push(("roundabout", st, ex.max(1))); i += 1; continue;
            }
            let v = self.head(a) as usize; let t = turn(self.in_bearing(a), self.look(b));
            let others: Vec<u32> = self.adj[self.adj_off[v] as usize..self.adj_off[v + 1] as usize].iter().cloned().filter(|&x| x != a ^ 1 && x != b).collect();
            let same = eb.name != 0 && self.names[ea.name as usize] == self.names[eb.name as usize] && !self.names[eb.name as usize].is_empty();
            // is there a straighter way on? then going slightly aside needs saying
            let rival = others.iter().filter(|&&x| self.edges[(x / 2) as usize].class <= eb.class.max(ea.class).max(5) ).map(|&x| turn(self.in_bearing(a), self.look(x))).fold(None, |b: Option<f64>, x| if b.map_or(true, |b| x.abs() < b.abs()) { Some(x) } else { b });
            let k = if a ^ 1 == b || t.abs() > 160.0 { Some("uturn") }
                else if others.is_empty() && t.abs() < 60.0 { None }
                else if t > 120.0 { Some("sharp-right") } else if t < -120.0 { Some("sharp-left") }
                else if t > 45.0 { Some("right") } else if t < -45.0 { Some("left") }
                else if eb.flags & LINK != 0 && ea.flags & LINK == 0 && ea.class <= 2 && !same && !others.is_empty() { Some(if rival.map_or(t > 0.0, |r| t > r) { "exit-right" } else { "exit-left" }) }
                else if let (Some(r), false) = (rival, same) { if r.abs() < 35.0 && t.abs() > r.abs() + 8.0 || (r - t).abs() < 40.0 && t.abs() > 12.0 { Some(if t > r { "keep-right" } else { "keep-left" }) } else { None } }
                else { None };
            if let Some(k) = k { m.push((k, i, 0)); }
            i += 1;
        }
        // two quick lefts across a median = one u-turn
        let mut j = 1;
        while j + 1 < m.len() {
            let (a, b) = (m[j], m[j + 1]);
            if a.0.ends_with("left") && b.0.ends_with("left") && cl[b.1] - cl[a.1] < 60.0 && turn(self.in_bearing(p.des[a.1 - 1]), self.look(p.des[b.1])).abs() > 145.0 { m[j].0 = "uturn"; m.remove(j + 1); }
            else { j += 1; }
        }
        for (k, &(kind, i, ex)) in m.iter().enumerate() {
            let end = m.get(k + 1).map_or(len, |x| cl[x.1]);
            // name of the road we are joining: first named edge within this step
            let last = m.get(k + 1).map_or(n, |x| x.1);
            let nm = (i..last).take(12).map(|q| self.names[self.edges[(p.des[q] / 2) as usize].name as usize].as_str()).find(|x| !x.is_empty()).unwrap_or("");
            let _ = write!(s, r#"{{"k":"{}","p":{},"d":{:.0},"x":{},"n":"{}"}},"#, kind, if i == 0 { 0 } else { at[i] }, end - cl[i], ex, esc(nm));
        }
        let side = { let l = pts.len(); if l > 1 { let b = bearing(ll(pts[l - 2]), ll(pts[l - 1])); b } else { 0.0 } };
        let _ = write!(s, r#"{{"k":"arrive","p":{},"d":0,"x":{:.0},"n":""}}]}}"#, pts.len().saturating_sub(1), side);
    }
    /// bearing toward a point ~25 m into the edge: robust against kinks at the junction
    fn look(&self, de: u32) -> f64 {
        let g = self.points(de); let mut acc = 0.0; let a = ll(g[0]);
        for w in g.windows(2) { let l = dist(ll(w[0]), ll(w[1])); if acc + l >= 25.0 { let t = (25.0 - acc) / l; let (p, q) = (ll(w[0]), ll(w[1])); return bearing(a, (p.0 + (q.0 - p.0) * t, p.1 + (q.1 - p.1) * t)); } acc += l; }
        bearing(a, ll(*g.last().unwrap()))
    }

    /// which directed road is a moving car on? "key,dist,lon,lat,bearing,freeKph,name"
    pub fn matched(&mut self, lon: f64, lat: f64, heading: f64) -> String {
        let Some(s) = self.snap(lon, lat, heading, 60.0, 1).first().copied() else { return String::new() };
        let e = self.edges[s.edge as usize];
        let dir = match e.flags & 3 { 1 => 0, 2 => 1, _ => (heading >= 0.0 && turn(heading, s.bearing).abs() > 90.0) as u32 };
        let de = s.edge * 2 + dir; let b = if dir == 1 { (s.bearing + 180.0) % 360.0 } else { s.bearing };
        format!("{}\t{:.1}\t{:.6}\t{:.6}\t{:.0}\t{:.0}\t{}\t{}", self.key(de), s.dist, s.x, s.y, b, e.len as f64 / self.free_secs(de) * 3.6, if e.flags & 128 != 0 { e.kph } else { 0 }, self.names[e.name as usize].replace('\t', " · "))
    }
    /// geometry + free-flow speed of a road key, for painting live traffic
    pub fn shape(&mut self, key: u32) -> String {
        let Some(de) = self.de_of(key) else { return String::new() }; let e = self.edges[(de / 2) as usize];
        let mut s = format!("{:.0};{}", e.len as f64 / self.free_secs(de) * 3.6, e.class); for p in self.points(de) { let _ = write!(s, ";{},{}", p.0, p.1); } s
    }
}
fn cell(x: i32, y: i32) -> u64 { ((x as u32 as u64) << 32) | y as u32 as u64 }
fn esc(s: &str) -> String { s.chars().flat_map(|c| match c { '"' => vec!['\\', '"'], '\\' => vec!['\\', '\\'], '\t' => vec!['\\', 't'], c if (c as u32) < 32 => vec![' '], c => vec![c] }).collect() }
fn cut(g: &[(i32, i32)], f0: f64, f1: f64) -> Vec<(i32, i32)> {
    let l: f64 = g.windows(2).map(|w| dist(ll(w[0]), ll(w[1]))).sum(); let (a, b) = (l * f0, l * f1.max(f0)); let mut acc = 0.0; let mut out = vec![];
    let at = |w: &[(i32, i32)], t: f64| ((w[0].0 as f64 + (w[1].0 - w[0].0) as f64 * t) as i32, (w[0].1 as f64 + (w[1].1 - w[0].1) as f64 * t) as i32);
    for w in g.windows(2) {
        let sl = dist(ll(w[0]), ll(w[1])).max(1e-9);
        if out.is_empty() && a <= acc + sl { out.push(at(w, ((a - acc) / sl).clamp(0.0, 1.0))); }
        if !out.is_empty() { if b <= acc + sl { out.push(at(w, ((b - acc) / sl).clamp(0.0, 1.0))); return out; } out.push(w[1]); }
        acc += sl;
    }
    if out.is_empty() { out.push(*g.last().unwrap()); } out
}
