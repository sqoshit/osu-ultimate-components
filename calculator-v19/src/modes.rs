use rosu_pp::{Beatmap, Difficulty, GameMods, any::DifficultyAttributes, model::mode::GameMode, osu::calculate_v19_configured};
use rosu_mods::serde::GameModsSeed;
use serde::de::DeserializeSeed;
use serde_json::{Value, json};

pub fn configured_mods(request: &Value, mode: u32) -> Result<GameMods, String> {
    let mode = match mode { 0 => rosu_mods::GameMode::Osu, 1 => rosu_mods::GameMode::Taiko,
        2 => rosu_mods::GameMode::Catch, 3 => rosu_mods::GameMode::Mania, _ => return Err("Invalid ruleset".into()) };
    let mods = request.get("mods").cloned().unwrap_or(json!([]));
    let serialized = mods.to_string();
    let seed = GameModsSeed::Mode { mode, deny_unknown_fields: true };
    let mods = seed.deserialize(&mut serde_json::Deserializer::from_str(&serialized)).map_err(|e| e.to_string())?;
    Ok(GameMods::from(mods))
}

pub fn calculate(map: &Beatmap, request: &Value) -> Result<Value, String> {
    let mode = request.get("ruleset").and_then(Value::as_u64).unwrap_or(map.mode as u64) as u32;
    if mode == 0 { return standard(map, request); }
    let target = match mode { 1 => GameMode::Taiko, 2 => GameMode::Catch, 3 => GameMode::Mania,
        _ => return Err("Invalid non-standard ruleset".into()) };
    let mods = configured_mods(request, mode)?;
    let converted = map.convert_ref(target, &mods).map_err(|e| e.to_string())?;
    let difficulty = Difficulty::new().mods(mods);
    let attrs = difficulty.checked_calculate(&converted).map_err(|e| e.to_string())?;
    let map_attrs = converted.attributes().difficulty(&difficulty).build();
    let mut value = match attrs {
        DifficultyAttributes::Taiko(a) => json!({"star_rating":a.stars,"max_combo":a.max_combo,
            "stamina_difficulty":a.stamina,"rhythm_difficulty":a.rhythm,"colour_difficulty":a.color,
            "reading_difficulty":a.reading,"mechanical_difficulty":a.mechanical_difficulty,
            "consistency_factor":a.consistency_factor,"mono_stamina_factor":a.mono_stamina_factor,
            "great_hit_window":a.great_hit_window,"ok_hit_window":a.ok_hit_window,"is_convert":a.is_convert}),
        DifficultyAttributes::Catch(a) => json!({"star_rating":a.stars,"max_combo":a.max_combo(),
            "fruit_count":a.n_fruits,"droplet_count":a.n_droplets,"tiny_droplet_count":a.n_tiny_droplets,
            "time_preempt":a.preempt,"is_convert":a.is_convert}),
        DifficultyAttributes::Mania(a) => json!({"star_rating":a.stars,"max_combo":a.max_combo,
            "object_count":a.n_objects,"hold_note_count":a.n_hold_notes,"is_convert":a.is_convert}),
        _ => return Err("Unexpected ruleset".into()),
    };
    value["ruleset_id"] = json!(mode);
    value["approach_rate"] = json!(map_attrs.ar());
    value["overall_difficulty"] = json!(map_attrs.od());
    value["circle_size"] = json!(map_attrs.cs());
    Ok(value)
}

fn standard(map: &Beatmap, request: &Value) -> Result<Value, String> {
    if map.mode != GameMode::Osu { return Err("A native non-standard map cannot be converted to osu!standard".into()); }
    map.check_suspicion().map_err(|e| e.to_string())?;
    let mods = configured_mods(request, 0)?;
    let entries = request.get("mods").and_then(Value::as_array);
    let flags = [("EZ",2),("TD",4),("HD",8),("HR",16),("DT",64),("NC",576),("HT",256),("DC",256),("FL",1024)];
    let mut bits = 0;
    let names: Vec<&str> = entries.into_iter().flatten().filter_map(|m| m.as_str().or_else(||m.get("acronym").and_then(Value::as_str))).collect();
    for (name, flag) in flags { if names.contains(&name) { bits |= flag; } }
    if names.iter().position(|m| *m=="HR") < names.iter().position(|m| *m=="EZ") { bits |= 1<<29; }
    let advanced = entries.into_iter().flatten().any(|m| m.get("settings").and_then(Value::as_object).is_some_and(|s| !s.is_empty()))
        || names.contains(&"DC") || names.contains(&"MR") || names.contains(&"DA");
    let difficulty = advanced.then(|| Difficulty::new().mods(mods));
    let a = calculate_v19_configured(map, bits, difficulty);
    Ok(json!({"star_rating":a.star_rating,"max_combo":a.max_combo,
        "aim_difficulty":a.aim_difficulty,"speed_difficulty":a.speed_difficulty,
        "reading_difficulty":a.reading_difficulty,"flashlight_difficulty":a.flashlight_difficulty,
        "speed_note_count":a.speed_note_count,"aim_difficult_slider_count":a.aim_difficult_slider_count,
        "slider_factor":a.slider_factor,"aim_difficult_strain_count":a.aim_difficult_strain_count,
        "speed_difficult_strain_count":a.speed_difficult_strain_count,"reading_difficult_note_count":a.reading_difficult_note_count,
        "aim_top_weighted_slider_factor":a.aim_top_weighted_slider_factor,"speed_top_weighted_slider_factor":a.speed_top_weighted_slider_factor,
        "hit_circle_count":a.hit_circle_count,"slider_count":a.slider_count,"spinner_count":a.spinner_count}))
}
