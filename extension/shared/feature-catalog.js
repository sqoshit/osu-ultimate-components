// Generated from build-config.json. Fixed local bundle allowlist.
globalThis.VipFeatureCatalog = Object.freeze({
  "inventory": {
    "files": [
      "features/inventory/inventory.js"
    ],
    "css": [
      "features/inventory/inventory.css"
    ]
  },
  "lobbyFinder": {
    "files": [
      "features/lobby-finder/lobby-finder.js"
    ],
    "css": [
      "features/lobby-finder/lobby-finder.css"
    ]
  },
  "homeClientStats": {
    "files": [
      "features/home-client-stats/home-online-graph.js",
      "features/home-client-stats/home-client-stats.js"
    ],
    "css": [
      "features/home-client-stats/home-client-stats.css"
    ]
  },
  "homeBeatmapStats": {
    "files": [
      "features/home-beatmap-stats/home-beatmap-stats.js"
    ],
    "css": [
      "features/home-beatmap-stats/home-beatmap-stats.css"
    ]
  },
  "chatMedia": {
    "files": [
      "shared/chat-media-policy.js",
      "features/chat-media/chat-media.js"
    ],
    "css": [
      "features/chat-media/chat-media.css"
    ]
  },
  "osuKai": {
    "files": [
      "features/osu-kai/osu-kai-core.js",
      "features/osu-kai/osu-kai.js"
    ],
    "css": [
      "features/osu-kai/osu-kai.css"
    ]
  },
  "osuGd": {
    "files": [
      "features/osu-gd/osu-gd.js"
    ],
    "css": [
      "features/osu-gd/osu-gd.css"
    ]
  },
  "matchCost": {
    "files": [
      "features/match-cost/match-cost-core.js",
      "features/match-cost/match-cost.js"
    ],
    "css": [
      "features/match-cost/match-cost.css"
    ]
  },
  "zip": {
    "files": [
      "vendor/jszip.min.js"
    ]
  },
  "importer": {
    "files": [
      "features/tournaments/refsheet-import.js"
    ],
    "dependencies": [
      "zip"
    ]
  },
  "tournaments": {
    "files": [
      "features/tournaments/tournament-core.js",
      "features/tournaments/tournament-stats.js",
      "features/tournaments/tournament.js"
    ],
    "css": [
      "features/tournaments/tournament.css"
    ]
  },
  "playerCompare": {
    "files": [
      "features/player-compare/player-compare.js"
    ]
  }
});
globalThis.VipContentScripts = Object.freeze([
  {
    "id": "vip-site-bridge",
    "matches": [
      "https://osu.ppy.sh/*"
    ],
    "world": "MAIN",
    "runAt": "document_start",
    "css": [
      "theme/early-theme.css"
    ],
    "js": [
      "content/bridges/oep-xhr-interceptor.js",
      "content/bridges/match-cost-bridge.js",
      "content/bridges/osu-kai-bridge.js",
      "content/bridges/vip-bmcard-bridge.js",
      "content/bridges/theme-navigation-bridge.js",
      "content/bridges/notification-bootstrap.js",
      "content/bridges/new-year-preview.js"
    ]
  },
  {
    "id": "vip-site-theme",
    "matches": [
      "https://osu.ppy.sh/*"
    ],
    "runAt": "document_start",
    "css": [
      "theme/theme-palette.css",
      "theme/halloween.css",
      "theme/new-year.css"
    ],
    "js": [
      "shared/settings-schema.js",
      "theme/ui-layout.js",
      "theme/theme-css.js",
      "theme/theme-runtime.js",
      "theme/halloween.js"
    ]
  },
  {
    "id": "vip-site-features",
    "matches": [
      "https://osu.ppy.sh/*"
    ],
    "runAt": "document_idle",
    "css": [
      "features/beatmap-cards/beatmap-cards.css",
      "features/beatmap-search/ranges.css",
      "features/profile/score-cards.css",
      "features/calculator/scorecard.css",
      "features/pagination/page-jump.css",
      "shared/settings/range.css"
    ],
    "js": [
      "shared/feature-catalog.js",
      "shared/feature-loader.js",
      "shared/lifecycle.js",
      "background/background-rules.js",
      "features/tournaments/tournament-launcher.js",
      "features/calculator/pp-calculator.js",
      "features/calculator/scorecard.js",
      "features/beatmap-search/ranges.js",
      "features/pagination/page-jump.js",
      "beatmap-viewer/osz-mirrors.js",
      "content/content.js",
      "content/beatmap-search-mode.js"
    ]
  }
]);
