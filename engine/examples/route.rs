// cargo run --release --example route -- DIR regions(comma) ox oy dx dy
use std::time::Instant;
fn main() {
    let a: Vec<String> = std::env::args().collect(); let mut e = darbak_engine::Engine::new(); let t = Instant::now();
    for r in a[2].split(',') { let (i, n) = r.split_once(':').unwrap(); e.load(i.parse().unwrap(), &std::fs::read(format!("{}/{}.raw", a[1], n)).unwrap()).unwrap(); }
    let f = |i: usize| a[i].parse::<f64>().unwrap(); e.snap(f(3), f(4), -1.0, 100.0, 1); eprintln!("load {:?}", t.elapsed());
    let t = Instant::now(); let s = e.route((f(3), f(4)), (f(5), f(6)), -1.0, 2); eprintln!("route {:?}", t.elapsed()); println!("{s}");
}
