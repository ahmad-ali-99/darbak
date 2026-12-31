// share of roads that keep their id between two map releases, and duplicate ids: ids DIR_OLD DIR_NEW region...
use darbak_engine::Engine; use std::collections::HashSet;
fn ids(d: &str, n: &str) -> (HashSet<u32>, usize) { let mut e = Engine::new(); e.load(1, &std::fs::read(format!("{d}/{n}.raw")).unwrap()).unwrap(); let t = e.edges.len() * 2; ((0..t as u32).map(|x| e.key(x)).collect(), t) }
fn main() { let a: Vec<String> = std::env::args().collect(); for n in &a[3..] { let (o, _) = ids(&a[1], n); let (w, t) = ids(&a[2], n); println!("{n}: {} directed roads, duplicate ids {}, kept from the older map {:.1}%", t, t - w.len(), 100.0 * o.iter().filter(|x| w.contains(x)).count() as f64 / o.len() as f64); } }
