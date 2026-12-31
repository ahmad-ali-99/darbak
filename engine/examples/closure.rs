// A closure reported anywhere along a route must be seen as on that route, and must be avoided afterwards.
use darbak_engine::Engine;
fn arr(s: &str, k: &str) -> Vec<f64> { let a = s.find(k).unwrap() + k.len(); s[a..].split(']').next().unwrap().split(',').filter_map(|x| x.parse().ok()).collect() }
fn main() {
    let a: Vec<String> = std::env::args().collect(); let mut e = Engine::new();
    for (i, n) in [(0, "base"), (1, "IQ-BG")] { e.load(i, &std::fs::read(format!("{}/{}.raw", a[1], n)).unwrap()).unwrap(); }
    let (o, d) = ((44.34, 33.31), (44.4137, 33.3258)); let r = e.route(o, d, -1.0, 0); let g = arr(&r, "\"g\":["); let n = g.len() / 2; let (mut hit, mut avoid, mut tot) = (0, 0, 0);
    for i in 0..n - 1 {
        let m = ((g[2 * i] + g[2 * i + 2]) / 2e6, (g[2 * i + 1] + g[2 * i + 3]) / 2e6); tot += 1;
        let k: u32 = e.matched(m.0, m.1, -1.0).split('\t').next().unwrap().parse().unwrap();
        let on = |r: &str, k: u32| r.contains(&format!("[{k},")); let o2 = e.opposite(k).unwrap(); if on(&r, k) || on(&r, o2) { hit += 1; }
        e.set_block(k, true); let q = e.route(o, d, -1.0, 0); if !on(&q, k) && !on(&q, o2) { avoid += 1; } e.set_block(k, false);
    }
    println!("{tot} points: matched on route {hit}, avoided when closed {avoid}");
}
