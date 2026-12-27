# Osu! Ultimate • PP Engine v19 and Match Cost

[Official website](https://viptob.pp.ua/) · [Chrome Web Store](https://chromewebstore.google.com/detail/osu-ultimate/pngnebjanagicnnjdggndebbmjmoopci) · [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/vip-osu-styler/)

This repository contains two components extracted for standalone use from Osu! Ultimate 3.6.6. The PP engine is a new implementation for compatibility testing. It is not yet deployed to the store versions. Both calculator layouts, account features and backend services stay outside this repository.

## Run locally

Run `node test.mjs` from the root with Node.js 22 or later. No package install or external network calls are needed. The suite checks four modes, stable scoring, custom rates, full combo estimates, browser and worker exports, Match Cost and a 60-circle replay through the bundled WASM.

## JavaScript calculator

Load features/calculator/pp-calculator.js as a classic browser script or worker dependency to expose globalThis.PpCalc. The same file supports CommonJS.

    const pp = require('./features/calculator/pp-calculator.js');
    const score = {
      ruleset_id: 3, beatmap: {max_combo: 1000}, max_combo: 900,
      statistics: {perfect: 800, great: 195, miss: 5},
      accuracy: 0.995, mods: [], pp_system: 'live-v19'
    };
    const attributes = {star_rating: 5, max_combo: 1000};
    console.log(pp.computeIfFc(score, attributes));

Use ruleset IDs 0, 1, 2 and 3 for osu!, taiko, catch and mania. Pass matching map attributes and mod settings. Accuracy is a fraction. Use buildScore(score, attributes) for calculator.pp, calculator_fc.pp, calculator_ss.pp and fc_statistics. Supply maximum_statistics when asking for SS. See test.mjs for worked inputs. This interface covers the calls made by the 3.6.6 extension. Internal classes and unused heuristic helpers from the previous calculator are not exported.

## Extension integration

In a private copy of the extension, replace only features/calculator/pp-calculator.js after checking for concurrent edits. Keep both UI layouts, extension manifest, style sheets and worker scripts unchanged. The manifest here is only a standalone Match Cost demonstration. Do not copy it over the full extension. Keep the license and attribution files with redistributions.

## Comparison

Run `node compare.mjs PATH_TO_TRUSTED_3.6.6_CALCULATOR DIRECTORY_OF_OSU_FILES 268` to compare with a locally held baseline. This executes the reference script, so only supply trusted code. No baseline or beatmaps are distributed. Checks use synthetic hits and mods, not actual player scores.

A local run with 268 map files produced 62,042 matching score cases within 0.001 PP and 298 differences at a difficulty midpoint. The prior interpolation returned an undefined value at exactly 5. All 298 matched after adding only that midpoint to an in-memory baseline. The difficulty worker skipped 62 map, mode and mod combinations. These comparisons cover live and legacy paths, not official server parity.

## Live difficulty and replay

Send {type:"calculate", requestId:"1", osuFile, ruleset:0, mods:[]} to vendor/live-v19/live-v19-worker.js after its ready message. The result contains difficulty attributes. Use the iframe host only in a trusted local environment. In a browser module worker, import standardResult from live/standard.mjs and call standardResult({osuSource, score}, true) with cumulative hit counts for live osu!standard or pass false for final and FC results. Variable-rate mods AS, WU and WD are unsupported.

The precompiled calculator.wasm comes from 3.6.6 with local build paths masked. To rebuild, run `cargo build --locked --release --target wasm32-unknown-unknown` from calculator-v19 with the pinned Rust toolchain. Copy target/wasm32-unknown-unknown/release/vip_live_v19.wasm to vendor/live-v19/calculator.wasm. Historical validation in UPSTREAM.json concerns the original port.

## Match Cost

Load this folder as an unpacked Chrome extension and open an osu! match page directly. Refresh after in-site navigation. Disable the full extension while testing to avoid duplicate panels. Match history comes from osu! and selections use local extension storage.

For Node use `require('./features/match-cost/match-cost-core.js').calculate(games, new Set(['123']), 1.5)`. Supply raw match games, selected game IDs as strings and the EZ multiplier. Player cost is twice the sum of score-to-mean ratios divided by comparable plays plus two.

## License

MIT for original contributions by Osu! Ultimate contributors. See LICENSE and NOTICE.md for provenance and third-party terms.
