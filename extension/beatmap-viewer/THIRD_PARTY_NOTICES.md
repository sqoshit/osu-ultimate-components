# Third-party notices

## osu! / osu!framework

Parts of the beatmap behaviour implemented in `osu-gameplay.js` and
`ruleset-renderer.js` are JavaScript adaptations of algorithms documented
and implemented by the osu! project. They include standard circle-size scaling,
approach timing, slider paths and legacy stacking, plus native taiko, catch and
mania object interpretation, legacy slider-body gradient/alpha, spinner layers,
slider-ball frame timing and skin sprite sizing. Replay input policies adapt
`LegacyHitPolicy`, `StartTimeOrderedHitPolicy` and Classic slider-head input
blocking from the same project. This is an independent map viewer, not the official
osu! client. The extension copy contains these files under `beatmap-viewer/`.

- Source: https://github.com/ppy/osu
- Framework source: https://github.com/ppy/osu-framework
- Upstream licence: MIT

Copyright (c) 2026 ppy Pty Ltd <contact@ppy.sh>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

The MIT licence covers code, not osu!/ppy trademarks or all resources shipped
with the game. Beatmap media is read from user-selected archives rather than
shipped in the extension. The supplied default skin has separate asset
provenance as described below; it is not covered by the osu! code licence.

## rosu-pp-js

Local star-rating calculation uses `rosu-pp-js`, a WebAssembly binding
for the open-source `rosu-pp` difficulty and performance calculator.

- Source: https://github.com/MaxOhn/rosu-pp-js
- Upstream licence: MIT

Copyright (c) 2021 Max

The complete upstream MIT text is bundled at
`vendor/rosu_pp_js.LICENSE` in the standalone site and
`vendor/rosu_pp_js.LICENSE` in the extension.

## Ultimate Orbit

The open-source build generates its own default sprites and sounds. Legacy internal identifiers are retained for saved preferences. No Aristia skin assets are bundled.

## JSZip / pako (extension archive reader)

The packaged viewer uses the extension's existing `jszip.min.js` (JSZip 3.10.1)
to read `.osz` and `.osk` archives locally. The distribution header retains its
upstream attribution and licence notice.

- JSZip source: https://github.com/Stuk/jszip
- JSZip upstream licence: MIT or GPLv3 (this distribution uses the MIT option)
- Copyright (c) 2009–2016 Stuart Knightley
- pako source: https://github.com/nodeca/pako
- pako upstream licence: MIT

The MIT notice already retained in `jszip.min.js` applies to the bundled library;
it does not grant rights to third-party beatmaps, music or imported skins.

## Default legacy catch hit effects

The two unmodified scoreboard-explosion PNGs in assets/catch/ come from ppy/osu-resources, osu.Game.Resources/Skins/Legacy/. They are licensed under CC BY-NC 4.0, separately from the MIT game code. The upstream licence and SHA-256 inventory are included in that directory. Source: https://github.com/ppy/osu-resources. They supply the catch hit effects when the imported skin does not contain these client effects.


## Default legacy taiko mascot and Kiai glow

Unmodified Pippidon animation frames and taiko-glow PNG in assets/taiko/ come from ppy/osu-resources, osu.Game.Resources/Skins/Legacy/. They are licensed under CC BY-NC 4.0, separately from the MIT game code. The upstream licence, pinned source revision and SHA-256 inventory are included in that directory. Imported skins override each complete animation group; these client assets supply missing groups.

The taiko note-flight transforms, hit explosions, mascot states and drum animations in ruleset-renderer.js adapt the MIT game implementations from osu.Game.Rulesets.Taiko/Objects/Drawables/DrawableHit.cs, Skinning/Legacy/, and UI/TaikoMascotAnimation.cs in https://github.com/ppy/osu.

## LZMA-JS replay decoder

`vendor/lzma-d.js` from [LZMA-JS](https://github.com/LZMA-JS/LZMA-JS), commit `8f98fe85a1ef78ab6e9d26ab85ce338f50095a23`, MIT license in `vendor/LZMA-LICENCE.txt`. Original SHA-256: `5995a52fee48eb099976d754de8dda1d5d2b8f0400c2393faefacc4bbf7e6f7b`. Modified locally to enforce a 64 MiB output limit. Runs in a disposable local Worker; replay bytes are never uploaded by the UI.


## Score result artwork and font

Unmodified grade-A/B/C/D/S/SH/SS/SSH PNGs in `assets/results/` are osu!web score-page artwork, copyright ppy Pty Ltd, distributed as independent image assets with the upstream GNU AGPL v3 licence in `osu-web-LICENCE.txt`. Source: https://github.com/ppy/osu-web/tree/master/resources/images; downloaded from the official osu.ppy.sh asset URLs. No osu!web JavaScript or stylesheet is incorporated.

Inter Light is copyright The Inter Project Authors, SIL Open Font License 1.1, included in `Inter-LICENSE.txt`. Source: https://github.com/rsms/inter.

The reverse-arrow orientation follows the inward path tangent used by osu!lazer's `DrawableSliderRepeat.UpdateSnakingPosition`, including repeats at either end and mirrored playfields:
https://github.com/ppy/osu/blob/master/osu.Game.Rulesets.Osu/Objects/Drawables/DrawableSliderRepeat.cs

Follow-point placement and timing use [FollowPointConnection](https://github.com/ppy/osu/blob/master/osu.Game.Rulesets.Osu/Objects/Drawables/Connections/FollowPointConnection.cs) and [FollowPointLifetimeEntry](https://github.com/ppy/osu/blob/master/osu.Game.Rulesets.Osu/Objects/Drawables/Connections/FollowPointLifetimeEntry.cs) as references (ppy Pty Ltd, MIT). The viewer uses follow-point artwork supplied by the active skin.

The viewer's legacy storyboard support uses osu!lazer's [legacy decoder](https://github.com/ppy/osu/blob/master/osu.Game/Beatmaps/Formats/LegacyStoryboardDecoder.cs) and [storyboard layer model](https://github.com/ppy/osu/blob/master/osu.Game/Storyboards/Storyboard.cs) as references (ppy Pty Ltd, MIT). Map authors supply the script and media through their beatmap archives.

The unmodified `grade-small-*.svg` and `mod-*.svg` score-page icons are also independent osu!web image assets, copyright ppy Pty Ltd, GNU AGPL v3 (same included licence). Inter variable Roman in `Inter-roman.var.woff2` uses the included SIL Open Font License 1.1. The result uses Torus faces already served by the official host page at runtime; no Torus font files are distributed in this package.

## Live v19 replay performance calculator

The shared calculator in features/calculator/pp-calculator.js implements PP and IF FC. See repository NOTICE.md and vendor/live-v19/ for source provenance and runtime licenses. Other replay modes use rosu-pp-js.
