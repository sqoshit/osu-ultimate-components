(function (global) {
  "use strict";

  var runtimes = new Map();
  var IMAGE_KEYS = [
    "hitCircle", "hitCircleOverlay", "approachCircle", "sliderBall", "sliderBallNd", "sliderBallSpec",
    "sliderFollowCircle", "reverseArrow", "sliderScorePoint", "cursor",
    "cursorTrail", "sliderStartCircle", "sliderStartCircleOverlay",
    "sliderEndCircle", "sliderEndCircleOverlay", "followPoint",
    "spinnerBackground", "spinnerCircle", "spinnerApproachCircle", "spinnerMiddle",
    "spinnerMiddle2", "spinnerTop", "spinnerBottom", "spinnerGlow",
  ];

  function assetDescriptor(value) {
    if (!value) return null;
    if (typeof value === "string") return { url: value, pixelRatio: 1 };
    if (typeof value.url !== "string" || !value.url) return null;
    return {
      url: value.url,
      pixelRatio: Number(value.pixelRatio) === 2 ? 2 : 1,
    };
  }

  function decodeImage(descriptor) {
    return new Promise(function (resolve, reject) {
      var image = new Image();
      image.decoding = "async";
      image.onload = function () {
        var decoded = typeof image.decode === "function" ? image.decode() : Promise.resolve();
        decoded.then(function () { resolve(image); }, reject);
      };
      image.onerror = function () { reject(new Error("Failed to load skin image: " + descriptor.url)); };
      image.src = descriptor.url;
    });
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
    try {
      var result = context.decodeAudioData(bytes.slice(0));
      if (result && typeof result.then === "function") return result;
    } catch (_) {
      // Older Web Audio implementations use callbacks.
    }
    return new Promise(function (resolve, reject) {
      context.decodeAudioData(bytes.slice(0), resolve, reject);
    });
  }

  function createRuntime(manifest) {
    var images = Object.create(null);
    images.digits = new Array(10);
    var descriptors = Object.create(null);
    var ready = false;
    var loadPromise = null;
    var hitsoundPromises = typeof WeakMap === "function" ? new WeakMap() : null;
    var assets = manifest.assets || {};
    var suppliedConfig = Object.assign({ layeredHitSounds: true, allowSliderBallTint: false, version: "latest", useDefaultSliderBallLayers: !assets.sliderBall && !(assets.animations?.sliderBall?.length), spinnerStyle: assets.spinnerBackground || assets.spinnerCircle ? 1 : 2 }, manifest.config || {});
    if ((!Array.isArray(suppliedConfig.mania) || !suppliedConfig.mania.length) && !Object.keys(assets.modeImages || {}).some(key => /^mania-|^lighting/.test(key))) {
      suppliedConfig.mania = global.AristiaSkin && global.AristiaSkin.config && global.AristiaSkin.config.mania || [];
    }
    var config = Object.freeze(suppliedConfig);
    var warnings = [];
    var animationKeys = Object.create(null);
    var loadedAnimationKeys = Object.create(null);

    IMAGE_KEYS.forEach(function (key) {
      var descriptor = assetDescriptor(assets[key]);
      if (descriptor) descriptors[key] = descriptor;
    });
    Object.keys(assets.modeImages || {}).forEach(function (key) {
      var descriptor = assetDescriptor(assets.modeImages[key]);
      if (descriptor) descriptors[key] = descriptor;
    });
    Object.keys(assets.animations || {}).forEach(function (key) {
      var frames = assets.animations[key];
      if (!Array.isArray(frames)) return;
      animationKeys[key] = [];
      frames.forEach(function (value, index) {
        var descriptor = assetDescriptor(value), frameKey = key + "Frame" + index;
        if (descriptor) { descriptors[frameKey] = descriptor; animationKeys[key].push(frameKey); }
      });
    });
    (assets.digits || []).forEach(function (value, digit) {
      var descriptor = assetDescriptor(value);
      if (descriptor) descriptors["digit" + digit] = descriptor;
    });

    function load() {
      if (loadPromise) return loadPromise;
      // A partial legacy skin inherits ordinary gameplay sprites and digits
      // from the supplied default. Slider start/end overrides stay optional:
      // their absence must fall back to this skin's own hitcircle instead.
      var fallback = global.AristiaSkin;
      var fallbackReady = fallback && typeof fallback.load === "function"
        ? fallback.load().catch(function () { return null; }) : Promise.resolve(null);
      loadPromise = fallbackReady.then(function () {
        return Promise.all(Object.keys(descriptors).map(function (key) {
          return decodeImage(descriptors[key]).then(function (image) {
            return { key: key, image: image };
          }).catch(function (error) {
            warnings.push(error.message);
            return null;
          });
        }));
      }).then(function (loaded) {
        loaded.filter(Boolean).forEach(function (asset) {
          images[asset.key] = asset.image;
        });
        Object.keys(animationKeys).forEach(function (key) {
          loadedAnimationKeys[key] = animationKeys[key].filter(function (name) { return Boolean(images[name]); });
        });
        var fallbackImages = fallback && fallback.ready && fallback.ready()
          ? fallback.getImages() : {};
        var fallbackKeys = [
          "hitCircle", "hitCircleOverlay", "approachCircle", "sliderBall",
          "sliderFollowCircle", "reverseArrow", "sliderScorePoint", "cursor",
          "cursorTrail", "spinnerBackground", "spinnerCircle",
          "spinnerApproachCircle", "spinnerMiddle", "spinnerMiddle2", "spinnerTop", "spinnerBottom", "spinnerGlow",
        ].concat(Array.from({ length: 10 }, function (_, digit) { return "digit" + digit; }));
        // A custom animation is one complete group: never append default frames
        // to it or replace it with the default's static sprite.
        var modeGroup = function (key) { return key.replace(/(pippidon(?:idle|kiai|clear|fail))\d+$/, "$1").replace(/-\d+$/, ""); };
        var ownModeGroups = new Set(Object.keys(assets.modeImages || {}).filter(function (key) {
          return Boolean(images[key]);
        }).map(function (key) { return modeGroup(key); }));
        Object.keys(fallbackImages).filter(function (key) { return /^(taiko|pippidon|fruit-|mania-|lighting|catch-explosion|hit(?:0|50|100|300)(?:[gk]|-|$))/.test(key); }).forEach(function (key) {
          if (!ownModeGroups.has(modeGroup(key))) fallbackKeys.push(key);
        });
        fallbackKeys.forEach(function (key) {
          if (images[key] || !fallbackImages[key]) return;
          images[key] = fallbackImages[key];
          var url = /^digit\d$/.test(key)
            ? fallback.assetUrls.digits[Number(key.slice(-1))] : fallback.assetUrls[key];
          descriptors[key] = { url: url, pixelRatio: fallback.pixelRatios && fallback.pixelRatios[key] || 1 };
        });
        for (var digit = 0; digit < 10; digit += 1) images.digits[digit] = images["digit" + digit];
        ready = Boolean(images.hitCircle);
        if (!ready) throw new Error("Skin hitcircle could not be decoded");
        return images;
      }).catch(function (error) {
        loadPromise = null;
        throw error;
      });
      return loadPromise;
    }

    function getFrame(key, elapsedMs, frameDelayMs) {
      var frames = loadedAnimationKeys[key];
      if (!frames?.length) return key;
      var rate = Number(config.animationFramerate);
      if (!Number.isFinite(rate) || rate <= 0) rate = frames.length;
      var delay = Number(frameDelayMs) > 0 ? Number(frameDelayMs) : 1000 / rate;
      var index = Math.floor(Math.max(0, Number(elapsedMs) || 0) / delay) % frames.length;
      return frames[index];
    }

    function logicalSize(key, radius, fallbackWidth, fallbackHeight) {
      var image = images[key];
      var descriptor = descriptors[key];
      var scale = Number(radius) / 64;
      if (!image || !descriptor || !Number.isFinite(scale)) {
        return { width: fallbackWidth, height: fallbackHeight };
      }
      return {
        width: image.naturalWidth / descriptor.pixelRatio * scale,
        height: image.naturalHeight / descriptor.pixelRatio * scale,
      };
    }

    function layoutDigits(value, radius) {
      var text = String(value);
      if (!/^\d+$/.test(text)) throw new TypeError("Combo value must contain digits only");
      // Legacy osu! fonts use a 0.8 scale independently of sprite density.
      var scale = Number(radius) / 64 * 0.8;
      if (!Number.isFinite(scale) || scale <= 0) throw new RangeError("Invalid circle radius");
      var overlap = Number(config.hitCircleOverlap) || 0;
      var glyphs = Array.from(text, function (character) {
        var digit = Number(character);
        var image = images["digit" + digit];
        var descriptor = descriptors["digit" + digit];
        if (!image || !descriptor) throw new Error("Skin digit is missing: " + digit);
        return {
          digit: digit,
          image: "digit" + digit,
          width: image.naturalWidth / descriptor.pixelRatio * scale,
          height: image.naturalHeight / descriptor.pixelRatio * scale,
          nativeWidth: image.naturalWidth / descriptor.pixelRatio,
        };
      });
      var advances = glyphs.map(function (glyph, index) {
        return index === glyphs.length - 1 ? glyph.width : Math.max(1, (glyph.nativeWidth - overlap) * scale);
      });
      var total = advances.reduce(function (sum, width) { return sum + width; }, 0);
      var cursor = -total / 2;
      glyphs.forEach(function (glyph, index) {
        glyph.offsetX = cursor + glyph.width / 2;
        glyph.offsetY = 0;
        glyph.anchorX = 0.5;
        glyph.anchorY = 0.5;
        cursor += advances[index];
      });
      return { width: total, digits: glyphs };
    }

    function loadHitsounds(context) {
      if (!context || typeof context.decodeAudioData !== "function") return Promise.resolve(null);
      if (hitsoundPromises && hitsoundPromises.has(context)) return hitsoundPromises.get(context);
      var urls = assets.hitsounds || {};
      var promise = Promise.all(Object.keys(urls).map(function (key) {
        return fetch(urls[key]).then(function (response) {
          if (!response.ok) throw new Error("Failed to load skin hitsound: " + urls[key]);
          return response.arrayBuffer();
        }).then(function (bytes) {
          return decodeAudio(context, bytes);
        }).then(function (buffer) {
          return { key: key, buffer: buffer };
        }).catch(function (error) {
          warnings.push(error.message);
          return null;
        });
      })).then(function (loaded) {
        var buffers = Object.create(null);
        loaded.filter(Boolean).forEach(function (asset) { buffers[asset.key] = asset.buffer; });
        return buffers;
      });
      if (hitsoundPromises) hitsoundPromises.set(context, promise);
      return promise;
    }

    return Object.freeze({
      id: manifest.id,
      manifest: manifest,
      images: images,
      config: config,
      warnings: warnings,
      load: load,
      ready: function () { return ready; },
      getImages: function () { return images; },
      layoutDigits: layoutDigits,
      logicalSize: logicalSize,
      getFrame: getFrame,
      loadHitsounds: loadHitsounds,
    });
  }

  function get(manifest) {
    if (!manifest || typeof manifest.id !== "string") throw new TypeError("Invalid skin manifest");
    if (!runtimes.has(manifest.id)) runtimes.set(manifest.id, createRuntime(manifest));
    return runtimes.get(manifest.id);
  }

  function release(id) { return runtimes.delete(String(id)); }

  var api = Object.freeze({ get: get, release: release });
  global.ImportedSkinLoader = api;
  if (typeof module === "object" && module && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
