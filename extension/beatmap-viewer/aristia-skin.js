(function (global) {
  "use strict";

  var BASE_URL = "./assets/skins/orbit";
  var DIGIT_WIDTH = 41;
  var DIGIT_HEIGHT = 60;
  var HIT_CIRCLE_OVERLAP = 6;
  var REFERENCE_CIRCLE_DIAMETER = 128;
  // osu!stable uses a blanket 0.8 scale for legacy hit-circle fonts.
  var DIGIT_SCALE = 0.8;

  var digitUrls = Object.freeze(Array.from({ length: 10 }, function (_, digit) {
    return BASE_URL + "/default-" + digit + ".svg";
  }));

  var hitsoundUrls = Object.freeze({
    "combobreak": BASE_URL + "/audio/combobreak.wav",
    "normal-hitnormal": BASE_URL + "/audio/normal-hitnormal.wav",
    "normal-hitwhistle": BASE_URL + "/audio/normal-hitwhistle.wav",
    "normal-hitfinish": BASE_URL + "/audio/normal-hitfinish.wav",
    "normal-hitclap": BASE_URL + "/audio/normal-hitclap.wav",
    "soft-hitnormal": BASE_URL + "/audio/soft-hitnormal.wav",
    "soft-hitwhistle": BASE_URL + "/audio/soft-hitwhistle.wav",
    "soft-hitfinish": BASE_URL + "/audio/soft-hitfinish.wav",
    "soft-hitclap": BASE_URL + "/audio/soft-hitclap.wav",
    "drum-hitnormal": BASE_URL + "/audio/drum-hitnormal.wav",
    "drum-hitwhistle": BASE_URL + "/audio/drum-hitwhistle.wav",
    "drum-hitfinish": BASE_URL + "/audio/drum-hitfinish.wav",
    "drum-hitclap": BASE_URL + "/audio/drum-hitclap.wav",
    "normal-slidertick": BASE_URL + "/audio/normal-slidertick.wav",
    "soft-slidertick": BASE_URL + "/audio/soft-slidertick.wav",
    "drum-slidertick": BASE_URL + "/audio/drum-slidertick.wav",
    "normal-sliderslide": BASE_URL + "/audio/normal-sliderslide.wav",
    "soft-sliderslide": BASE_URL + "/audio/soft-sliderslide.wav",
    "drum-sliderslide": BASE_URL + "/audio/drum-sliderslide.wav",
    "normal-sliderwhistle": BASE_URL + "/audio/normal-sliderwhistle.wav",
    "soft-sliderwhistle": BASE_URL + "/audio/soft-sliderwhistle.wav",
    "drum-sliderwhistle": BASE_URL + "/audio/drum-sliderwhistle.wav",

  });

  var modeAssetFiles = Object.freeze({
  "hit0": "hit0.svg",
  "hit100": "hit100.svg",
  "hit100k": "hit100k.svg",
  "hit300-0": "hit300-0.svg",
  "hit300-1": "hit300-1.svg",
  "hit300": "hit300@2x.svg",
  "hit300g-0": "hit300g-0.svg",
  "hit300g-1": "hit300g-1.svg",
  "hit300g": "hit300g@2x.svg",
  "hit300k-0": "hit300k-0.svg",
  "hit300k-1": "hit300k-1.svg",
  "hit300k": "hit300k@2x.svg",
  "hit50": "hit50.svg",
  "hit50k": "hit50k.svg",
  "fruit-apple": "fruit-apple@2x.svg",
  "fruit-apple-overlay": "fruit-apple-overlay@2x.svg",
  "fruit-bananas": "fruit-bananas@2x.svg",
  "fruit-bananas-overlay": "fruit-bananas-overlay@2x.svg",
  "fruit-catcher-fail": "fruit-catcher-fail@2x.svg",
  "fruit-catcher-idle": "fruit-catcher-idle@2x.svg",
  "fruit-catcher-kiai": "fruit-catcher-kiai@2x.svg",
  "fruit-drop": "fruit-drop@2x.svg",
  "fruit-drop-overlay": "fruit-drop-overlay@2x.svg",
  "fruit-grapes": "fruit-grapes@2x.svg",
  "fruit-grapes-overlay": "fruit-grapes-overlay@2x.svg",
  "fruit-orange": "fruit-orange@2x.svg",
  "fruit-orange-overlay": "fruit-orange-overlay@2x.svg",
  "fruit-pear": "fruit-pear@2x.svg",
  "fruit-pear-overlay": "fruit-pear-overlay@2x.svg",
  "lighting": "lighting.svg",
  "lightingl-0": "lightingL-0.svg",
  "lightingl-1": "lightingL-1.svg",
  "lightingl-10": "lightingL-10.svg",
  "lightingl-11": "lightingL-11.svg",
  "lightingl-2": "lightingL-2.svg",
  "lightingl-3": "lightingL-3.svg",
  "lightingl-4": "lightingL-4.svg",
  "lightingl-5": "lightingL-5.svg",
  "lightingl-6": "lightingL-6.svg",
  "lightingl-7": "lightingL-7.svg",
  "lightingl-8": "lightingL-8.svg",
  "lightingl-9": "lightingL-9.svg",
  "lightingn-0": "lightingN-0.svg",
  "lightingn-1": "lightingN-1.svg",
  "lightingn-10": "lightingN-10.svg",
  "lightingn-11": "lightingN-11.svg",
  "lightingn-2": "lightingN-2.svg",
  "lightingn-3": "lightingN-3.svg",
  "lightingn-4": "lightingN-4.svg",
  "lightingn-5": "lightingN-5.svg",
  "lightingn-6": "lightingN-6.svg",
  "lightingn-7": "lightingN-7.svg",
  "lightingn-8": "lightingN-8.svg",
  "lightingn-9": "lightingN-9.svg",
  "mania-hit0": "mania-hit0@2x.svg",
  "mania-hit100": "mania-hit100@2x.svg",
  "mania-hit200": "mania-hit200@2x.svg",
  "mania-hit300": "mania-hit300@2x.svg",
  "mania-hit300g-0": "mania-hit300g-0@2x.svg",
  "mania-hit300g-1": "mania-hit300g-1@2x.svg",
  "mania-hit300g-2": "mania-hit300g-2@2x.svg",
  "mania-hit50": "mania-hit50@2x.svg",
  "mania-key1": "mania-key1.svg",
  "mania-key1d": "mania-key1D.svg",
  "mania-key2": "mania-key2.svg",
  "mania-key2d": "mania-key2D.svg",
  "mania-keys": "mania-keyS.svg",
  "mania-keysd": "mania-keySD.svg",
  "mania-keyturn": "mania-keyTURN.svg",
  "mania-keyturnd": "mania-keyTURND.svg",
  "mania-note1": "mania-note1.svg",
  "mania-note1h": "mania-note1H.svg",
  "mania-note1l": "mania-note1L.svg",
  "mania-note2": "mania-note2.svg",
  "mania-note2h": "mania-note2H.svg",
  "mania-note2l": "mania-note2L.svg",
  "mania-notes": "mania-noteS.svg",
  "mania-notesh": "mania-noteSH.svg",
  "mania-notesl": "mania-noteSL.svg",
  "mania-stage-bottom": "mania-stage-bottom@2x.svg",
  "mania-stage-hint": "mania-stage-hint.svg",
  "mania-stage-left": "mania-stage-left.svg",
  "mania-stage-light": "mania-stage-light.svg",
  "mania-stage-right": "mania-stage-right.svg",
  "taiko-bar-left": "Taiko-bar-left.svg",
  "taiko-bar-right": "taiko-bar-right.svg",
  "taiko-bar-right-glow": "taiko-bar-right-glow.svg",
  "taiko-drum-inner": "taiko-drum-inner@2x.svg",
  "taiko-drum-outer": "taiko-drum-outer@2x.svg",
  "taiko-hit0": "taiko-hit0@2x.svg",
  "taiko-hit100": "taiko-hit100@2x.svg",
  "taiko-hit100k": "taiko-hit100k@2x.svg",
  "taiko-hit300": "taiko-hit300@2x.svg",
  "taiko-hit300g": "taiko-hit300g@2x.svg",
  "taiko-hit300k": "taiko-hit300k@2x.svg",
  "taiko-hit50": "taiko-hit50.svg",
  "taiko-hit50k": "taiko-hit50k.svg",
  "taiko-roll-end": "taiko-roll-end@2x.svg",
  "taiko-roll-middle": "taiko-roll-middle@2x.svg",
  "taiko-slider": "taiko-Slider@2x.svg",
  "taiko-slider-fail": "taiko-Slider-fail@2x.svg",
  "taikobigcircle": "taikobigcircle@2x.svg",
  "taikobigcircleoverlay": "taikobigcircleoverlay@2x.svg",
  "taikohitcircle": "taikohitcircle@2x.svg",
  "taikohitcircleoverlay": "taikohitcircleoverlay@2x.svg"
});
  var modePixelRatios = Object.freeze({
  "hit0": 1,
  "hit100": 1,
  "hit100k": 1,
  "hit300-0": 1,
  "hit300-1": 1,
  "hit300": 2,
  "hit300g-0": 1,
  "hit300g-1": 1,
  "hit300g": 2,
  "hit300k-0": 1,
  "hit300k-1": 1,
  "hit300k": 2,
  "hit50": 1,
  "hit50k": 1,
  "fruit-apple": 2,
  "fruit-apple-overlay": 2,
  "fruit-bananas": 2,
  "fruit-bananas-overlay": 2,
  "fruit-catcher-fail": 2,
  "fruit-catcher-idle": 2,
  "fruit-catcher-kiai": 2,
  "fruit-drop": 2,
  "fruit-drop-overlay": 2,
  "fruit-grapes": 2,
  "fruit-grapes-overlay": 2,
  "fruit-orange": 2,
  "fruit-orange-overlay": 2,
  "fruit-pear": 2,
  "fruit-pear-overlay": 2,
  "lighting": 1,
  "lightingl-0": 1,
  "lightingl-1": 1,
  "lightingl-10": 1,
  "lightingl-11": 1,
  "lightingl-2": 1,
  "lightingl-3": 1,
  "lightingl-4": 1,
  "lightingl-5": 1,
  "lightingl-6": 1,
  "lightingl-7": 1,
  "lightingl-8": 1,
  "lightingl-9": 1,
  "lightingn-0": 1,
  "lightingn-1": 1,
  "lightingn-10": 1,
  "lightingn-11": 1,
  "lightingn-2": 1,
  "lightingn-3": 1,
  "lightingn-4": 1,
  "lightingn-5": 1,
  "lightingn-6": 1,
  "lightingn-7": 1,
  "lightingn-8": 1,
  "lightingn-9": 1,
  "mania-hit0": 2,
  "mania-hit100": 2,
  "mania-hit200": 2,
  "mania-hit300": 2,
  "mania-hit300g-0": 2,
  "mania-hit300g-1": 2,
  "mania-hit300g-2": 2,
  "mania-hit50": 2,
  "mania-key1": 1,
  "mania-key1d": 1,
  "mania-key2": 1,
  "mania-key2d": 1,
  "mania-keys": 1,
  "mania-keysd": 1,
  "mania-keyturn": 1,
  "mania-keyturnd": 1,
  "mania-note1": 1,
  "mania-note1h": 1,
  "mania-note1l": 1,
  "mania-note2": 1,
  "mania-note2h": 1,
  "mania-note2l": 1,
  "mania-notes": 1,
  "mania-notesh": 1,
  "mania-notesl": 1,
  "mania-stage-bottom": 2,
  "mania-stage-hint": 1,
  "mania-stage-left": 1,
  "mania-stage-light": 1,
  "mania-stage-right": 1,
  "taiko-bar-left": 1,
  "taiko-bar-right": 1,
  "taiko-bar-right-glow": 1,
  "taiko-drum-inner": 2,
  "taiko-drum-outer": 2,
  "taiko-hit0": 2,
  "taiko-hit100": 2,
  "taiko-hit100k": 2,
  "taiko-hit300": 2,
  "taiko-hit300g": 2,
  "taiko-hit300k": 2,
  "taiko-hit50": 1,
  "taiko-hit50k": 1,
  "taiko-roll-end": 2,
  "taiko-roll-middle": 2,
  "taiko-slider": 2,
  "taiko-slider-fail": 2,
  "taikobigcircle": 2,
  "taikobigcircleoverlay": 2,
  "taikohitcircle": 2,
  "taikohitcircleoverlay": 2
});
  var maniaConfigurations = Object.freeze([
  {
    "keys": 4,
    "columnstart": 340,
    "hitposition": 400,
    "specialstyle": 0,
    "upsidedown": 0,
    "judgementline": 0,
    "scoreposition": 300,
    "comboposition": 275,
    "lightframepersecond": 24,
    "columnwidth": [
      45,
      45,
      45,
      45
    ],
    "columnlinewidth": [
      0,
      0,
      0,
      0,
      0
    ],
    "barlineheight": 0,
    "colourlight1": [
      102,
      205,
      107,
      175
    ],
    "colourlight2": [
      69,
      188,
      250,
      175
    ],
    "colourlight3": [
      69,
      188,
      250,
      175
    ],
    "colourlight4": [
      102,
      205,
      107,
      175
    ],
    "colour1": [
      0,
      0,
      0,
      240
    ],
    "colour2": [
      0,
      0,
      0,
      240
    ],
    "colour3": [
      0,
      0,
      0,
      240
    ],
    "colour4": [
      0,
      0,
      0,
      240
    ],
    "colourhold": [
      255,
      230,
      0,
      255
    ]
  },
  {
    "keys": 5,
    "columnstart": 336,
    "hitposition": 400,
    "specialstyle": 0,
    "upsidedown": 0,
    "judgementline": 0,
    "scoreposition": 300,
    "comboposition": 275,
    "lightframepersecond": 24,
    "columnwidth": [
      43,
      40,
      44,
      40,
      43
    ],
    "columnlinewidth": [
      0,
      0,
      0,
      0,
      0,
      0
    ],
    "barlineheight": 0,
    "colourlight1": [
      102,
      205,
      107,
      175
    ],
    "colourlight2": [
      69,
      188,
      250,
      175
    ],
    "colourlight3": [
      205,
      102,
      102,
      175
    ],
    "colourlight4": [
      69,
      188,
      250,
      175
    ],
    "colourlight5": [
      102,
      205,
      107,
      175
    ],
    "colour1": [
      0,
      0,
      0,
      240
    ],
    "colour2": [
      0,
      0,
      0,
      240
    ],
    "colour3": [
      0,
      0,
      0,
      240
    ],
    "colour4": [
      0,
      0,
      0,
      240
    ],
    "colour5": [
      0,
      0,
      0,
      240
    ],
    "colourhold": [
      255,
      230,
      0,
      255
    ],
    "keyimage2": "mania-keyS",
    "keyimage2d": "mania-keySD",
    "noteimage2": "mania-noteS",
    "noteimage2h": "mania-noteSH",
    "noteimage2l": "mania-noteSL"
  },
  {
    "keys": 6,
    "columnstart": 336,
    "hitposition": 400,
    "specialstyle": 0,
    "upsidedown": 0,
    "judgementline": 0,
    "scoreposition": 300,
    "comboposition": 275,
    "lightframepersecond": 24,
    "columnwidth": [
      38,
      35,
      38,
      35,
      38,
      35
    ],
    "columnlinewidth": [
      0,
      0,
      0,
      0,
      0,
      0,
      0
    ],
    "barlineheight": 0,
    "colourlight1": [
      102,
      205,
      107,
      175
    ],
    "colourlight2": [
      69,
      188,
      250,
      175
    ],
    "colourlight3": [
      102,
      205,
      107,
      175
    ],
    "colourlight4": [
      102,
      205,
      107,
      175
    ],
    "colourlight5": [
      69,
      188,
      250,
      175
    ],
    "colourlight6": [
      102,
      205,
      107,
      175
    ],
    "colour1": [
      0,
      0,
      0,
      240
    ],
    "colour2": [
      0,
      0,
      0,
      240
    ],
    "colour3": [
      0,
      0,
      0,
      240
    ],
    "colour4": [
      0,
      0,
      0,
      240
    ],
    "colour5": [
      0,
      0,
      0,
      240
    ],
    "colour6": [
      0,
      0,
      0,
      240
    ],
    "colourhold": [
      255,
      230,
      0,
      255
    ]
  },
  {
    "keys": 7,
    "columnstart": 336,
    "hitposition": 400,
    "scoreposition": 300,
    "comboposition": 275,
    "judgementline": 0,
    "lightframepersecond": 24,
    "columnwidth": [
      36,
      34,
      36,
      38,
      36,
      34,
      38
    ],
    "columnlinewidth": [
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0
    ],
    "barlineheight": 0,
    "colourlight1": [
      102,
      205,
      170,
      255
    ],
    "colourlight2": [
      69,
      188,
      250,
      175
    ],
    "colourlight3": [
      102,
      205,
      170,
      255
    ],
    "colourlight4": [
      205,
      102,
      102,
      175
    ],
    "colourlight5": [
      102,
      205,
      170,
      255
    ],
    "colourlight6": [
      69,
      188,
      250,
      175
    ],
    "colourlight7": [
      102,
      205,
      170,
      255
    ],
    "colour1": [
      0,
      0,
      0,
      240
    ],
    "colour2": [
      0,
      0,
      0,
      240
    ],
    "colour3": [
      0,
      0,
      0,
      240
    ],
    "colour4": [
      0,
      0,
      0,
      240
    ],
    "colour5": [
      0,
      0,
      0,
      240
    ],
    "colour6": [
      0,
      0,
      0,
      240
    ],
    "colour7": [
      0,
      0,
      0,
      240
    ],
    "colourhold": [
      255,
      230,
      0,
      255
    ]
  },
  {
    "keys": 8,
    "columnstart": 336,
    "barline": 0,
    "hitposition": 400,
    "specialstyle": 1,
    "upsidedown": 0,
    "judgementline": 0,
    "scoreposition": 300,
    "comboposition": 275,
    "lightframepersecond": 24,
    "columnwidth": [
      45,
      28,
      25,
      28,
      25,
      28,
      25,
      28
    ],
    "columnlinewidth": [
      0,
      2,
      2,
      2,
      2,
      2,
      2,
      2,
      0
    ],
    "barlineheight": 0,
    "colour1": [
      0,
      0,
      0,
      240
    ],
    "colour2": [
      24,
      24,
      24,
      240
    ],
    "colour3": [
      0,
      0,
      0,
      240
    ],
    "colour4": [
      24,
      24,
      24,
      240
    ],
    "colour5": [
      0,
      0,
      0,
      240
    ],
    "colour6": [
      24,
      24,
      24,
      240
    ],
    "colour7": [
      0,
      0,
      0,
      240
    ],
    "colour8": [
      24,
      24,
      24,
      240
    ],
    "colourlight1": [
      205,
      102,
      102,
      175
    ],
    "colourlight2": [
      102,
      205,
      107,
      175
    ],
    "colourlight3": [
      69,
      188,
      250,
      175
    ],
    "colourlight4": [
      102,
      205,
      107,
      175
    ],
    "colourlight5": [
      69,
      188,
      250,
      175
    ],
    "colourlight6": [
      102,
      205,
      107,
      175
    ],
    "colourlight7": [
      69,
      188,
      250,
      175
    ],
    "colourlight8": [
      102,
      205,
      107,
      175
    ],
    "colourhold": [
      255,
      230,
      0,
      255
    ],
    "colourcolumnline": [
      99,
      99,
      99,
      255
    ],
    "keyimage0": "Mania-keyT",
    "keyimage0d": "Mania-KeyTD"
  }
].map(function (section) { return Object.freeze(section); }));

  // Native client assets supply missing taiko mascot/glow groups.
  var clientAssetUrls = Object.freeze({
    "pippidonclear0": "./assets/taiko/pippidonclear0.png",
    "pippidonclear1": "./assets/taiko/pippidonclear1.png",
    "pippidonclear2": "./assets/taiko/pippidonclear2.png",
    "pippidonclear3": "./assets/taiko/pippidonclear3.png",
    "pippidonclear4": "./assets/taiko/pippidonclear4.png",
    "pippidonclear5": "./assets/taiko/pippidonclear5.png",
    "pippidonclear6": "./assets/taiko/pippidonclear6.png",
    "pippidonidle0": "./assets/taiko/pippidonidle0.png",
    "pippidonidle1": "./assets/taiko/pippidonidle1.png",
    "pippidonkiai0": "./assets/taiko/pippidonkiai0.png",
    "pippidonkiai1": "./assets/taiko/pippidonkiai1.png",
    "taiko-glow": "./assets/taiko/taiko-glow@2x.png",
  });
  var assetUrls = Object.freeze(Object.assign({
    "catch-explosion1": "./assets/catch/scoreboard-explosion-2@2x.png",
    "catch-explosion2": "./assets/catch/scoreboard-explosion-1@2x.png",
    hitCircle: BASE_URL + "/hitcircle.svg",
    hitCircleOverlay: BASE_URL + "/hitcircleoverlay.svg",
    approachCircle: BASE_URL + "/approachcircle.svg",
    sliderBall: BASE_URL + "/sliderb0@2x.svg",
    sliderBallFallback: BASE_URL + "/sliderb0.svg",
    sliderFollowCircle: BASE_URL + "/sliderfollowcircle@2x.svg",
    sliderFollowCircleFallback: BASE_URL + "/sliderfollowcircle.svg",
    sliderStartCircleOverlay: BASE_URL + "/sliderstartcircleoverlay.svg",
    // These transparent sprites intentionally suppress tails and follow points.
    sliderEndCircle: BASE_URL + "/sliderendcircle.svg",
    followPoint: BASE_URL + "/followpoint.svg",
    reverseArrow: BASE_URL + "/reversearrow.svg",
    sliderScorePoint: BASE_URL + "/sliderscorepoint.svg",
    cursor: BASE_URL + "/cursor.svg",
    cursorTrail: BASE_URL + "/cursortrail.svg",
    spinnerBackground: BASE_URL + "/spinner-background.svg",
    spinnerCircle: BASE_URL + "/spinner-circle.svg",
    spinnerApproachCircle: BASE_URL + "/spinner-approachcircle.svg",
    spinnerMiddle: BASE_URL + "/spinner-middle.svg",
    spinnerMiddle2: BASE_URL + "/spinner-middle2@2x.svg",
    spinnerTop: BASE_URL + "/spinner-top.svg",
    spinnerBottom: BASE_URL + "/spinner-bottom.svg",
    spinnerGlow: BASE_URL + "/spinner-glow.svg",
    digits: digitUrls,
    hitsounds: hitsoundUrls,
  }, clientAssetUrls, Object.fromEntries(Object.entries(modeAssetFiles).map(function (entry) { return [entry[0], BASE_URL + "/" + entry[1]]; }))));

  var pixelRatios = Object.freeze(Object.assign({ "taiko-glow": 2, "catch-explosion1": 2, "catch-explosion2": 2, sliderBall: 2, sliderFollowCircle: 2, spinnerMiddle2: 2 }, modePixelRatios));

  var comboColors = Object.freeze([
    "#1a74f2",
    "#a420f0",
    "#25b9ef",
    "#17d174",
    "#ff4bff",
  ]);

  var config = Object.freeze({
    id: "ultimate-orbit",
    mania: maniaConfigurations,
    animationFramerate: 60,
    name: "Ultimate Orbit",
    version: "2.4",
    hitCirclePrefix: "default",
    hitCircleOverlap: HIT_CIRCLE_OVERLAP,
    hitCircleOverlayAboveNumber: true,
    layeredHitSounds: true,
    digitWidth: DIGIT_WIDTH,
    digitHeight: DIGIT_HEIGHT,
    referenceCircleDiameter: REFERENCE_CIRCLE_DIAMETER,
    digitScale: DIGIT_SCALE,
    sliderBallFlip: true,
    cursorRotate: false,
    cursorTrailRotate: false,
    cursorExpand: false,
    cursorCentre: true,
    sliderStyle: 2,
    allowSliderBallTint: true,
    sliderBorder: "#bebebe",
    sliderTrackOverride: "#03030c",
    comboColors: comboColors,
  });

  // Keep this identity stable for the renderer's texture caches.
  var images = Object.create(null);
  var digitImages = new Array(10);
  Object.defineProperty(images, "digits", {
    configurable: false,
    enumerable: true,
    value: digitImages,
    writable: false,
  });

  var isReady = false;
  var loadPromise = null;
  var hitsoundPromises = typeof WeakMap === "function" ? new WeakMap() : null;

  function normaliseValue(value) {
    if (typeof value === "number") {
      if (!Number.isFinite(value) || value < 0) {
        throw new RangeError("Combo value must be a non-negative finite number");
      }
      return String(Math.floor(value));
    }

    var text = String(value);
    if (!/^\d+$/.test(text)) {
      throw new TypeError("Combo value must contain digits only");
    }
    return text;
  }

  /**
   * Lay out legacy hit-circle digits around a (0, 0) centre.
   * Skin pixels scale against osu!'s 128px reference hit-circle. Each next
   * digit advances by width - HitCircleOverlap and all visual bounds centre.
   */
  function layoutDigits(value, radius) {
    var text = normaliseValue(value);
    var numericRadius = Number(radius);
    if (!Number.isFinite(numericRadius) || numericRadius <= 0) {
      throw new RangeError("Circle radius must be a positive finite number");
    }

    var scale = numericRadius * 2 / REFERENCE_CIRCLE_DIAMETER * DIGIT_SCALE;
    var nativeAdvance = DIGIT_WIDTH - HIT_CIRCLE_OVERLAP;
    var nativeWidth = DIGIT_WIDTH + (text.length - 1) * nativeAdvance;
    var width = nativeWidth * scale;
    var height = DIGIT_HEIGHT * scale;
    var advance = nativeAdvance * scale;
    var cellWidth = DIGIT_WIDTH * scale;
    var left = -width / 2;

    var glyphs = Array.from(text, function (character, index) {
      var digit = Number(character);
      var x = left + cellWidth / 2 + index * advance;
      return Object.freeze({
        digit: digit,
        image: "digit" + digit,
        x: x,
        offsetX: x,
        y: 0,
        offsetY: 0,
        width: cellWidth,
        height: height,
        anchorX: 0.5,
        anchorY: 0.5,
      });
    });

    return Object.freeze({
      value: text,
      radius: numericRadius,
      scale: scale,
      width: width,
      height: height,
      nativeWidth: nativeWidth,
      nativeHeight: DIGIT_HEIGHT,
      advance: advance,
      nativeAdvance: nativeAdvance,
      left: left,
      right: width / 2,
      top: -height / 2,
      bottom: height / 2,
      digits: Object.freeze(glyphs),
    });
  }

  function logicalSize(key, radius, fallbackWidth, fallbackHeight) {
    var image = images[key];
    var scale = Number(radius) / 64;
    if (!image || !Number.isFinite(scale) || scale <= 0) {
      return { width: fallbackWidth, height: fallbackHeight };
    }
    var ratio = pixelRatios[key] || 1;
    return {
      width: image.naturalWidth / ratio * scale,
      height: image.naturalHeight / ratio * scale,
    };
  }

  function decodeImage(url) {
    return new Promise(function (resolve, reject) {
      if (typeof global.Image !== "function") {
        reject(new Error("AristiaSkin.load() requires the browser Image API"));
        return;
      }

      var image = new global.Image();
      var settled = false;
      function succeed() {
        if (settled) return;
        settled = true;
        resolve(image);
      }
      function fail(error) {
        if (settled) return;
        settled = true;
        reject(error instanceof Error ? error : new Error("Failed to load " + url));
      }

      image.decoding = "async";
      image.onload = function () {
        if (typeof image.decode !== "function") {
          succeed();
          return;
        }
        image.decode().then(succeed, fail);
      };
      image.onerror = function () {
        fail(new Error("Failed to load Orbit skin image: " + url));
      };
      image.src = url;
    });
  }

  function load() {
    if (loadPromise) return loadPromise;

    var namedKeys = [
      "catch-explosion1", "catch-explosion2", "hitCircle", "hitCircleOverlay", "approachCircle", "sliderBall",
      "sliderBallFallback", "sliderFollowCircle", "sliderFollowCircleFallback",
      "sliderStartCircleOverlay", "sliderEndCircle", "followPoint", "reverseArrow", "sliderScorePoint", "cursor",
      "cursorTrail", "spinnerBackground", "spinnerCircle", "spinnerApproachCircle",
      "spinnerMiddle", "spinnerMiddle2", "spinnerTop", "spinnerBottom", "spinnerGlow",
    ];
    namedKeys = namedKeys.concat(Object.keys(modeAssetFiles), Object.keys(clientAssetUrls));
    var tasks = namedKeys.map(function (key) {
      return decodeImage(assetUrls[key]).then(function (image) {
        return { key: key, image: image };
      });
    });

    digitUrls.forEach(function (url, digit) {
      tasks.push(decodeImage(url).then(function (image) {
        return { key: "digit" + digit, digit: digit, image: image };
      }));
    });

    loadPromise = Promise.all(tasks).then(function (loaded) {
      loaded.forEach(function (asset) {
        images[asset.key] = asset.image;
        if (typeof asset.digit === "number") digitImages[asset.digit] = asset.image;
      });
      isReady = true;
      return images;
    }).catch(function (error) {
      loadPromise = null;
      throw error;
    });
    return loadPromise;
  }

  function ready() {
    return isReady;
  }

  function getImages() {
    return images;
  }

  function decodeAudio(context, bytes) {
    // Empty legacy WAVs intentionally mute a layer. Web Audio rejects zero frames.
    var view = new DataView(bytes), data = new Uint8Array(bytes);
    var fourCC = function (offset) { return String.fromCharCode.apply(null, data.subarray(offset, offset + 4)); };
    if (bytes.byteLength >= 12 && fourCC(0) === "RIFF" && fourCC(8) === "WAVE") {
      var sampleRate = Number(context.sampleRate) || 44100;
      for (var offset = 12; offset + 8 <= bytes.byteLength;) {
        var tag = fourCC(offset), length = view.getUint32(offset + 4, true);
        if (tag === "fmt " && length >= 16 && offset + 24 <= bytes.byteLength) sampleRate = view.getUint32(offset + 12, true);
        if (tag === "data" && length === 0 && typeof context.createBuffer === "function") {
          return Promise.resolve(context.createBuffer(1, 1, Math.min(96000, Math.max(8000, sampleRate))));
        }
        if (length > bytes.byteLength - offset - 8) break;
        offset += 8 + length + (length & 1);
      }
    }
    var copy = bytes.slice(0);
    var result = context.decodeAudioData(copy);
    if (result && typeof result.then === "function") return result;
    return new Promise(function (resolve, reject) {
      context.decodeAudioData(bytes.slice(0), resolve, reject);
    });
  }

  function loadHitsounds(context) {
    if (!context || typeof context.decodeAudioData !== "function") {
      return Promise.reject(new TypeError("A Web Audio context is required to decode Orbit hitsounds"));
    }
    if (hitsoundPromises && hitsoundPromises.has(context)) return hitsoundPromises.get(context);

    var promise = Promise.all(Object.keys(hitsoundUrls).map(function (key) {
      var url = hitsoundUrls[key];
      return fetch(url).then(function (response) {
        if (!response.ok) throw new Error("Failed to load Orbit hitsound: " + url);
        return response.arrayBuffer();
      }).then(function (bytes) {
        return decodeAudio(context, bytes);
      }).then(function (buffer) {
        return { key: key, buffer: buffer };
      }).catch(function () { return null; });
    })).then(function (loaded) {
      var buffers = Object.create(null);
      loaded.filter(Boolean).forEach(function (asset) {
        buffers[asset.key] = asset.buffer;
      });
      return Object.freeze(buffers);
    });

    if (hitsoundPromises) hitsoundPromises.set(context, promise);
    return promise;
  }

  var api = Object.freeze({
    baseUrl: BASE_URL,
    assetUrls: assetUrls,
    pixelRatios: pixelRatios,
    comboColors: comboColors,
    config: config,
    load: load,
    ready: ready,
    getImages: getImages,
    loadHitsounds: loadHitsounds,
    layoutDigits: layoutDigits,
    logicalSize: logicalSize,
    getFrame: function (key) { return key; },
  });

  global.AristiaSkin = api;
  if (typeof module === "object" && module && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
