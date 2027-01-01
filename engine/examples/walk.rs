// walking against driving between random nearby points: always possible, never longer, one-way streets ignored. cargo run --release --example walk GRAPH_DIR
use darbak_engine::Engine; use std::{fs, io::Read, process::Command};
fn num(s: &str, k: &str) -> f64 { s.split(&format!("\"{k}\":")).nth(1).and_then(|v| v.split(|c: char| c != '.' && !c.is_ascii_digit()).next()).and_then(|v| v.parse().ok()).unwrap_or(-1.0) }
fn main() {
    let dir = std::env::args().nth(1).unwrap(); let mut e = Engine::new(); for (i, n) in ["base", "IQ-BG"].iter().enumerate() { let mut b = vec![]; Command::new("gunzip").arg("-c").arg(format!("{dir}/{n}.bin")).output().map(|o| b = o.stdout).unwrap(); if b.is_empty() { fs::File::open(format!("{dir}/{n}.bin")).unwrap().read_to_end(&mut b).unwrap(); } e.load(i as u32, &b).unwrap(); }
    let (mut n, mut shorter, mut worse, mut fail) = (0, 0, 0, 0); let (mut w, mut c) = (0.0, 0.0); let mut r = 12345u64; let mut rnd = || { r = r.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407); (r >> 33) as f64 / (1u64 << 31) as f64 };
    let t = std::time::Instant::now(); let mut tw = 0.0;
    while n < 200 { let o = (44.3 + rnd() * 0.17, 33.27 + rnd() * 0.1); let d = (o.0 + (rnd() - 0.5) * 0.012, o.1 + (rnd() - 0.5) * 0.012); e.walk = false; let a = e.route(o, d, -1.0, 0); if a.contains("error") { continue; } n += 1; e.walk = true; let t0 = t.elapsed().as_secs_f64(); let b = e.route(o, d, -1.0, 0); tw += t.elapsed().as_secs_f64() - t0; if b.contains("error") { fail += 1; continue; } let (x, y) = (num(&a, "d"), num(&b, "d")); c += x; w += y; if y < x - 30.0 { shorter += 1; } if y > x * 1.3 + 60.0 { worse += 1; } }
    println!("walks {n}, no way {fail}, shorter than driving {shorter}, much longer {worse}, mean walk {:.0} m against drive {:.0} m, {:.1} ms each", w / n as f64, c / n as f64, tw * 1000.0 / n as f64);
}
