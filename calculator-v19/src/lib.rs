use rosu_pp::{Beatmap, osu::calculate_v19};
use serde_json::json;
use std::{slice, str};
mod modes;
use std::cell::RefCell;
thread_local! { static MAPS: RefCell<(u32, Vec<(u32, Beatmap)>)> = const { RefCell::new((0, Vec::new())) }; }

#[unsafe(no_mangle)]
pub extern "C" fn allocate(len: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; len].into_boxed_slice()) as *mut u8
}
#[unsafe(no_mangle)]
pub unsafe extern "C" fn deallocate(ptr: *mut u8, len: usize) {
    if !ptr.is_null() {
        unsafe {
            drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)));
        }
    }
}
#[unsafe(no_mangle)]
pub unsafe extern "C" fn calculate(ptr: *const u8, len: usize, mods: u32) -> u64 {
    let bytes = unsafe { slice::from_raw_parts(ptr, len) };
    let value = match str::from_utf8(bytes)
        .ok()
        .and_then(|s| Beatmap::from_bytes(s.as_bytes()).ok())
    {
        None => json!({"error":"Invalid osu file"}),
        Some(map) => {
            if map.mode != rosu_pp::model::mode::GameMode::Osu {
                json!({"error":"Compact v19 currently supports osu!standard only"})
            } else {
                let a = calculate_v19(&map, mods);
                json!({"star_rating":a.star_rating,"max_combo":a.max_combo,
                 "aim_difficulty":a.aim_difficulty,"speed_difficulty":a.speed_difficulty,
                 "reading_difficulty":a.reading_difficulty,"flashlight_difficulty":a.flashlight_difficulty,
                 "speed_note_count":a.speed_note_count,"aim_difficult_slider_count":a.aim_difficult_slider_count,
                 "slider_factor":a.slider_factor,"aim_difficult_strain_count":a.aim_difficult_strain_count,
                 "speed_difficult_strain_count":a.speed_difficult_strain_count,
                 "reading_difficult_note_count":a.reading_difficult_note_count,
                 "aim_top_weighted_slider_factor":a.aim_top_weighted_slider_factor,
                 "speed_top_weighted_slider_factor":a.speed_top_weighted_slider_factor,
                 "hit_circle_count":a.hit_circle_count,"slider_count":a.slider_count,"spinner_count":a.spinner_count})
            }
        }
    };
    let output = value.to_string().into_bytes().into_boxed_slice();
    let len = output.len() as u64;
    let ptr = Box::into_raw(output) as *mut u8 as u64;
    (len << 32) | ptr
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn calculate_request(ptr: *const u8, len: usize) -> u64 {
    let bytes = unsafe { slice::from_raw_parts(ptr, len) };
    let result = (|| -> Result<serde_json::Value, String> {
        let request: serde_json::Value = serde_json::from_slice(bytes).map_err(|e| e.to_string())?;
        if let Some(handle) = request.get("mapHandle").and_then(|v| v.as_u64()) {
            MAPS.with(|maps| {
                let maps = maps.borrow();
                let map = maps.1.iter().find(|(id, _)| u64::from(*id) == handle).map(|(_, map)|map).ok_or("Expired map handle")?;
                modes::calculate(map, &request)
            })
        } else {
            let text = request.get("osuFile").and_then(|v| v.as_str()).ok_or("Missing osu file")?;
            let map = Beatmap::from_bytes(text.as_bytes()).map_err(|e| e.to_string())?;
            modes::calculate(&map, &request)
        }
    })();
    let value = result.unwrap_or_else(|error| json!({"error":error}));
    let output = value.to_string().into_bytes().into_boxed_slice();
    let len = output.len() as u64;
    let ptr = Box::into_raw(output) as *mut u8 as u64;
    (len << 32) | ptr
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn register_map(ptr: *const u8, len: usize) -> u32 {
    let bytes = unsafe { slice::from_raw_parts(ptr, len) };
    let Ok(map) = Beatmap::from_bytes(bytes) else { return 0 };
    if map.check_suspicion().is_err() { return 0; }
    MAPS.with(|maps| {
        let mut maps = maps.borrow_mut();
        maps.0 = maps.0.wrapping_add(1).max(1);
        let id = maps.0;
        maps.1.push((id, map));
        while maps.1.len() > 16 { maps.1.remove(0); }
        id
    })
}
