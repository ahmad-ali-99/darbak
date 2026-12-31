// stdin: "ox oy dx dy" per line -> "metres seconds ms" per line, whole country loaded
use std::io::BufRead;
fn main() {
    let a: Vec<String> = std::env::args().collect(); let mut e = darbak_engine::Engine::new();
    for (i, n) in "base IQ-BG IQ-BA IQ-NI IQ-AR IQ-SU IQ-DA IQ-KI IQ-AN IQ-SD IQ-DI IQ-BB IQ-KA IQ-NA IQ-QA IQ-WA IQ-DQ IQ-MA IQ-MU IQ-HA".split(' ').enumerate() { e.load(i as u32, &std::fs::read(format!("{}/{}.raw", a[1], n)).unwrap()).unwrap(); }
    e.snap(44.4, 33.3, -1.0, 100.0, 1);
    for l in std::io::stdin().lock().lines() {
        let v: Vec<f64> = l.unwrap().split(' ').map(|x| x.parse().unwrap()).collect(); let t = std::time::Instant::now(); let r = e.route((v[0], v[1]), (v[2], v[3]), -1.0, 0);
        let f = |k: &str| r.find(k).map(|i| r[i + k.len()..].split(|c| c == ',' || c == '}').next().unwrap().to_string()).unwrap_or("-1".into());
        println!("{} {} {}", f("\"d\":"), f("\"t\":"), t.elapsed().as_millis());
    }
}
