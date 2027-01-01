//! Minimal C ABI for WebAssembly (no wasm-bindgen: keeps the download small).
use crate::Engine;
use std::sync::Mutex;
static E: Mutex<Option<Engine>> = Mutex::new(None);
static OUT: Mutex<String> = Mutex::new(String::new());
fn with<R>(f: impl FnOnce(&mut Engine) -> R) -> R { f(E.lock().unwrap().get_or_insert_with(Engine::new)) }
fn put(s: String) -> u32 { let mut o = OUT.lock().unwrap(); *o = s; o.len() as u32 }
#[no_mangle] pub extern "C" fn out_ptr() -> *const u8 { OUT.lock().unwrap().as_ptr() }
#[no_mangle] pub extern "C" fn alloc(n: usize) -> *mut u8 { let mut v = Vec::<u8>::with_capacity(n); let p = v.as_mut_ptr(); std::mem::forget(v); p }
/// # Safety: ptr/len must come from `alloc`; the buffer is consumed.
#[no_mangle] pub unsafe extern "C" fn load(region: u32, ptr: *mut u8, len: usize) -> i32 {
    let v = Vec::from_raw_parts(ptr, len, len); with(|e| if e.load(region, &v).is_ok() { 0 } else { -1 })
}
#[no_mangle] pub extern "C" fn route(ox: f64, oy: f64, dx: f64, dy: f64, heading: f64, alts: u32) -> u32 { put(with(|e| e.route((ox, oy), (dx, dy), heading, alts as usize))) }
#[no_mangle] pub extern "C" fn matched(x: f64, y: f64, heading: f64) -> u32 { put(with(|e| e.matched(x, y, heading))) }
#[no_mangle] pub extern "C" fn shape(key: u32) -> u32 { put(with(|e| e.shape(key))) }
#[no_mangle] pub extern "C" fn live(key: u32, kph: f32) { with(|e| e.set_live(key, kph)) }
#[no_mangle] pub extern "C" fn block(key: u32, on: u32) { with(|e| e.set_block(key, on > 0)) }
#[no_mangle] pub extern "C" fn delay(key: u32, secs: f32) { with(|e| e.set_delay(key, secs)) }
/// 0 = that road is not loaded
#[no_mangle] pub extern "C" fn opposite(key: u32) -> u32 { with(|e| e.opposite(key).unwrap_or(0)) }
/// bit 1: avoid motorways, bit 2: avoid narrow streets
#[no_mangle] pub extern "C" fn avoid(bits: u32) { with(|e| e.avoid = bits) }
#[no_mangle] pub extern "C" fn walk(on: u32) { with(|e| e.walk = on > 0) }
#[no_mangle] pub extern "C" fn clear_live() { with(|e| e.clear()) }
