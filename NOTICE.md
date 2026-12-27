# Attribution and scope

Copyright (c) 2026 Osu! Ultimate contributors

The MIT grant in LICENSE covers original contributions in this repository. It does not extend to the full browser extension, its designs, brand, backend or other unbundled material.

The JS engine implements the scoring relationships and extension-facing API of the previous Osu! Ultimate calculator with a new functional implementation. The earlier file was inspected for behavior and used as the numerical reference. Its header credited darkchii/score-inspector-extension (2025-11-28) for parts of that earlier implementation. The reference file is not bundled. This is a compatibility rewrite, not a clean-room claim.

The v19 calculations follow ppy/osu commit b11b274d1cb5c22eabe9dba5df14fa1e4ecc4e6d. The Rust difficulty code includes a modified rosu-pp at 27a67242cad155a2767f5a25a423ca4ec3e3c274. Retain the following notices with those components.

- vendor/live-v19/ppy-osu-LICENCE
- vendor/live-v19/rosu-pp-LICENSE
- calculator-v19/rosu-pp/LICENSE
- vendor/live-v19/THIRD-PARTY-NOTICES.txt

Match Cost implements the osuplus match-cost formula. This package is independent of the osu! team.
