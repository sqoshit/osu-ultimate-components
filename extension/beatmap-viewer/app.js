(() => {
  "use strict";
  const viewerFetch = (url, options) => window.VipViewerData.request(url, options);
  document.body.classList.toggle("is-embedded", new URLSearchParams(location.search).get("embed") === "1");
  const i18n = window.VipViewerI18n;
  const t = i18n.t;
  i18n.applyDocument(document);

  const $ = (selector) => document.querySelector(selector);
  const rules = window.OsuLazerRules;
  const rulesetViewer = window.VipRulesetViewer;
  let canvas = $("#playfield");
  const viewer = $("#dropZone");
  const audio = $("#music");
  const video = $("#beatmapVideo");
  const timeline = $("#timeline");
  const playButton = $("#playButton");
  const background = $("#background");
  const difficultyModes = [
    { name: "osu!", shape: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/>' },
    { name: "osu!taiko", shape: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18"/>' },
    { name: "osu!catch", shape: '<path d="M3 13a9 9 0 0 0 18 0Z"/><circle cx="7" cy="7" r="1"/><circle cx="12" cy="5" r="1"/><circle cx="17" cy="7" r="1"/>' },
    { name: "osu!mania", shape: '<path d="M5 7v10m5-13v16m4-16v16m5-13v10"/>' },
  ];

  const preferenceKey = "vipStylerSettings";
  const legacyPreferenceKey = "josuLiteSettings";

  const skinDefinitions = {
    aristia: {
      colors: ["#1a74f2", "#a420f0", "#25b9ef", "#17d174", "#ff4bff"],
      slider: "#03030c",
      sliderBorder: "#bebebe",
      circleFill: "rgba(3, 3, 12, .94)",
      circleBorder: "rgba(255, 255, 255, .98)",
      approach: "#ffffff",
      number: "#ffffff",
      useMapColors: false,
      spriteSkin: true,
    },
  };

  const saved = normalizePreferences(loadPreferences());
  const preferredSkinId = saved.skin;
  const skinCatalog = new Map([
    ["aristia", { id: "aristia", name: "Ultimate Orbit", author: "Osu! Ultimate contributors", builtin: true, sprite: true }],
  ]);
  const importedSkinRuntimes = new Map();
  const pendingSkinRuntimes = new Map();
  let skinSelectionGeneration = 0;
  const queryMods = new URLSearchParams(location.search).get("m")?.match(/HD|HR|DT|EZ/g);
  const initialMods = new Set(
    queryMods || saved.mods
  );
  if (initialMods.has("HR") && initialMods.has("EZ")) initialMods.delete("EZ");

  const state = {
    manifest: null,
    difficulty: null,
    chart: null,
    paused: true,
    currentTime: 0,
    duration: 1,
    clockTime: 0,
    previousFrameTime: performance.now(),
    frameIntervalMs: 1000 / 60,
    previousMapTime: 0,
    nextHitIndex: 0,
    hitsoundEvents: [],
    hasAudio: false,
    audioAvailable: false,
    pendingAudioSeek: null,
    videoAvailable: false,
    videoStartTime: 0,
    scrubbing: false,
    skin: skinDefinitions[saved.skin] ? saved.skin : "aristia",
    mods: initialMods,
    musicVolume: saved.musicVolume,
    hitsoundVolume: saved.hitsoundVolume,
    masterVolume: saved.masterVolume,
    audioOffsetMs: saved.audioOffsetMs,
    disableHitsounds: saved.disableHitsounds,
    cursorSize: saved.cursorSize,
    backgroundDim: saved.backgroundDim,
    backgroundBlur: saved.backgroundBlur,
    disableBeatmapSkin: saved.disableBeatmapSkin,
    grid: saved.grid,
    followPoints: saved.followPoints,
    storyboard: saved.storyboard,
    preservePitch: saved.preservePitch,
    maniaScrollSpeed: saved.maniaScrollSpeed ?? 24,
    noteLock: saved.noteLock,
    snakeIn: saved.snakeIn,
    snakeOut: saved.snakeOut,
    tintSliderBall: saved.tintSliderBall,
    hitAnim: saved.hitAnim,
    autoCursor: saved.autoCursor,
    showVideo: saved.showVideo,
    asyncLoading: saved.asyncLoading,
    antialiasing: saved.antialiasing,
    mirror: saved.mirror,
    rendererPreference: saved.rendererPreference,
    rendererBackend: null,
    frameLimit: saved.frameLimit,
    timingSubdivision: saved.timingSubdivision,
    timingZoom: 1,
    timingViewStartMs: 0,
    timingFollowPlayhead: true,
    replay: null,
    replaySpeed: 1,
    replayPp: null,
    replayFcPp: null,
    replayMapMaxCombo: null,
    replayFullCombo: null,
    pendingReplay: null,
    replayRuntime: null,
    replayPreviousMods: null,
    measuredFps: 0,
    renderTimeMs: 0,
    viewport: { width: 1, height: 1, dpr: 1, x: 0, y: 0, scale: 1 },
  };

  let disposed = false;
  let playbackStartGeneration = 0;
  let musicStartGeneration = 0;
  const activeAudioSources = new Set();
  const sliderLoops = new Map();
  let gpuRenderer = null;
  let storyboardRenderer = null, storyboardRefreshFrame = 0, storyboardLife = [], storyboardChart = null;
  let rendererGeneration = 0;
  let gpuRecoveryTimer = 0;
  let gpuRecoveryCount = 0;
  let beatmapWorker = null;
  let beatmapWorkerSequence = 0;
  const beatmapWorkerPending = new Map();
  let audioContext = null;
  let hitsoundBus = null;
  let musicBus = null;
  let audioTimeline = null;
  let songBuffer = null;
  let songBufferPromise = null;
  let songAudioUrl = null;
  let mediaMusicSource = null;
  let mediaMusicSession = null;
  let scheduledHitsoundCount = 0;
  let lateDroppedHitsounds = 0;
  let skinHitsounds = null;
  let skinHitsoundPromise = null;
  let skinHitsoundId = null;
  let mapHitsounds = null;
  let mapHitsoundPromise = null;
  let mapHitsoundId = null;
  let toastTimer = 0;
  let dragDepth = 0;
  let loadGeneration = 0;
  let activeLoadController = null;
  let loadingTimer = 0;
  let animationFrameId = 0;
  let scheduledFrameKind = "timeout";
  let fpsWindowStarted = performance.now();
  let fpsWindowFrames = 0;
  const frameIntervals = new Float64Array(180);
  let frameIntervalCount = 0, frameIntervalCursor = 0, lastMeasuredFrame = 0, frameP95Ms = 0, longFrameCount = 0;
  let nextRenderDeadline = 0;
  let lastTransportUiUpdate = 0;
  let timingPointer = null;
  let lastReplayButtonState = -1;
  let lastReplayProgressIndex = -1;
  let focusBeforeResult = null;
  let focusBeforeSettings = null;
  let aristiaLoadPromise = null;
  let rosuModulePromise = null;
  let starRatingGeneration = 0;
  let viewerDifficultyWorker = null;
  let viewerDifficultyRequestId = 0;
  const viewerDifficultyRequests = new Map();
  const starRatingCache = new Map();
  const sliderTickVisualEventCache = new WeakMap();

  const videoExportButton = $("#videoExportButton");
  const videoExport = window.VipVideoExport.create({
    button: videoExportButton,
    video,
    storyboardBack: $("#storyboardBackground"),
    storyboardFront: $("#storyboardOverlay"),
    replayHud: { combo: $("#replayCombo"), accuracy: $("#replayAccuracy") },
    getSource: videoExportSource,
    createAudioMix: createVideoAudioMix,
    async startPlayback(source, time, onStart) {
      if (!currentVideoSource(source)) return;
      pausePlayback();
      resizeCanvas();
      seekTo(time, false);
      await togglePlayback(onStart);
    },
    restorePlayback(source, restore) {
      if (!currentVideoSource(source)) return;
      pausePlayback();
      resizeCanvas();
      if (!restore) return;
      seekTo(source.time, false);
      if (source.playing && !document.hidden) void togglePlayback();
    },
  });

  initializeControls();
  initializeCustomSelects();
  resizeCanvas();
  const resizeObserver = new ResizeObserver(resizeCanvas);
  resizeObserver.observe(viewer);
  resizeObserver.observe($("#transport"));
  resizeObserver.observe($("#timingHud"));
  initializeRenderer(state.rendererPreference);
  ensureAristiaSkin();
  initializeSkinCatalog();

  function initializeControls() {
    $("#skinSelect").value = state.skin;
    $("#musicVolume").value = String(state.musicVolume);
    $("#hitsoundVolume").value = String(state.hitsoundVolume);
    $("#masterVolume").value = String(state.masterVolume);
    $("#playerMasterVolume").value = String(state.masterVolume);
    $("#playerMusicVolume").value = String(state.musicVolume);
    $("#playerEffectVolume").value = String(state.hitsoundVolume);
    $("#audioOffset").value = String(state.audioOffsetMs);
    $("#cursorSize").value = String(state.cursorSize);
    $("#backgroundDim").value = String(state.backgroundDim);
    $("#backgroundBlur").value = String(state.backgroundBlur);
    $("#storyboard").checked = state.storyboard;
    syncNoteLockControls();
    if ($("#maniaScrollSpeed")) $("#maniaScrollSpeed").value = String(state.maniaScrollSpeed);
    $("#mirrorSelect").value = state.mirror;
    $("#rendererSelect").value = state.rendererPreference;
    const frameLimitSelect = $("#frameLimitSelect");
    if (frameLimitSelect) frameLimitSelect.value = state.frameLimit;
    $("#timingSubdivisionSelect").value = String(state.timingSubdivision);
    syncPreferenceControls();
    syncAudioGains();
    updateBackgroundEffects();
    syncModControls();
    updateVolumeLabels();
    updateActiveMods();
    for (const input of document.querySelectorAll('.settings input[type="range"]')) {
      updateRangeVisual(input);
    }
    updatePlayState();
    canvas.dataset.frameLimit = state.frameLimit;

    $("#settingsButton").addEventListener("click", () => setSettings(true));
    $("#settingsClose").addEventListener("click", () => setSettings(false));
    $("#drawerOverlay").addEventListener("click", () => setSettings(false));

    $("#searchForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const source = $("#mapInput").value.trim();
      if (!source) {
        showToast("Введіть beatmap ID або osu! URL");
        return;
      }
      resolveAndLoad(source);
    });

    $("#demoHint").addEventListener("click", () => {
      $("#mapInput").value = "75";
      resolveAndLoad("75");
    });

    $("#fileInput").addEventListener("change", (event) => {
      const file = event.target.files?.[0];
      if (file) uploadAndLoad(file);
      event.target.value = "";
    });

    $("#replayFileInput").addEventListener("change", (event) => {
      const file = event.target.files?.[0];
      if (file) importReplayFile(file);
      event.target.value = "";
    });
    $("#replaySpeed").addEventListener("change", changeReplaySpeed);
    $("#replayResultOpen").addEventListener("click", showReplayResult);
    $("#replayResultClose").addEventListener("click", () => hideReplayResult());
    $("#replayResultSave").addEventListener("click", saveReplayResult);
    $("#replayResultAgain").addEventListener("click", () => { hideReplayResult(); seekTo(0, false); togglePlayback(); });
    $("#replayRemove").addEventListener("click", () => clearReplay(true));

    $("#difficultySelect").addEventListener("change", (event) => {
      if (event.target.value) loadDifficulty(event.target.value);
    });

    playButton.addEventListener("click", () => togglePlayback());
    $("#backButton").addEventListener("click", () => seekBy(-5000));
    $("#nextButton").addEventListener("click", () => seekBy(5000));

    timeline.addEventListener("pointerdown", () => { state.scrubbing = true; });
    window.addEventListener("pointerup", () => { state.scrubbing = false; });
    timeline.addEventListener("input", () => seekTo(Number(timeline.value), true));

    let deleteSkinButton = $("#deleteImportedSkin");
    if (!deleteSkinButton) {
      deleteSkinButton = document.createElement("button");
      deleteSkinButton.id = "deleteImportedSkin"; deleteSkinButton.type = "button";
      deleteSkinButton.className = "settings-action"; deleteSkinButton.textContent = "Delete imported skin"; deleteSkinButton.hidden = true;
      $("#skinSelect").closest("label").after(deleteSkinButton);
    }
    deleteSkinButton.addEventListener("click", deleteCurrentImportedSkin);

    $("#skinSearch").addEventListener("input", (event) => {
      renderSkinOptions(event.target.value);
    });
    $("#skinSelect").addEventListener("change", (event) => {
      if (event.target.value) selectSkin(event.target.value);
    });
    $("#skinFileInput").addEventListener("change", (event) => {
      const file = event.target.files?.[0];
      if (file) importSkinFile(file);
      event.target.value = "";
    });

    for (const input of document.querySelectorAll(".mod-card input")) {
      input.addEventListener("change", () => handleModChange(input));
    }

    $("#masterVolume").addEventListener("input", (event) => {
      state.masterVolume = clamp(Number(event.target.value), 0, 1);
      syncAudioGains();
      updateVolumeLabels();
      updateRangeVisual(event.target);
      persistPreferences();
    });

    $("#playerMasterVolume").addEventListener("input", (event) => {
      state.masterVolume = clamp(Number(event.target.value), 0, 1);
      $("#masterVolume").value = String(state.masterVolume);
      syncAudioGains();
      updateVolumeLabels();
      persistPreferences();
    });

    $("#musicVolume").addEventListener("input", (event) => {
      state.musicVolume = clamp(Number(event.target.value), 0, 1);
      syncAudioGains();
      updateVolumeLabels();
      updateRangeVisual(event.target);
      persistPreferences();
    });

    $("#hitsoundVolume").addEventListener("input", (event) => {
      state.hitsoundVolume = clamp(Number(event.target.value), 0, 1);
      syncAudioGains();
      updateVolumeLabels();
      updateRangeVisual(event.target);
      persistPreferences();
    });

    $("#audioOffset").addEventListener("input", (event) => {
      setAudioOffset(event.target.value);
    });
    $("#offsetMinus").addEventListener("click", () => nudgeAudioOffset(-1));
    $("#offsetPlus").addEventListener("click", () => nudgeAudioOffset(1));
    $("#offsetReset").addEventListener("click", () => setAudioOffset(0));
    for (const button of document.querySelectorAll("[data-offset-delta]")) {
      button.addEventListener("click", () => nudgeAudioOffset(Number(button.dataset.offsetDelta)));
    }
    for (const button of document.querySelectorAll("[data-offset-reset]")) {
      button.addEventListener("click", () => setAudioOffset(0));
    }

    frameLimitSelect?.addEventListener("change", (event) => {
      setFrameLimit(event.target.value);
    });
    $("#timingSubdivisionSelect").addEventListener("change", (event) => {
      const supported = new Set([1, 2, 3, 4, 6, 8, 12, 16]);
      state.timingSubdivision = supported.has(Number(event.target.value))
        ? Number(event.target.value)
        : 4;
      renderTimingSubdivisionGrid();
      updateTimingHud(state.currentTime);
      persistPreferences();
    });

    const timingTrack = $("#timingRailTrack");
    $("#timingZoomOut").addEventListener("click", () => setTimingZoom(state.timingZoom / 1.6, state.currentTime));
    $("#timingZoomIn").addEventListener("click", () => setTimingZoom(state.timingZoom * 1.6, state.currentTime));
    $("#timingZoomFit").addEventListener("click", () => setTimingZoom(1, 0));
    timingTrack.addEventListener("wheel", (event) => {
      event.preventDefault();
      if (!state.chart) return;
      if (event.shiftKey) {
        panTimingView(event.deltaY || event.deltaX);
        return;
      }
      const rect = timingTrack.getBoundingClientRect();
      const ratio = clamp((event.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
      const anchor = timingTimeFromRatio(ratio);
      setTimingZoom(state.timingZoom * Math.exp(-event.deltaY * 0.0022), anchor, ratio);
    }, { passive: false });
    timingTrack.addEventListener("contextmenu", (event) => event.preventDefault());
    timingTrack.addEventListener("pointerdown", (event) => {
      if (!state.chart) return;
      const mode = event.shiftKey || event.button === 1 || event.button === 2 ? "pan" : "seek";
      timingPointer = {
        id: event.pointerId,
        mode,
        startX: event.clientX,
        startViewStart: state.timingViewStartMs,
      };
      timingTrack.dataset.interaction = mode;
      timingTrack.setPointerCapture(event.pointerId);
      if (mode === "seek") {
        state.scrubbing = true;
        seekFromTimingPointer(event.clientX, true);
      }
    });
    timingTrack.addEventListener("pointermove", (event) => {
      if (!timingPointer || timingPointer.id !== event.pointerId) return;
      if (timingPointer.mode === "seek") {
        seekFromTimingPointer(event.clientX, true);
      } else {
        const width = Math.max(1, timingTrack.getBoundingClientRect().width);
        const deltaMs = -(event.clientX - timingPointer.startX) / width * timingVisibleDuration();
        setTimingViewStart(timingPointer.startViewStart + deltaMs, true);
      }
    });
    const finishTimingPointer = (event) => {
      if (!timingPointer || timingPointer.id !== event.pointerId) return;
      if (timingPointer.mode === "seek") seekFromTimingPointer(event.clientX, false);
      timingPointer = null;
      state.scrubbing = false;
      delete timingTrack.dataset.interaction;
    };
    timingTrack.addEventListener("pointerup", finishTimingPointer);
    timingTrack.addEventListener("pointercancel", finishTimingPointer);
    timingTrack.addEventListener("keydown", (event) => {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        seekBy((event.key === "ArrowLeft" ? -1 : 1) * Math.max(1, timingVisibleDuration() / 100));
      } else if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        setTimingZoom(state.timingZoom * 1.6, state.currentTime);
      } else if (event.key === "-") {
        event.preventDefault();
        setTimingZoom(state.timingZoom / 1.6, state.currentTime);
      }
    });

    $("#playerMusicVolume").addEventListener("input", (event) => {
      state.musicVolume = clamp(Number(event.target.value), 0, 1);
      $("#musicVolume").value = String(state.musicVolume);
      syncAudioGains();
      updateVolumeLabels();
      persistPreferences();
    });
    $("#playerEffectVolume").addEventListener("input", (event) => {
      state.hitsoundVolume = clamp(Number(event.target.value), 0, 1);
      $("#hitsoundVolume").value = String(state.hitsoundVolume);
      syncAudioGains();
      updateVolumeLabels();
      persistPreferences();
    });

    bindRangeSetting("cursorSize", "cursorSize", 0.1, 2, renderCurrentFrame);
    bindRangeSetting("backgroundDim", "backgroundDim", 0, 100, updateBackgroundEffects);
    bindRangeSetting("backgroundBlur", "backgroundBlur", 0, 100, updateBackgroundEffects);
    bindBooleanSetting("disableBeatmapSkin", "disableBeatmapSkin", renderCurrentFrame);
    bindBooleanSetting("grid", "grid", renderCurrentFrame);
    bindBooleanSetting("followPoints", "followPoints", renderCurrentFrame);
    bindBooleanSetting("storyboard", "storyboard", () => { updateStoryboardBackground(); renderCurrentFrame(); });
    bindBooleanSetting("preservePitch", "preservePitch", () => {
      audio.preservesPitch = musicPreservesPitch();
      if (!state.paused) { pausePlayback(); togglePlayback(); }
    });
    audio.preservesPitch = musicPreservesPitch();
    bindRangeSetting("maniaScrollSpeed", "maniaScrollSpeed", 1, 40, renderCurrentFrame);
    for (const input of document.querySelectorAll('[name="noteLock"]')) input.addEventListener("change", () => { if (input.checked) changeNoteLock(input.value); });
    bindBooleanSetting("snakeIn", "snakeIn", renderCurrentFrame);
    bindBooleanSetting("snakeOut", "snakeOut", renderCurrentFrame);
    bindBooleanSetting("tintSliderBall", "tintSliderBall", renderCurrentFrame);
    bindBooleanSetting("hitAnim", "hitAnim", renderCurrentFrame);
    bindBooleanSetting("autoCursor", "autoCursor", renderCurrentFrame);
    bindBooleanSetting("video", "showVideo", () => {
      if (state.showVideo && state.chart && !state.videoAvailable) {
        showToast("Ця мапа не містить фонового відео");
      }
      syncVideo(state.currentTime, !state.paused, true);
    });

    bindBooleanSetting("asyncLoading", "asyncLoading");
    bindBooleanSetting("antialiasing", "antialiasing", () => initializeRenderer(state.rendererPreference));

    bindBooleanSetting("disableHitsounds", "disableHitsounds", () => {
      syncAudioGains();
      canvas.dataset.mapHitsoundMode = state.disableHitsounds ? "skin-only" : "map-first";
      resetSoundScheduling();
    });

    $("#mirrorSelect").addEventListener("change", (event) => {
      state.mirror = event.target.value;
      persistPreferences();
    });
    $("#rendererSelect").addEventListener("change", (event) => {
      state.rendererPreference = event.target.value === "webgpu" ? "webgpu" : "webgl";
      persistPreferences();
      initializeRenderer(state.rendererPreference);
    });
    $("#reloadDefaultSkins").addEventListener("click", () => {
      selectSkin("aristia").then(() => showToast("Orbit default skin reloaded"));
    });

    audio.addEventListener("loadedmetadata", () => {
      if (!state.difficulty || !Number.isFinite(audio.duration)) return;
      // Map previews stop at the mapped/audio boundary. A replay retains its
      // captured clock so the final recorded frame can settle late judgements.
      const chartDuration = Math.max(1, Number(state.difficulty.durationMs || state.chart?.durationMs || 1));
      const audioDuration = Math.max(1, audio.duration * 1000);
      const lastObjectEnd = (state.chart?.hitObjects || []).reduce(
        (maximum, object) => Math.max(maximum, Number(object.endTime) || Number(object.time) || 0),
        0,
      );
      canvas.dataset.audioDurationMs = audioDuration.toFixed(3);
      canvas.dataset.chartDurationMs = chartDuration.toFixed(3);
      canvas.dataset.lastObjectEndMs = lastObjectEnd.toFixed(3);
      state.duration = playbackDuration(chartDuration, audioDuration);
      if (state.pendingAudioSeek !== null) {
        audio.currentTime = clamp(state.pendingAudioSeek / 1000, 0, audio.duration || 0);
        state.pendingAudioSeek = null;
      }
      updateTimelineBounds();
    });

    // Media time stretching can wait/seek independently of the graph. Cancel
    // its queued effects immediately; resume only when this session can play.
    for (const name of ["waiting", "stalled", "seeking", "pause"]) {
      audio.addEventListener(name, () => {
        if (audio.paused || audio.seeking || audio.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) holdMediaMusic();
      });
    }
    for (const name of ["playing", "seeked"]) audio.addEventListener(name, resumeMediaMusic);

    audio.addEventListener("ended", () => {
      mediaMusicSession = null;
      const mediaEnd = Number.isFinite(audio.duration) ? audio.duration * 1000 : state.currentTime;
      if (state.replay && mediaEnd < state.duration - 1) {
        state.hasAudio = false;
        if (!state.paused && musicPreservesPitch() && audioTimeline) {
          stopActiveAudio();
          audioTimeline.start({offsetMs:mediaEnd,rate:playbackRate(),startDelayMs:0});
          canvas.dataset.audioTransport="silent-webaudio";
        }
        if (!state.paused && !audioTimeline?.running) {
          state.currentTime = Math.max(state.currentTime, mediaEnd);
          state.clockTime = state.currentTime;
          state.previousFrameTime = performance.now();
          scheduleFrame();
        }
        return;
      }
      state.currentTime = clamp(mediaEnd, 0, state.duration);
      state.clockTime = state.currentTime;
      state.previousMapTime = displayedMapTime(state.currentTime, false);
      pausePlayback();
      updateTimeline(state.currentTime);
      render(displayedMapTime(state.currentTime, false));
      if (state.replay && !videoExport.open) showReplayResult();
    });
    audio.addEventListener("error", () => {
      if (songBuffer && !musicPreservesPitch()) return;
      if (!state.hasAudio && !state.audioAvailable) return;
      state.clockTime = state.currentTime;
      state.hasAudio = false;
      state.audioAvailable = false;
      mediaMusicSession = null;
      if (!state.paused && musicPreservesPitch() && audioTimeline) {
        stopActiveAudio();
        audioTimeline.start({offsetMs:state.currentTime,rate:playbackRate(),startDelayMs:0});
        canvas.dataset.audioTransport="silent-webaudio";
      }
      showToast("Аудіо не відкрилося — візуалізація працює без музики");
    });

    video.addEventListener("loadedmetadata", () => {
      syncVideo(state.currentTime, !state.paused, true);
    });
    video.addEventListener("error", () => {
      if (!state.videoAvailable) return;
      state.videoAvailable = false;
      video.hidden = true;
      if (state.showVideo) showToast("Фонове відео не відкрилося");
    });

    document.addEventListener("keydown", handleKeyboard);
    viewer.addEventListener("wheel", handleViewerWheel, { passive: false });
    installDropHandlers();

    const initialQuery = new URLSearchParams(location.search);
    if (initialQuery.get("settings") === "1") setSettings(true);
    if (initialQuery.get("replay") === "1") return;
    const queryBeatmap = initialQuery.get("b") || initialQuery.get("beatmapId");
    if (queryBeatmap && /^\d+$/.test(queryBeatmap)) {
      $("#mapInput").value = queryBeatmap;
      resolveAndLoad(queryBeatmap);
    } else {
      const querySet = initialQuery.get("setId");
      if (querySet && /^\d+$/.test(querySet)) {
        $("#mapInput").value = `s:${querySet}`;
        resolveAndLoad(`s:${querySet}`);
      }
    }
  }

  function bindBooleanSetting(id, key, onChange = null) {
    const input = $(`#${id}`);
    input.addEventListener("change", () => {
      state[key] = input.checked;
      if (onChange) onChange();
      persistPreferences();
    });
  }



  function setDifficultyModeMark(mark, mode, color) {
    const item = difficultyModes[Number(mode)] || difficultyModes[0];
    mark.dataset.mode = String(Number(mode) || 0);
    mark.setAttribute("aria-label", item.name);
    mark.title = item.name;
    mark.style.color = color || "#a5a1b5";
    mark.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">' + item.shape + '</svg>';
  }

  function initializeCustomSelects() {
    const selects = Array.from(document.querySelectorAll("select")).filter(select => !select.closest("dialog"));
    if (!selects.length) return;

    const popup = document.createElement("div");
    popup.id = "customSelectPopup";
    popup.className = "select-popover";
    popup.setAttribute("role", "listbox");
    popup.hidden = true;
    document.body.append(popup);

    const controls = new Map();
    let activeSelect = null;
    let activeIndex = -1;

    const optionEntries = (select) => Array.from(select.options)
      .filter((option) => !option.hidden)
      .map((option) => ({
        option,
        label: option.label || option.textContent || option.value,
      }));

    const syncControl = (select) => {
      const control = controls.get(select);
      if (!control) return;
      const selected = select.selectedOptions[0] || select.options[0];
      control.value.textContent = selected?.label || selected?.textContent || "Select";
      control.trigger.disabled = select.disabled;
      control.trigger.setAttribute("aria-disabled", String(select.disabled));
      control.trigger.title = selected?.label || selected?.textContent || "";
      if (select.id === "difficultySelect") {
        const mode = selected?.dataset.mode ?? state.chart?.mode ?? 0;
        setDifficultyModeMark($("#difficultyMode"), mode, selected?.dataset.starColor);
        control.trigger.setAttribute("aria-label", `${difficultyModes[Number(mode)]?.name || "osu!"} · ${control.trigger.title}`);
      }
      if (activeSelect === select) renderPopupOptions();
    };

    const positionPopup = () => {
      if (!activeSelect || popup.hidden) return;
      const control = controls.get(activeSelect);
      if (!control) return;
      const rect = (control.kind === "difficulty" ? control.trigger.parentElement : control.trigger)
        .getBoundingClientRect();
      const viewportMargin = 8;
      const gap = 7;
      const compact = control.compact;
      const minimumWidth = compact ? 112 : Math.max(180, rect.width);
      const width = Math.min(Math.max(rect.width, minimumWidth), window.innerWidth - viewportMargin * 2);
      popup.style.width = `${width}px`;
      popup.style.maxHeight = `${Math.max(96, window.innerHeight - viewportMargin * 2)}px`;
      popup.style.left = `${clamp(rect.left, viewportMargin, window.innerWidth - width - viewportMargin)}px`;
      popup.style.top = `${rect.bottom + gap}px`;

      const popupHeight = popup.getBoundingClientRect().height;
      const spaceBelow = window.innerHeight - rect.bottom - gap - viewportMargin;
      const spaceAbove = rect.top - gap - viewportMargin;
      if (popupHeight > spaceBelow && spaceAbove > spaceBelow) {
        popup.style.top = `${Math.max(viewportMargin, rect.top - gap - Math.min(popupHeight, spaceAbove))}px`;
        popup.style.maxHeight = `${Math.max(96, spaceAbove)}px`;
        popup.dataset.side = "top";
      } else {
        popup.style.maxHeight = `${Math.max(96, spaceBelow)}px`;
        popup.dataset.side = "bottom";
      }
    };

    const markActiveOption = () => {
      const items = Array.from(popup.querySelectorAll(".select-popover__option"));
      items.forEach((item, index) => {
        item.classList.toggle("is-active", index === activeIndex);
      });
      items[activeIndex]?.scrollIntoView({ block: "nearest" });
    };

    const commitOption = (index) => {
      if (!activeSelect) return;
      const entries = optionEntries(activeSelect);
      const entry = entries[index];
      if (!entry || entry.option.disabled) return;
      activeSelect.value = entry.option.value;
      activeSelect.dispatchEvent(new Event("input", { bubbles: true }));
      activeSelect.dispatchEvent(new Event("change", { bubbles: true }));
      closePopup(true);
    };

    const renderPopupOptions = () => {
      if (!activeSelect) return;
      const entries = optionEntries(activeSelect);
      const selectedIndex = Math.max(0, entries.findIndex(({ option }) => option.selected));
      const activeValue = popup.querySelector(".select-popover__option.is-active")?.dataset.value;
      const movedIndex = activeValue === undefined ? -1 : entries.findIndex(({ option }) => option.value === activeValue);
      if (movedIndex >= 0) activeIndex = movedIndex;
      activeIndex = clamp(activeIndex < 0 ? selectedIndex : activeIndex, 0, Math.max(0, entries.length - 1));
      popup.replaceChildren();
      entries.forEach(({ option, label }, index) => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "select-popover__option";
        item.setAttribute("role", "option");
        item.setAttribute("aria-selected", String(index === selectedIndex));
        item.disabled = option.disabled;
        item.dataset.value = option.value;
        const text = document.createElement("span");
        text.textContent = label;
        const check = document.createElement("i");
        check.setAttribute("aria-hidden", "true");
        if (activeSelect.id === "difficultySelect" && option.dataset.starColor) {
          item.style.borderLeft = `4px solid ${option.dataset.starColor}`;
          item.style.setProperty("--difficulty-color", option.dataset.starColor);
        }
        if (activeSelect.id === "difficultySelect") {
          const mark = document.createElement("span");
          mark.className = "mode-mark select-popover__mode";
          mark.setAttribute("role", "img");
          setDifficultyModeMark(mark, option.dataset.mode, option.dataset.starColor);
          item.append(mark);
        }
        item.append(text, check);
        item.addEventListener("pointerenter", () => {
          if (option.disabled) return;
          activeIndex = index;
          markActiveOption();
        });
        item.addEventListener("click", () => commitOption(index));
        popup.append(item);
      });
      markActiveOption();
      positionPopup();
    };

    const closePopup = (restoreFocus = false) => {
      if (!activeSelect) return;
      const control = controls.get(activeSelect);
      popup.hidden = true;
      popup.replaceChildren();
      popup.className = "select-popover";
      delete popup.dataset.side;
      control?.trigger.setAttribute("aria-expanded", "false");
      const trigger = control?.trigger;
      activeSelect = null;
      activeIndex = -1;
      if (restoreFocus) trigger?.focus({ preventScroll: true });
    };

    const openPopup = (select) => {
      if (select.disabled) return;
      if (activeSelect === select) {
        closePopup(true);
        return;
      }
      closePopup(false);
      const control = controls.get(select);
      activeSelect = select;
      activeIndex = -1;
      popup.className = `select-popover ${control.compact ? "select-popover--compact" : ""} ${control.kind ? `select-popover--${control.kind}` : ""}`.trim();
      popup.hidden = false;
      control.trigger.setAttribute("aria-expanded", "true");
      renderPopupOptions();
    };

    selects.forEach((select, index) => {
      const trigger = document.createElement("button");
      trigger.type = "button";
      trigger.className = "custom-select__trigger";
      trigger.setAttribute("aria-haspopup", "listbox");
      trigger.setAttribute("aria-expanded", "false");
      trigger.setAttribute("aria-controls", popup.id);
      trigger.setAttribute("aria-label", select.getAttribute("aria-label") || "Select option");
      const value = document.createElement("span");
      value.className = "custom-select__value";
      trigger.append(value);

      const parent = select.parentElement;
      const kind = parent?.classList.contains("difficulty")
        ? "difficulty"
        : parent?.classList.contains("timing-snap-control")
          ? "timing"
          : parent?.classList.contains("frame-limit")
            ? "performance"
            : "settings";
      const compact = kind === "timing" || kind === "performance";

      select.classList.add("custom-select__native");
      select.tabIndex = -1;
      select.setAttribute("aria-hidden", "true");
      parent?.classList.add("has-custom-select");
      select.after(trigger);
      controls.set(select, { trigger, value, compact, kind });

      trigger.addEventListener("click", () => openPopup(select));
      trigger.addEventListener("keydown", (event) => {
        const entries = optionEntries(select);
        const enabled = (entry) => entry && !entry.option.disabled;
        const move = (direction) => {
          if (!entries.length) return;
          let next = activeIndex;
          for (let attempts = 0; attempts < entries.length; attempts += 1) {
            next = (next + direction + entries.length) % entries.length;
            if (enabled(entries[next])) break;
          }
          activeIndex = next;
          markActiveOption();
        };

        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          event.stopPropagation();
          if (activeSelect !== select) openPopup(select);
          move(event.key === "ArrowDown" ? 1 : -1);
        } else if (event.key === "Home" || event.key === "End") {
          event.preventDefault();
          event.stopPropagation();
          if (activeSelect !== select) openPopup(select);
          activeIndex = event.key === "Home" ? 0 : Math.max(0, entries.length - 1);
          markActiveOption();
        } else if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          event.stopPropagation();
          if (activeSelect === select) commitOption(activeIndex);
          else openPopup(select);
        } else if (event.key === "Escape" && activeSelect === select) {
          event.preventDefault();
          event.stopPropagation();
          closePopup(true);
        }
      });

      const ownerLabel = select.closest("label");
      ownerLabel?.addEventListener("click", (event) => {
        event.preventDefault();
        if (!trigger.contains(event.target)) openPopup(select);
      });
      select.addEventListener("change", () => syncControl(select));
      new MutationObserver(() => syncControl(select)).observe(select, {
        attributes: true,
        childList: true,
        subtree: true,
      });
      syncControl(select);
      trigger.dataset.selectIndex = String(index);
    });

    document.addEventListener("pointerdown", (event) => {
      if (!activeSelect) return;
      const trigger = controls.get(activeSelect)?.trigger;
      if (popup.contains(event.target) || trigger?.contains(event.target)) return;
      closePopup(false);
    });
    document.addEventListener("focusin", (event) => {
      if (!activeSelect) return;
      const trigger = controls.get(activeSelect)?.trigger;
      if (popup.contains(event.target) || trigger?.contains(event.target)) return;
      closePopup(false);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !activeSelect) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      closePopup(true);
    }, true);
    window.addEventListener("resize", positionPopup);
    document.addEventListener("scroll", positionPopup, true);
  }

  function bindRangeSetting(id, key, minimum, maximum, onChange = null) {
    const input = $(`#${id}`);
    input.addEventListener("input", () => {
      state[key] = clamp(Number(input.value), minimum, maximum);
      updateRangeVisual(input);
      updateVolumeLabels();
      if (onChange) onChange();
      persistPreferences();
    });
  }

  function syncPreferenceControls() {
    const pairs = {
      disableBeatmapSkin: state.disableBeatmapSkin,
      grid: state.grid,
      followPoints: state.followPoints,
      preservePitch: state.preservePitch,
      snakeIn: state.snakeIn,
      snakeOut: state.snakeOut,
      tintSliderBall: state.tintSliderBall,
      hitAnim: state.hitAnim,
      autoCursor: state.autoCursor,
      video: state.showVideo,
      asyncLoading: state.asyncLoading,
      antialiasing: state.antialiasing,
      disableHitsounds: state.disableHitsounds,
    };
    for (const [id, checked] of Object.entries(pairs)) $(`#${id}`).checked = checked;
  }

  function syncAudioGains() {
    audio.volume = mediaMusicSource ? 1 : clamp(state.masterVolume * state.musicVolume, 0, 1);
    if (musicBus) musicBus.gain.value = clamp(state.masterVolume * state.musicVolume, 0, 1);
    if (hitsoundBus) {
      hitsoundBus.gain.value = clamp(state.masterVolume * state.hitsoundVolume, 0, 1);
    }
  }

  function setAudioOffset(value) {
    const numeric = Number(value);
    state.audioOffsetMs = Number.isFinite(numeric)
      ? clamp(Math.round(numeric), -200, 200)
      : 0;
    const input = $("#audioOffset");
    input.value = String(state.audioOffsetMs);
    updateRangeVisual(input);
    updateVolumeLabels();
    const displayedTime = displayedMapTime(state.currentTime, false);
    state.previousMapTime = displayedTime;
    state.nextHitIndex = lowerBoundObjects(state.hitsoundEvents, displayedTime + 1);
    resetSoundScheduling();
    if (state.chart) renderCurrentFrame();
    persistPreferences();
  }

  function nudgeAudioOffset(delta) {
    setAudioOffset(state.audioOffsetMs + Number(delta || 0));
  }

  function setFrameLimit(value) {
    const normalized = ["30", "60", "120", "144", "240", "unlimited"].includes(String(value))
      ? String(value)
      : "unlimited";
    state.frameLimit = normalized;
    state.measuredFps = 0;
    state.renderTimeMs = 0;
    fpsWindowFrames = 0;
    fpsWindowStarted = performance.now();
    frameIntervalCount = frameIntervalCursor = lastMeasuredFrame = frameP95Ms = longFrameCount = 0;
    const select = $("#frameLimitSelect");
    if (select) select.value = normalized;
    const fpsValue = $("#fpsValue");
    const frameTimeValue = $("#frameTimeValue");
    if (fpsValue) fpsValue.textContent = "-- fps";
    if (frameTimeValue) frameTimeValue.textContent = "-- ms";
    canvas.dataset.frameLimit = normalized;
    delete canvas.dataset.fps;
    delete canvas.dataset.renderTimeMs;
    persistPreferences();
    if (!state.paused) {
      cancelScheduledFrame();
      state.previousFrameTime = performance.now();
      nextRenderDeadline = state.previousFrameTime;
      scheduleFrame();
    }
  }

  function updateBackgroundEffects() {
    const root = document.documentElement;
    root.style.setProperty("--background-dim", String(clamp(state.backgroundDim / 100, 0, 1)));
    root.style.setProperty("--background-blur", `${(state.backgroundBlur / 100 * 32).toFixed(1)}px`);
    updateVolumeLabels();
  }

  function ensureAristiaSkin() {
    if (window.AristiaSkin?.ready?.()) return Promise.resolve(window.AristiaSkin.getImages());
    if (aristiaLoadPromise) return aristiaLoadPromise;
    if (!window.AristiaSkin?.load) {
      return Promise.reject(new Error("Orbit skin module did not load"));
    }
    aristiaLoadPromise = window.AristiaSkin.load()
      .then((images) => {
        renderCurrentFrame();
        return images;
      })
      .catch((error) => {
        aristiaLoadPromise = null;
        if (state.skin === "aristia") showToast(error.message || "Orbit skin failed to load");
        return {};
      });
    return aristiaLoadPromise;
  }

  function registerSkin(manifest) {
    if (!manifest || typeof manifest.id !== "string" || typeof manifest.name !== "string"
      || ["argon", "default", "yugen"].includes(manifest.id)) return;
    skinCatalog.set(manifest.id, manifest);
    if (!manifest.builtin && manifest.sprite) {
      const config = manifest.config || {};
      skinDefinitions[manifest.id] = {
        colors: Array.isArray(config.comboColors) && config.comboColors.length ? config.comboColors : ["#ffffff"],
        slider: config.sliderTrackOverride || null, sliderBorder: config.sliderBorder || "#ffffff",
        circleFill: "rgba(3, 3, 12, .94)", circleBorder: "rgba(255, 255, 255, .98)",
        approach: "#ffffff", number: "#ffffff", useMapColors: false, spriteSkin: true,
      };
    }
  }

  function updateSkinDeleteControl() {
    const button = $("#deleteImportedSkin");
    if (!button) return;
    const manifest = skinCatalog.get(state.skin);
    button.hidden = !manifest || Boolean(manifest.builtin);
    button.disabled = false;
    button.title = manifest && !manifest.builtin ? "Remove " + manifest.name + " from this browser" : "";
    canvas.dataset.skinPersistent = String(Boolean(manifest?.persisted));
  }

  function renderSkinOptions(filter = "") {
    const select = $("#skinSelect"), query = String(filter || "").trim().toLowerCase();
    const entries = [...skinCatalog.values()].filter((item) => item.id === state.skin || !query
      || (item.name + " " + (item.author || "")).toLowerCase().includes(query));
    entries.sort((left, right) => Number(Boolean(right.builtin)) - Number(Boolean(left.builtin)) || left.name.localeCompare(right.name));
    select.textContent = "";
    for (const item of entries) {
      const option = document.createElement("option");
      option.value = item.id;
      option.textContent = item.author ? item.name + " — " + item.author : item.name;
      select.append(option);
    }
    if ([...select.options].some((option) => option.value === state.skin)) select.value = state.skin;
    updateSkinDeleteControl();
  }

  async function initializeSkinCatalog() {
    renderSkinOptions();
    const input = $("#skinFileInput"), generation = skinSelectionGeneration;
    input.disabled = true;
    try {
      const results = await Promise.allSettled([
        viewerFetch("/api/v1/skins", { cache: "no-store" }).then(responseJson),
        window.ViewerSkinStore?.list?.() || Promise.resolve([]),
      ]);
      if (disposed) return;
      // Imported skins belong to this browser archive store, not the shared server cache.
      if (results[0].status === "fulfilled") for (const manifest of results[0].value.skins || []) if (manifest.builtin) registerSkin(manifest);
      if (results[1].status === "fulfilled") for (const manifest of results[1].value) registerSkin(manifest);
      canvas.dataset.skinLibraryReady = "true";
      renderSkinOptions($("#skinSearch").value);
      if (generation === skinSelectionGeneration && preferredSkinId !== state.skin && skinCatalog.has(preferredSkinId)) {
        await selectSkin(preferredSkinId, false);
      }
    } finally { input.disabled = false; }
  }

  function currentSkinRuntime() {
    if (state.skin === "aristia") return window.AristiaSkin || null;
    return importedSkinRuntimes.get(state.skin) || null;
  }

  async function importSkinArchive(file) {
    const response = await viewerFetch("/api/v1/skins/import?filename=" + encodeURIComponent(file.name || "skin.osk"), {
      method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file,
    });
    return responseJson(response);
  }

  function trimSkinRuntimes() {
    for(const id of [...importedSkinRuntimes.keys()]){
      if(importedSkinRuntimes.size<=3)break;
      if(id!==state.skin&&!pendingSkinRuntimes.has(id))releaseSkinResources(id);
    }
  }

  function ensureSkinRuntime(skinId) {
    if (pendingSkinRuntimes.has(skinId)) return pendingSkinRuntimes.get(skinId);
    const pending = loadSkinRuntime(skinId).finally(() => {pendingSkinRuntimes.delete(skinId);trimSkinRuntimes();});
    pendingSkinRuntimes.set(skinId, pending);
    return pending;
  }

  async function loadSkinRuntime(skinId) {
    if (skinId === "aristia") { await ensureAristiaSkin(); return window.AristiaSkin; }
    let manifest = skinCatalog.get(skinId);
    if (!manifest?.sprite || manifest.builtin) return null;
    if (!window.ImportedSkinLoader?.get) throw new Error("Skin loader did not initialize");
    let runtime = importedSkinRuntimes.get(skinId);
    if (!runtime) {
      if (manifest.archiveStored && !manifest.assets) {
        const stored = await window.ViewerSkinStore?.getArchive(skinId);
        if (!stored || disposed || !skinCatalog.has(skinId)) throw new Error(t("Збережений скін недоступний. Імпортуйте його ще раз"));
        const restored = await importSkinArchive(new File([stored.archive], stored.filename, { type: "application/octet-stream" }));
        if (disposed || !skinCatalog.has(skinId)) {
          window.VipViewerData?.releaseSkin?.(restored.id);
          throw new DOMException("Skin removed", "AbortError");
        }
        manifest = { ...restored, id: skinId, sourceId: restored.id, persisted: true, archiveStored: true };
        registerSkin(manifest);
      }
      runtime = window.ImportedSkinLoader.get(manifest);
      importedSkinRuntimes.set(skinId, runtime);
    }
    await runtime.load();
    if(disposed){releaseSkinResources(skinId);throw new DOMException("Viewer closed","AbortError");}
    importedSkinRuntimes.delete(skinId);importedSkinRuntimes.set(skinId,runtime);
    return runtime;
  }

  async function selectSkin(skinId, save = true) {
    const generation = ++skinSelectionGeneration;
    const id = skinCatalog.has(skinId) && skinDefinitions[skinId] ? skinId : "aristia";
    state.skin = id;
    skinHitsounds = null; skinHitsoundPromise = null; skinHitsoundId = null;
    $("#skinSelect").value = id;
    updateSkinDeleteControl();
    try { await ensureSkinRuntime(id); }
    catch (error) {
      if (disposed || generation !== skinSelectionGeneration) return;
      state.skin = "aristia";
      $("#skinSelect").value = "aristia";
      await ensureAristiaSkin();
      showToast(error.message || t("Не вдалося завантажити скін"));
    }
    if (disposed || generation !== skinSelectionGeneration) return;
    if (audioContext) {
      stopActiveAudio(); await beginSkinHitsoundLoad(audioContext); resetSoundScheduling();
    }
    if (disposed || generation !== skinSelectionGeneration) return;
    trimSkinRuntimes();
    if (save) persistPreferences();
    updateSkinDeleteControl(); renderCurrentFrame();
  }

  function releaseSkinResources(id) {
    const manifest = skinCatalog.get(id);
    importedSkinRuntimes.delete(id);
    window.ImportedSkinLoader?.release?.(id);
    window.VipViewerData?.releaseSkin?.(manifest?.sourceId || id);
    if(manifest?.archiveStored && manifest.assets){
      const {assets,sourceId,...metadata}=manifest;
      skinCatalog.set(id,metadata); // Restore fresh blob URLs from the saved archive next time.
    }
  }

  async function deleteCurrentImportedSkin() {
    const id = state.skin, manifest = skinCatalog.get(id);
    if (!manifest || manifest.builtin) return;
    const button = $("#deleteImportedSkin");
    button.disabled = true;
    try {
      if (manifest.persisted) await window.ViewerSkinStore.remove(id);
      if (disposed) return;
      await selectSkin("aristia");
      releaseSkinResources(id);
      skinCatalog.delete(id); delete skinDefinitions[id];
      $("#skinSearch").value = "";
      renderSkinOptions();
      showToast(t("Скін «{name}» видалено зі сховища браузера", {name:manifest.name}));
    } catch (error) { showToast(error.message || t("Не вдалося видалити скін")); }
    finally { button.disabled = false; }
  }

  async function importSkinFile(file) {
    if (!/\.(osk|zip)$/i.test(file.name)) { showToast("Підтримуються лише файли .osk та .zip"); return; }
    const input = $("#skinFileInput");
    input.disabled = true;
    try {
      let manifest = await importSkinArchive(file), savedArchive = null, storageError = null;
      try {
        if (!window.ViewerSkinStore) throw new Error(t("Сховище скінів недоступне"));
        savedArchive = await window.ViewerSkinStore.putArchive(file, manifest);
      } catch (error) { storageError = error; }
      if (disposed) { window.VipViewerData?.releaseSkin?.(manifest.id); return; }
      if (savedArchive) {
        releaseSkinResources(savedArchive.id);
        manifest = { ...manifest, id: savedArchive.id, sourceId: manifest.id, persisted: true, archiveStored: true };
      }
      registerSkin(manifest);
      $("#skinSearch").value = "";
      renderSkinOptions(); await selectSkin(manifest.id);
      showToast(storageError ? t("Скін імпортовано лише до закриття вікна: {error}", {error:i18n.message(storageError.message || t("бракує місця у сховищі"))})
        : t("Скін «{name}» збережено у цьому браузері", {name:manifest.name}));
    } catch (error) { showToast(error.message || t("Не вдалося імпортувати скін")); }
    finally { input.disabled = false; }
  }
  function setRendererStatus(kind, message) {
    const status = $("#rendererStatus");
    status.classList.remove("is-ready", "is-fallback", "is-error");
    if (kind) status.classList.add(`is-${kind}`);
    status.querySelector("span").textContent = message;
  }

  function recoverRenderer(generation, message) {
    if (disposed || generation !== rendererGeneration || gpuRecoveryTimer) return;
    gpuRecoveryTimer = -1; // Guard reentrant rendering while pausing.
    videoExport.cancel(undefined, false);
    pausePlayback();
    if (state.frameLimit === "unlimited" || Number(state.frameLimit) > 60) setFrameLimit("60");
    setRendererStatus("error", message);
    if (gpuRecoveryCount >= 3) { gpuRecoveryTimer = 0; showToast("GPU repeatedly unavailable. Playback paused; choose a renderer in Settings."); return; }
    gpuRecoveryCount += 1;
    gpuRecoveryTimer = window.setTimeout(async () => {
      gpuRecoveryTimer = 0;
      if (disposed || generation !== rendererGeneration) return;
      await initializeRenderer("webgl");
      if (gpuRenderer) showToast("GPU recovered. Playback position preserved; press Play to continue.");
    }, 350);
  }

  function submitScene(scene) {
    try {
      const rendered = gpuRenderer?.render(scene);
      if (rendered) videoExport.draw(canvas);
      return rendered;
    }
    catch (error) { recoverRenderer(rendererGeneration, error.message || "GPU render error"); return false; }
  }

  async function initializeRenderer(preference) {
    if (disposed) return;
    clearTimeout(gpuRecoveryTimer); gpuRecoveryTimer = 0;
    const generation = ++rendererGeneration;
    videoExportButton.disabled = true;
    setRendererStatus("", `Initializing ${preference === "webgpu" ? "WebGPU" : "WebGL2"}…`);
    if (gpuRenderer) {
      gpuRenderer.destroy();
      gpuRenderer = null;
    }

    const replacement = canvas.cloneNode(false);
    canvas.replaceWith(replacement);
    canvas = replacement;
    try {
      if (!window.VipGpu?.createRenderer) throw new Error("GPU renderer module did not load");
      const renderer = await window.VipGpu.createRenderer(canvas, preference, {
        antialias: state.antialiasing,
        onContextLost: () => {
          recoverRenderer(generation, "WebGL context lost · recovering");
        },
        onContextRestored: () => {
          if (generation !== rendererGeneration) return;
          clearTimeout(gpuRecoveryTimer); gpuRecoveryTimer = 0;
          setRendererStatus("ready", "WebGL2 active · context restored");
          renderCurrentFrame();
        },
        onDeviceLost: () => {
          if (generation !== rendererGeneration) return;
          recoverRenderer(generation, "WebGPU device lost · recovering with WebGL2");
        },
        onRenderError: (error) => {
          recoverRenderer(generation, error.message || "GPU render error");
        },
      });
      if (disposed || generation !== rendererGeneration) {
        renderer.destroy();
        return;
      }
      gpuRenderer = renderer;
      videoExportButton.disabled = !state.chart;
      state.rendererBackend = renderer.backend;
      canvas.dataset.renderer = renderer.backend;
      const label = renderer.backend === "webgpu" ? "WebGPU" : "WebGL2";
      const fallback = renderer.backend !== preference;
      setRendererStatus(
        fallback ? "fallback" : "ready",
        fallback ? `${label} active · ${renderer.fallbackReason || "requested backend unavailable"}` : `${label} active`,
      );
      $("#rendererFoot").textContent = `${label} · osu!lazer rules`;
      resizeCanvas();
      renderCurrentFrame();
    } catch (error) {
      if (generation !== rendererGeneration) return;
      state.rendererBackend = null;
      setRendererStatus("error", error.message || "GPU renderer failed to initialize");
      showToast("GPU renderer unavailable in this browser");
    }
  }

  function getBeatmapWorker() {
    if (beatmapWorker) return beatmapWorker;
    if (!("Worker" in window)) return null;
    beatmapWorker = new Worker("./beatmap-worker.js?v=6");
    beatmapWorker.addEventListener("message", (event) => {
      const pending = beatmapWorkerPending.get(event.data?.id);
      if (!pending) return;
      beatmapWorkerPending.delete(event.data.id);
      pending.cleanup();
      if (event.data.error) pending.reject(new Error(event.data.error));
      else pending.resolve(event.data.chart);
    });
    beatmapWorker.addEventListener("error", (event) => {
      const error = new Error(event.message || "Beatmap worker failed");
      for (const pending of beatmapWorkerPending.values()) {
        pending.cleanup();
        pending.reject(error);
      }
      beatmapWorkerPending.clear();
      beatmapWorker?.terminate();
      beatmapWorker = null;
    });
    return beatmapWorker;
  }

  async function prepareChartRuntime(chart, signal) {
    if (chart.runtimePrepared) return chart;
    const worker = state.asyncLoading ? getBeatmapWorker() : null;
    if (!worker) return rules.prepareChart(chart);
    const id = ++beatmapWorkerSequence;
    try {
      return await new Promise((resolve, reject) => {
        const abort = () => {
          beatmapWorkerPending.delete(id);
          reject(new DOMException("Beatmap preparation aborted", "AbortError"));
        };
        const cleanup = () => signal?.removeEventListener("abort", abort);
        beatmapWorkerPending.set(id, { resolve, reject, cleanup });
        if (signal?.aborted) {
          abort();
          return;
        }
        signal?.addEventListener("abort", abort, { once: true });
        worker.postMessage({ id, chart });
      });
    } catch (error) {
      if (isAbortError(error)) throw error;
      return rules.prepareChart(chart);
    }
  }

  function setSettings(open) {
    const settings = $("#settings");
    const trigger = $("#settingsButton");
    const main = $("#mainShell");
    const wasOpen = document.body.classList.contains("settings-open");
    if (open === wasOpen) return;
    if (open) focusBeforeSettings = document.activeElement;
    document.body.classList.toggle("settings-open", open);
    settings.setAttribute("aria-hidden", String(!open));
    settings.inert = !open;
    main.inert = open;
    trigger.setAttribute("aria-expanded", String(open));
    if (open) {
      $("#settingsClose").focus({ preventScroll: true });
    } else {
      const restoreTarget = focusBeforeSettings instanceof HTMLElement
        && focusBeforeSettings !== document.body
        && document.contains(focusBeforeSettings)
        ? focusBeforeSettings
        : trigger;
      focusBeforeSettings = null;
      restoreTarget.focus({ preventScroll: true });
    }
  }

  function beginLoad(message) {
    videoExport.cancel(undefined, false);
    loadGeneration += 1;
    if (activeLoadController) activeLoadController.abort();
    clearTimeout(loadingTimer);
    showLoading(false);
    document.body.classList.add("is-map-loading");
    activeLoadController = new AbortController();
    const operation = {
      generation: loadGeneration,
      controller: activeLoadController,
      signal: activeLoadController.signal,
      message,
    };
    loadingTimer = window.setTimeout(() => {
      if (isCurrentLoad(operation)) showLoading(true, operation.message);
    }, 500);
    return operation;
  }

  function isCurrentLoad(operation) {
    return !disposed && operation.generation === loadGeneration && !operation.signal.aborted;
  }

  function finishLoad(operation) {
    if (!isCurrentLoad(operation)) return;
    clearTimeout(loadingTimer);
    loadingTimer = 0;
    showLoading(false);
    activeLoadController = null;
    document.body.classList.remove("is-map-loading");
  }

  function updateLoading(operation, message) {
    operation.message = message;
    if (isCurrentLoad(operation) && !$("#loading").hidden) showLoading(true, message);
  }

  function isAbortError(error) {
    return error?.name === "AbortError";
  }

  function reportMapLoading(operation, progress) {
    if (!isCurrentLoad(operation)) return;
    if (progress.stage === "lookup") updateLoading(operation, t("Визначаю beatmapset…"));
    if (progress.stage === "download") {
      const mib = value => (value / (1024 * 1024)).toFixed(1);
      const size = progress.received ? ` · ${mib(progress.received)}${progress.total ? " / " + mib(progress.total) : ""} ${t("МБ")}` : "";
      updateLoading(operation, t("Завантажую мапу з {mirror}{size}…", {mirror:progress.mirror,size}));
    }
    if (progress.stage === "unpack") updateLoading(operation, t("Розпаковую мапу та аудіо…"));
  }

  async function resolveAndLoad(source) {
    restoreCommittedDifficultySelection();
    const operation = beginLoad(t("Визначаю beatmapset…"));
    try {
      const response = await viewerFetch("/api/v1/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source, mirror: state.mirror }),
        signal: operation.signal,
        onProgress: progress => reportMapLoading(operation, progress),
      });
      const manifest = await responseJson(response);
      updateLoading(operation, t("Готую складність…"));
      const loaded = await applyManifest(manifest, manifest.selectedBeatmapId, operation);
      if (!loaded || !isCurrentLoad(operation)) return;
      const requestedTime = Number(new URLSearchParams(location.search).get("t"));
      if (Number.isFinite(requestedTime) && requestedTime > 0) {
        seekTo(requestedTime * 1000, false);
      }
      updateBeatmapInUrl(state.difficulty?.beatmapId, false);
    } catch (error) {
      if (!isAbortError(error) && isCurrentLoad(operation)) {
        showToast(error.message || t("Не вдалося завантажити мапу"));
      }
    } finally {
      finishLoad(operation);
    }
  }

  async function uploadAndLoad(file) {
    if (!/\.(osz|osu)$/i.test(file.name)) {
      showToast("Підтримуються лише .osz та .osu");
      return;
    }
    restoreCommittedDifficultySelection();
    const operation = beginLoad(t("Імпортую локальну мапу…"));
    try {
      const response = await viewerFetch(`/api/v1/imports?filename=${encodeURIComponent(file.name)}`, {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: file,
        signal: operation.signal,
      });
      const manifest = await responseJson(response);
      updateLoading(operation, t("Готую складність…"));
      const loaded = await applyManifest(manifest, manifest.selectedBeatmapId, operation);
      if (loaded && isCurrentLoad(operation)) showToast("Мапу імпортовано у поточний переглядач");
    } catch (error) {
      if (!isAbortError(error) && isCurrentLoad(operation)) {
        showToast(error.message || t("Не вдалося імпортувати файл"));
      }
    } finally {
      finishLoad(operation);
    }
  }

  async function importReplayFile(file, mapHint = null) {
    if (!/\.osr$/i.test(file.name)) { showToast("Підтримуються лише файли .osr"); return; }
    const operation = beginLoad(t("Читаю реплей локально…"));
    let replay = null, manifest = null, committed = false;
    try {
      if (file.size > window.VipReplay.limits.file) throw new Error(t("Реплей завеликий (максимум 32 МБ)"));
      // Resume from the file gesture, before asynchronous worker/network work.
      const context = ensureAudioContext();
      if (context?.state === "suspended") context.resume().catch(() => {});
      const knownMap = mapHint && /^[1-9]\d{0,9}$/.test(String(mapHint.beatmapId || ""));
      replay = await window.VipReplay.read(await file.arrayBuffer(), operation.signal, knownMap ? mapHint.beatmapId : null);
      if (!isCurrentLoad(operation)) return;
      if (knownMap && (!replay.beatmapHash || /^0{32}$/.test(replay.beatmapHash))) {
        replay.scoreBeatmapId = String(mapHint.beatmapId);
        const checksum = String(mapHint.checksum || "").toLowerCase();
        replay.beatmapHash = /^[a-f0-9]{32}$/.test(checksum) && !/^0{32}$/.test(checksum) ? checksum : null;
      }
      if (replay.beatmapHash && state.chart?.metadata?.beatmapHash === replay.beatmapHash) {
        attachReplay(replay);
      } else {
        const knownSet = knownMap && /^[1-9]\d{0,9}$/.test(String(mapHint.setId || "")) ? Number(mapHint.setId) : undefined;
        updateLoading(operation, knownMap ? t("Завантажую мапу зі сторінки результату…") : t("Шукаю точну версію мапи за MD5…"));
        const response = await viewerFetch(knownMap ? "/api/v1/resolve" : "/api/v1/replays/resolve", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(knownMap ? {source:String(mapHint.beatmapId),setId:knownSet} : { beatmapHash: replay.beatmapHash }), signal: operation.signal,
          onProgress: progress => reportMapLoading(operation, progress),
        });
        manifest = await responseJson(response);
        const staged = await fetchDifficulty(manifest, manifest.selectedBeatmapId, operation);
        if (!isCurrentLoad(operation)) return;
        const replayRuntime = prepareReplayRuntime(replay, staged.chart);
        commitLoadedMap(manifest, staged.difficulty, staged.chart, true);
        committed = true;
        attachReplay(replay, replayRuntime);
        updateBeatmapInUrl(state.difficulty?.beatmapId, true);
      }
      state.pendingReplay = null;
      updateReplayHud();
      showToast(t("Реплей {player} завантажено", {player:replay.playerName || t("гравця")}));
      if (isCurrentLoad(operation) && state.paused) await togglePlayback();
    } catch (error) {
      if (!isAbortError(error) && isCurrentLoad(operation)) {
        // Keep the decoded replay while the user supplies the missing exact map.
        // A malformed replay never replaces the active one.
        if (replay?.beatmapHash && !manifest && state.chart?.metadata?.beatmapHash !== replay.beatmapHash) state.pendingReplay = replay;
        updateReplayHud();
        showToast(error.message || t("Не вдалося відкрити реплей"));
      }
    } finally {
      if (manifest && !committed && manifest.mapsetId !== state.manifest?.mapsetId) window.VipViewerData?.discard?.(manifest.mapsetId);
      finishLoad(operation);
    }
  }

  function validateReplayMap(replay, chart) {
    if (replay.beatmapHash) {
      if (chart?.metadata?.beatmapHash !== replay.beatmapHash) throw new Error(t("Реплей записаний на іншій версії мапи: MD5 не збігається."));
    } else if (!replay.scoreBeatmapId || String(chart?.metadata?.beatmapId) !== replay.scoreBeatmapId) {
      throw new Error(t("ID мапи не збігається з результатом."));
    }
    if (Number(chart.mode) !== replay.mode) throw new Error(t("Конвертовані реплеї поки не підтримуються. Відкрийте реплей рідного режиму мапи."));
    const unsupported = (replay.mods || []).find(mod => ["RD", "TP", "AP", "AT", "SO", "FL", "FI"].includes(mod) || mod === "RX" && replay.mode !== 0);
    if (unsupported) throw new Error(t("Плеєр поки не підтримує мод {mod} у цьому режимі.", {mod:unsupported}));
    if (window.VipReplay.scoring(replay).client === "lazer") {
      const supported = new Set(["NF","EZ","TD","HD","HR","SD","DT","HT","NC","PF","CL","V2","MR","RX","1K","2K","3K","4K","5K","6K","7K","8K","9K"]);
      if (replay.mods.some(mod => !supported.has(mod) || mod==="MR" && replay.mode!==3)) throw new Error(t("Цей lazer-реплей має мод, який плеєр поки не відтворює."));
      for (const mod of replay.modSettings || []) for (const [key,value] of Object.entries(mod.settings || {})) {
        const classic=typeof value==="boolean"&&mod.acronym==="CL"&&["no_slider_head_accuracy","classic_note_lock","always_play_tail_sample","fade_hit_circle_early"].includes(key);
        const standardSpeed=["DT","NC","HT"].includes(mod.acronym)&&key==="speed_change"&&value===(mod.acronym==="HT"?.75:1.5);
        const pitch=["DT","NC","HT"].includes(mod.acronym)&&key==="adjust_pitch"&&typeof value==="boolean";
        if (!classic&&!standardSpeed&&!pitch) throw new Error(t("Плеєр поки не підтримує змінені налаштування моду {mod}.", {mod:mod.acronym}));
      }
    }
  }

  function replayVisualMods(mods) {
    const supported = new Set((mods || []).filter(mod => ["HD", "HR", "EZ", "MR"].includes(mod)));
    if (mods.includes("DT") || mods.includes("NC")) supported.add("DT");
    else if (mods.includes("HT")) supported.add("HT");
    return supported;
  }

  function applyReplayStacking(chart, mods, client) {
    const apply = client === "stable" && rules.applyStableStackingForMods ? rules.applyStableStackingForMods : rules.applyStackingForMods;
    apply(chart, mods);
  }

  function prepareReplayRuntime(replay, chart, noteLock = null) {
    validateReplayMap(replay, chart);
    const keysMod = replay.mods.find(mod => /^[1-9]K$/.test(mod));
    if (replay.mode === 3 && keysMod && Number(keysMod[0]) !== Math.round(chart.difficulty.cs)) throw new Error(t("Конвертація кількості клавіш mania поки не підтримується."));
    const mods = replayVisualMods(replay.mods);
    applyReplayStacking(chart, mods, window.VipReplay.scoring(replay).client);
    // Simulation must retain input/scoring mods such as RX and V2.
    // The visual controls intentionally expose only their separate subset.
    try { return window.VipReplayPlayback.prepare(chart, replay, rules, rulesetViewer, new Set(replay.mods), {noteLock:noteLock || window.VipReplay.scoring(replay).noteLock}); }
    finally { if (chart === state.chart) applyReplayStacking(chart, state.mods, state.replayRuntime?.client); }
  }

  function syncNoteLockControls() {
    for (const input of document.querySelectorAll('[name="noteLock"]')) input.checked = input.value === state.noteLock;
  }

  function changeNoteLock(value) {
    const next=value==="lazer"?"lazer":"stable",previous=state.noteLock;
    if (next===previous) return;
    state.noteLock=next;
    try {
      if (state.replay?.mode===0) {
        // Prepare before touching transport so a rejected change leaves the
        // running replay, its audio and the previous preference intact.
        const runtime=prepareReplayRuntime(state.replay,state.chart,next),wasPlaying=!state.paused;
        pausePlayback();
        state.replayRuntime=runtime;
        lastReplayProgressIndex=-1;replayTimingPaint=-Infinity;
        state.hitsoundEvents=buildHitsoundEvents(state.chart);
        updateReplayHud();
        seekTo(state.currentTime,false);
        if (wasPlaying && state.currentTime<state.duration) togglePlayback();
      }
      persistPreferences();
    } catch (error) {
      state.noteLock=previous;
      showToast(error.message || t("Не вдалося змінити notelock"));
    }
    syncNoteLockControls();
  }

  function playbackDuration(chartDuration, audioDuration = Infinity) {
    if (state.replay) return Math.max(1, state.replay.durationMs + (Number(state.chart.formatVersion) < 5 ? 24 : 0));
    return Math.min(chartDuration, audioDuration);
  }

  function attachReplay(replay, preparedRuntime = null) {
    const runtime = preparedRuntime || prepareReplayRuntime(replay, state.chart);
    hideReplayResult(false);
    lastReplayProgressIndex = -1;
    pausePlayback();
    if (!state.replayPreviousMods) state.replayPreviousMods = new Set(state.mods);
    applyReplayMods(replay.mods || [], runtime.client);
    replay.hashVerified = true;
    state.replaySpeed = 1;
    state.replayPp = null; state.replayFcPp = null; state.replayMapMaxCombo = null; state.replayFullCombo = null; replayTimingPaint = -Infinity;
    state.replay = replay;
    state.replayRuntime = runtime;
    updateMapPreviewPp();
    state.noteLock = runtime.noteLock;syncNoteLockControls();
    syncMusicPlaybackSettings();
    state.duration = playbackDuration(state.duration);
    updateTimelineBounds();
    state.pendingReplay = null;
    state.hitsoundEvents = buildHitsoundEvents(state.chart);
    setupStoryboard();
    lastReplayButtonState = -1;
    const container = document.querySelector(".replay-keys"); container.textContent = "";
    const keys = replay.mode === 3 ? Array.from({length: Math.round(state.chart.difficulty.cs)}, (_,i)=>[1<<i, String(i+1)])
      : replay.mode === 2 ? [[1,"DASH"]] : replay.mode === 1 ? [[1,"D1"],[2,"K1"],[4,"D2"],[8,"K2"]] : [[4,"K1"],[8,"K2"]];
    for (const [bit,label] of keys) { const key = document.createElement("i"); key.dataset.replayKey = String(bit); key.textContent = label; container.append(key); }
    updateReplayHud();
    startLiveReplayPp(replay, state.chart);
    calculateReplayPp(replay, state.chart);
    seekTo(0, false);
    renderCurrentFrame();
  }

  function applyReplayMods(mods, client = state.replayRuntime?.client) {
    state.mods = replayVisualMods(mods);
    syncModControls();
    applyReplayStacking(state.chart, state.mods, client);
    syncMusicPlaybackSettings();
    syncVideo(state.currentTime, !state.paused, true);
    updateActiveMods();
    updateModsInUrl();
    updateTimingHud(state.currentTime);
    updateStarRating();
  }

  function updateReplayHud() {
    const hud = $("#replayHud"), replay = state.replay || state.pendingReplay;
    hud.hidden = !replay;
    $("#replayTimingHud").hidden = !state.replay || replay.mode === 2;
    $("#replayImportButton").classList.toggle("has-replay", Boolean(replay));
    for (const input of document.querySelectorAll(".mod-card input")) input.disabled = Boolean(state.replay);
    $("#replaySpeed").value = String(state.replaySpeed);
    $("#replaySpeed").disabled = !state.replay;
    $("#replayResultOpen").hidden = !state.replay;
    $("#replaySpeed").dispatchEvent(new Event("change", {bubbles:true}));
    if (!replay) return;
    $("#replayPlayerName").textContent = replay.playerName || t("Гравець");
    const mods = (replay.mods || []).filter(mod => mod !== "DT" || !replay.mods.includes("NC"));
    $("#replayLive").hidden = !state.replay;
    $("#replayGekiRow").hidden = replay.mode !== 3;
    $("#replayKatuRow").hidden = replay.mode < 2;
    $("#replaySliderBreakRow").hidden = replay.mode !== 0;
    $(".replay-live__counts").style.setProperty("--replay-count-columns", replay.mode === 0 ? "5" : "4");
    $("#replayKatuLabel").textContent = replay.mode === 2 ? "Tiny miss" : "200";
    $("#replaySummary").textContent = state.replay ? `${rulesetViewer.modes[replay.mode]} · ${mods.join("") || "NM"}${replay.mode===0?` · ${state.replayRuntime.client==='lazer'?(state.replayRuntime.classic?'Lazer · Classic':'Lazer · Slider acc'):'Stable'}`:""}` : t("Очікую точну мапу: імпортуйте .osz або .osu. Реплей залишився локально.");
    $("#replaySummary").title = $("#replaySummary").textContent;
    document.querySelector(".replay-keys").hidden = !state.replay;
    canvas.dataset.replayPlayer = replay.playerName || "";
    canvas.dataset.replayFrames = String(replay.frames.length);
    canvas.dataset.replayHashVerified = String(Boolean(state.replay));
    canvas.dataset.replayPending = String(Boolean(state.pendingReplay));
  }


  function updateReplayProgress(time) {
    if (!state.replayRuntime) return;
    updateReplayTiming(time);
    const progress = state.replayRuntime.progress(time, state.currentTime >= state.duration);
    queueLiveReplayPp(progress);
    if (progress.index === lastReplayProgressIndex) return;
    lastReplayProgressIndex = progress.index;
    const completed=progress.source==="osr";
    $("#replayProgressSource").textContent=completed?t("REPLAY · підсумок .osr"):t("REPLAY · з натискань");
    $("#replayComboLabel").textContent=completed?t("МАКС. КОМБО"):t("КОМБО");
    $("#replayCombo").textContent = `${progress.combo}×`;
    $("#replayAccuracy").textContent = `${progress.accuracy.toFixed(2)}%`;
    $("#replaySliderBreaks").textContent = progress.sliderBreaks.toLocaleString(i18n.locale);
    for (const [key, value] of Object.entries(progress.counts)) $("#replay" + key[0].toUpperCase() + key.slice(1)).textContent = value.toLocaleString(i18n.locale);
    canvas.dataset.replayNoteLock = state.replayRuntime.mode===0?state.replayRuntime.noteLock:"native";
    canvas.dataset.replayProgressSource = completed?"osr":"inputs";
    canvas.dataset.replayCombo = String(progress.combo);
    canvas.dataset.replaySliderBreaks = String(progress.sliderBreaks);
    canvas.dataset.replayJudgements = JSON.stringify(progress.counts);
  }

  let replayTimingPaint = -Infinity;
  function updateReplayTiming(time) {
    const runtime=state.replayRuntime, hud=$("#replayTimingHud");
    if (!runtime || runtime.mode===2) {hud.hidden=true;return;}
    hud.hidden=false;
    // A compact Canvas2D HUD has bounded work: at most 80 recent markers,
    // at 30 Hz. Gameplay itself retains the selected GPU frame rate.
    if(time>=replayTimingPaint && time-replayTimingPaint<33) return;
    replayTimingPaint=time;
    const stats=runtime.timing(time), rate=modClockRate();
    $("#replayUnstableRate").textContent=stats.ur==null?"UR —":`UR ${stats.ur.toFixed(2)}`;
    $("#replayTimingOffset").textContent=stats.count?`${stats.mean>=0?"+":""}${stats.mean.toFixed(1)} ms`:"— ms";
    hud.title=t("Unstable Rate · {count} влучань. Реконструкція з натискань .osr.", {count:stats.count})+(rate!==1 && stats.ur!=null?` cv. UR ${(stats.ur/rate).toFixed(2)}`:"");
    const bar=$("#replayHitErrorBar"),ctx=bar.getContext("2d"),w=bar.width,h=bar.height;
    ctx.clearRect(0,0,w,h);
    const od=modifiedDifficulty().od, mode=runtime.mode;
    const great=mode===1?50-3*od-.5:mode===3?64-3*od+.5:80-6*od;
    const good=mode===1?runtime.window:mode===3?127-3*od+.5:140-8*od;
    const limit=runtime.window, x=error=>w/2+clamp(error/limit,-1,1)*(w/2-4);
    const band=(range,color)=>{ctx.fillStyle=color;ctx.fillRect(x(-range),h/2-3,x(range)-x(-range),6);};
    band(limit,"#ddb944");band(good,"#76ca4b");band(great,"#56c9ef");
    ctx.fillStyle="#fff";ctx.fillRect(w/2-1,4,2,h-8);
    for(const event of runtime.recentTiming(time)){ctx.globalAlpha=Math.max(.08,1-(time-event.time)/5000);ctx.fillStyle=event.result>=300?"#82ddff":event.result>=100?"#91e563":"#ffe47b";ctx.fillRect(x(event.error)-1,5,2,h-10);}
    ctx.globalAlpha=1;
    if(stats.count){const mean=x(stats.mean);ctx.fillStyle="#fff";ctx.beginPath();ctx.moveTo(mean,0);ctx.lineTo(mean-4,4);ctx.lineTo(mean+4,4);ctx.fill();}
    hud.dataset.count=stats.count;hud.dataset.ur=stats.ur??"";
  }

  let viewerPageContext = null;
  let replayResultFontsTask = Promise.resolve();
  const replayResultFontWeights = new Set();
  let replayPpTask = null;
  let replayPpCancel = null;
  const gradeColors = {SS:"#f5cd39",S:"#f5cd39",A:"#76d000",B:"#d5b346",C:"#ca8c68",D:"#cb6a73",SSH:"#d7e3ed",SH:"#d7e3ed"};
  const resultLabels = {"300":"GREAT","100":"OK","50":"MEH","MISS":t("ПРОМАХИ"),"MAX":"MAX","200":"GOOD","TINY MISS":"TINY MISS"};

  function replayPpParameters(replay, chart) {
    const c = replay.counts;
    const options = {mods:replay.modSettings || replay.legacyMods, lazer:window.VipReplay.scoring(replay).client==="lazer", combo:replay.maxCombo,
      n300:c.count300, n100:c.count100, n50:c.count50, nGeki:c.countGeki, nKatu:c.countKatu, misses:c.countMiss};
    if(replay.mode===0 && options.lazer){
      options.largeTickHits=replay.statistics?.large_tick_hit || 0;
      options.smallTickHits=replay.statistics?.small_tick_hit || 0;
      options.sliderEndHits=replay.statistics?.slider_tail_hit || 0;
    }
    // A failed/partial recording must not use objects never reached.
    // Catch's score includes nested fruit rather than top-level objects.
    if (replay.mode !== 2) options.passedObjects = c.count300+c.count100+c.countMiss+(replay.mode===0?c.count50:replay.mode===3?c.count50+c.countGeki+c.countKatu:0);
    const mods=(replay.modSettings || replay.mods.map(acronym=>({acronym}))).map(mod=>({...mod}));
    if(replay.client!=="lazer" && !mods.some(mod=>mod.acronym==="CL"))mods.push({acronym:"CL"});
    const score={ruleset_id:replay.mode,mods,max_combo:replay.maxCombo,accuracy:window.VipReplay.accuracy(replay)/100,
      legacy_total_score:replay.client!=="lazer" ? replay.totalScore : 0,
      statistics:replay.statistics || {great:c.count300,ok:c.count100,meh:c.count50,miss:c.countMiss},
      maximum_statistics:replay.maximumStatistics || {great:chart.hitObjects.length},
      beatmap:{ar:chart.difficulty.ar,accuracy:chart.difficulty.od,cs:chart.difficulty.cs,drain:chart.difficulty.hp,mode_int:replay.mode}};
    return {options,score};
  }

  let livePpWorker=null,livePpPending=null,livePpBusy=false,livePpKey=null,livePpTimer=0,livePpTimeout=0,livePpEpoch=0;
  const livePpCache=new Map();
  let mapPreviewPpWorker = null;
  let mapPreviewPpTimer = 0;
  let mapPreviewPpTimeout = 0;
  let mapPreviewPpGeneration = 0;
  let mapPreviewPpReady = false;
  let mapPreviewPpBusy = false;
  let mapPreviewPpPending = null;
  let mapPreviewPpCurrentKey = null;
  let mapPreviewPpLastSentAt = 0;
  function mapPreviewPassedObjectCount(chart, time) {
    const objects=chart?.hitObjects||[],ends=chart?.runtimeEndIndex;
    if(Array.isArray(ends)&&ends.length===objects.length){
      let low=0,high=ends.length;
      while(low<high){const middle=(low+high)>>>1;if(Number(ends[middle])<=time)low=middle+1;else high=middle;}
      return low;
    }
    let passed=0;
    for(const object of objects){
      const start=Number(object.time)||0,end=Math.max(start,Number(object.endTime)||start);
      if(end>time)break;
      passed++;
    }
    return passed;
  }
  function paintMapPreviewPp(pp) {
    const valid=Number.isFinite(pp)&&pp>=0;
    $("#mapPreviewPpValue").textContent=valid?`${pp.toFixed(2)} pp`:"— pp";
    if(valid)canvas.dataset.mapPreviewPp=String(pp);else delete canvas.dataset.mapPreviewPp;
  }
  function pumpMapPreviewPp() {
    if(!mapPreviewPpReady||mapPreviewPpBusy||!mapPreviewPpPending||!mapPreviewPpWorker)return;
    const delay=Math.max(0,350-(performance.now()-mapPreviewPpLastSentAt));
    if(delay){if(!mapPreviewPpTimer)mapPreviewPpTimer=setTimeout(()=>{mapPreviewPpTimer=0;pumpMapPreviewPp();},delay);return;}
    const request=mapPreviewPpPending;mapPreviewPpPending=null;mapPreviewPpBusy=true;mapPreviewPpLastSentAt=performance.now();
    clearTimeout(mapPreviewPpTimeout);
    mapPreviewPpTimeout=setTimeout(()=>{
      mapPreviewPpTimeout=0;
      if(request.generation!==mapPreviewPpGeneration||mapPreviewPpWorker!==request.worker)return;
      request.worker.terminate();mapPreviewPpWorker=null;mapPreviewPpReady=false;mapPreviewPpBusy=false;mapPreviewPpPending=null;
      paintMapPreviewPp(null);$("#mapPreviewPp").title=t("Не вдалося обчислити локальний PP для цієї карти");
    },20000);
    request.worker.postMessage({type:"map-preview-live-progress",generation:request.generation,key:request.key,passedObjects:request.passedObjects});
  }
  function queueMapPreviewPp(time) {
    if(!mapPreviewPpWorker||!mapPreviewPpReady||!state.chart||state.replay||disposed)return;
    const passedObjects=mapPreviewPassedObjectCount(state.chart,time),key=`${mapPreviewPpGeneration}:${passedObjects}`;
    if(key===mapPreviewPpCurrentKey)return;
    mapPreviewPpCurrentKey=key;mapPreviewPpPending={generation:mapPreviewPpGeneration,passedObjects,key,worker:mapPreviewPpWorker};
    pumpMapPreviewPp();
  }
  function updateMapPreviewPp() {
    const generation=++mapPreviewPpGeneration,panel=$("#mapPreviewPp"),chart=state.chart;
    clearTimeout(mapPreviewPpTimer);mapPreviewPpTimer=0;clearTimeout(mapPreviewPpTimeout);mapPreviewPpTimeout=0;
    mapPreviewPpWorker?.terminate();mapPreviewPpWorker=null;mapPreviewPpReady=false;mapPreviewPpBusy=false;mapPreviewPpPending=null;mapPreviewPpCurrentKey=null;mapPreviewPpLastSentAt=0;
    if(!chart||state.replay||disposed){panel.hidden=true;delete canvas.dataset.mapPreviewPp;return;}
    panel.hidden=false;paintMapPreviewPp(null);
    const mode=Number(chart.mode)||0;
    const mods=["HD","HR","DT","NC","HT","EZ","MR"].filter(mod=>state.mods.has(mod));
    if(mods.includes("HR")){const easyIndex=mods.indexOf("EZ");if(easyIndex>=0)mods.splice(easyIndex,1);}
    if(mods.includes("NC")&&!mods.includes("DT"))mods.push("DT");
    $("#mapPreviewPpMods").textContent=`${mods.join("")||"NM"} · ${rulesetViewer?.modes?.[mode]||"osu!"}`;
    panel.title=t("PP за вже пройдені ноти; симуляція ідеальних 300, не прогноз фактичних влучань");
    mapPreviewPpTimer=setTimeout(()=>{
      mapPreviewPpTimer=0;
      if(generation!==mapPreviewPpGeneration||state.chart!==chart||state.replay||disposed)return;
      try{
        const worker=mapPreviewPpWorker=new Worker("./replay-result-worker.js",{type:"module"}),difficulty=chart.difficulty||{};
        worker.onmessage=({data})=>{
          if(generation!==mapPreviewPpGeneration||worker!==mapPreviewPpWorker)return;
          if(data.type==="map-preview-live-ready"){
            clearTimeout(mapPreviewPpTimeout);mapPreviewPpTimeout=0;mapPreviewPpReady=true;
            queueMapPreviewPp(displayedMapTime(state.currentTime,false));return;
          }
          if(data.type==="map-preview-live-error"){
            clearTimeout(mapPreviewPpTimeout);mapPreviewPpTimeout=0;worker.terminate();mapPreviewPpWorker=null;mapPreviewPpReady=false;mapPreviewPpBusy=false;
            paintMapPreviewPp(null);panel.title=t("Не вдалося обчислити локальний PP для цієї карти");return;
          }
          if(data.type!=="map-preview-live-result")return;
          clearTimeout(mapPreviewPpTimeout);mapPreviewPpTimeout=0;mapPreviewPpBusy=false;
          if(data.key===mapPreviewPpCurrentKey)paintMapPreviewPp(data.pp);
          pumpMapPreviewPp();
        };
        worker.onerror=()=>{
          if(generation!==mapPreviewPpGeneration||worker!==mapPreviewPpWorker)return;
          clearTimeout(mapPreviewPpTimeout);mapPreviewPpTimeout=0;mapPreviewPpBusy=false;mapPreviewPpReady=false;worker.terminate();mapPreviewPpWorker=null;paintMapPreviewPp(null);
          panel.title=t("Не вдалося обчислити локальний PP для цієї карти");
        };
        mapPreviewPpTimeout=setTimeout(()=>{
          mapPreviewPpTimeout=0;if(generation!==mapPreviewPpGeneration||worker!==mapPreviewPpWorker)return;
          worker.terminate();mapPreviewPpWorker=null;mapPreviewPpReady=false;paintMapPreviewPp(null);panel.title=t("Не вдалося обчислити локальний PP для цієї карти");
        },20000);
        const workerMods=mods.map(acronym=>({acronym}));
        if(mode===0&&!workerMods.some(mod=>mod.acronym==="CL"))workerMods.push({acronym:"CL"});
        worker.postMessage({type:"map-preview-live-init",generation,osuSource:serializeChartForRosu(chart),mode,mods:workerMods,
          difficulty:{ar:difficulty.ar,od:difficulty.od,cs:difficulty.cs,hp:difficulty.hp}});
      }catch{clearTimeout(mapPreviewPpTimeout);mapPreviewPpTimeout=0;mapPreviewPpWorker?.terminate();mapPreviewPpWorker=null;mapPreviewPpReady=false;paintMapPreviewPp(null);}
    },120);
  }

  function resetLiveReplayPp() {
    clearTimeout(livePpTimer);clearTimeout(livePpTimeout);livePpTimer=livePpTimeout=0;
    livePpWorker?.terminate();livePpWorker=null;livePpBusy=false;livePpPending=null;livePpKey=null;livePpCache.clear();
    $("#replayLivePp").textContent="— pp";
    delete canvas.dataset.replayLivePp;
  }
  function startLiveReplayPp(replay, chart) {
    resetLiveReplayPp();
    try {
      const worker=livePpWorker=new Worker("./replay-result-worker.js",{type:"module"});
      livePpBusy=true;
      const fail=()=>{if(livePpWorker===worker)resetLiveReplayPp();};
      livePpTimeout=setTimeout(fail,20000);worker.onerror=fail;
      worker.onmessage=({data})=>{
        if(worker!==livePpWorker)return;
        clearTimeout(livePpTimeout);livePpBusy=false;
        if(data.type==="live-result"){
          livePpCache.set(data.key,data.pp);
          while(livePpCache.size>64)livePpCache.delete(livePpCache.keys().next().value);
          if(data.key===livePpKey || data.epoch===livePpEpoch)paintLiveReplayPp(data.pp);
        }
        pumpLiveReplayPp();
      };
      worker.postMessage({type:"init-live",osuSource:serializeChartForRosu(chart),...replayPpParameters(replay,chart)});
    } catch { resetLiveReplayPp(); }
  }
  function paintLiveReplayPp(pp) {
    $("#replayLivePp").textContent=Number.isFinite(pp)?`${pp.toFixed(2)} pp`:"— pp";
    canvas.dataset.replayLivePp=Number.isFinite(pp)?String(pp):"";
  }
  function queueLiveReplayPp(progress) {
    if(!livePpWorker)return;
    const key=`${progress.index}|${progress.source||"inputs"}`;
    if(key===livePpKey)return;
    livePpKey=key;
    if(livePpCache.has(key)){livePpPending=null;paintLiveReplayPp(livePpCache.get(key));return;}
    livePpPending={key,snapshot:progress,epoch:livePpEpoch};
    if(!livePpTimer)livePpTimer=setTimeout(()=>{livePpTimer=0;pumpLiveReplayPp();},350);
  }
  function pumpLiveReplayPp() {
    if(!livePpWorker||livePpBusy||!livePpPending||livePpTimer)return;
    const request=livePpPending;livePpPending=null;livePpBusy=true;
    livePpTimeout=setTimeout(resetLiveReplayPp,20000);
    livePpWorker.postMessage({type:"live-progress",...request});
  }

  function calculateReplayPp(replay, chart) {
    replayPpCancel?.();
    replayPpTask = new Promise(resolve => {
      let worker, timer, settled=false;
      const finish = pp => {if(settled)return;settled=true;clearTimeout(timer);worker?.terminate();replayPpCancel=null;resolve(pp);};
      replayPpCancel = () => finish(null);
      try {
        const {options,score}=replayPpParameters(replay,chart);
        worker = new Worker("./replay-result-worker.js", {type:"module"});
        timer = setTimeout(() => finish(null),20000);
        worker.onmessage = ({data}) => finish({pp:Number.isFinite(data.pp) && data.pp >= 0 ? data.pp : null, fcPp:Number.isFinite(data.fcPp) && data.fcPp >= 0 ? data.fcPp : null, maxCombo:Number.isFinite(data.maxCombo) && data.maxCombo > 0 ? data.maxCombo : null, fullCombo:typeof data.fullCombo === "boolean" ? data.fullCombo : null});
        worker.onerror = () => finish(null);
        worker.postMessage({type:"calculate",osuSource:serializeChartForRosu(chart),options,score});
      } catch {finish(null);}
    }).then(pp => {
      if (state.replay !== replay || disposed) return;
      state.replayPp = pp?.pp ?? null;
      state.replayFcPp = pp?.fcPp ?? null;
      state.replayMapMaxCombo = pp?.maxCombo ?? null;
      state.replayFullCombo = pp?.fullCombo ?? null;
      if (!$("#replayResult").hidden) renderReplayResult();
    });
    return replayPpTask;
  }

  function matchingPageScore(replay) {
    const score = viewerPageContext?.score;
    const modern=window.VipReplay.scoring(replay).client==="lazer";
    const sameMap = score?.beatmap?.checksum && replay.beatmapHash
      ? String(score.beatmap.checksum).toLowerCase() === replay.beatmapHash
      : score?.beatmap?.id && String(score.beatmap.id) === String(state.chart?.metadata?.beatmapId);
    if (!score || !sameMap || String(modern?score.id:score.legacy_score_id) !== String(modern?replay.soloScoreId:replay.onlineId)
      || score.user?.username?.toLowerCase() !== replay.playerName.toLowerCase() || Number(modern?score.total_score:score.legacy_total_score) !== replay.totalScore || Number(score.max_combo) !== replay.maxCombo) return null;
    const normalizeMods = mods => mods.filter(m => (modern || m !== "CL") && !(m === "DT" && mods.includes("NC"))).sort().join(",");
    if (!Array.isArray(score.mods) || normalizeMods(score.mods.map(m => m.acronym)) !== normalizeMods(replay.mods)) return null;
    const c = replay.counts, stats = score.statistics || {};
    const fields = replay.mode === 3 ? [["perfect",c.countGeki],["great",c.count300],["good",c.countKatu],["ok",c.count100],["meh",c.count50],["miss",c.countMiss]]
      : replay.mode === 2 ? [["great",c.count300],["large_tick_hit",c.count100],["small_tick_hit",c.count50],["small_tick_miss",c.countKatu],["miss",c.countMiss]]
      : [["great",c.count300],["ok",c.count100],["meh",c.count50],["miss",c.countMiss]];
    if (modern && replay.mode===0) for (const key of ["large_tick_hit","large_tick_miss","small_tick_hit","small_tick_miss","slider_tail_hit"]) {
      if (Number(stats[key] || 0) !== Number(replay.statistics?.[key] || 0)) return null;
    }
    if (modern && (!Number.isFinite(score.accuracy) || Math.abs(score.accuracy*100-window.VipReplay.accuracy(replay))>.0001)) return null;
    return fields.every(([key,value]) => Number(stats[key] || 0) === value) ? score : null;
  }

  function profileImageUrl(value) {
    try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password && ["a.ppy.sh","assets.ppy.sh"].includes(url.hostname) ? url.href : null; } catch { return null; }
  }

  function resultBackgroundUrl(value) {
    if (typeof value !== "string" || value.length>8*1024*1024) return null;
    if (/^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(value)) return value;
    try {const url=new URL(value);return ["https:","http:"].includes(url.protocol) && !url.username && !url.password ? url.href : null;} catch {return null;}
  }
  function resultMapStatus(replay,score) {
    const set=viewerPageContext?.map, metadata=state.chart.metadata||{};
    const current=set?.beatmaps?.find(map=>String(map.id)===String(metadata.beatmapId));
    const status=score?.status || (String(set?.id)===String(metadata.beatmapSetId) && current?.checksum===replay.beatmapHash ? set.status : null);
    return ["ranked","approved","loved","qualified","pending","wip","graveyard"].includes(status)?status.toUpperCase():"LOCAL";
  }
  const gradeImageUrl = grade => `./assets/results/grade-${grade}.png`;
  const countryFlagUrl = code => /^[A-Z]{2}$/.test(code || "") ? "https://osu.ppy.sh/assets/images/flags/" + [...code].map(char=>(127397+char.charCodeAt(0)).toString(16)).join("-") + ".svg" : null;
  const smallGradeUrl = grade => `./assets/results/grade-small-${grade}.svg`;
  const resultModIcons = new Set(["HD","DT","NC","HT","NF","EZ","HR","FL","SO","CL"]);
  function resultLastVisit(value) {
    const time=Date.parse(value),seconds=Math.max(0,Math.round((Date.now()-time)/1000));
    if (!Number.isFinite(time)) return "";
    const unit=seconds<3600?"minute":seconds<86400?"hour":"day",divisor=unit==="minute"?60:unit==="hour"?3600:86400;
    return t("Останній візит")+" " + new Intl.RelativeTimeFormat(i18n.locale,{numeric:"always"}).format(-Math.floor(seconds/divisor),unit);
  }

  function replayHasFullCombo(replay) {
    if (replay.counts.countMiss > 0) return false;
    if (replay.mode===0 && replay.counts.count300+replay.counts.count100+replay.counts.count50!==state.chart.hitObjects.length) return false;
    if (state.replayMapMaxCombo > 0 && replay.maxCombo >= state.replayMapMaxCombo) return true;
    if (replay.mode===0 && !window.VipReplay.scoring(replay).sliderAccuracy) {
      const p=state.replayRuntime.progress(replay.durationMs + (Number(state.chart.formatVersion) < 5 ? 24 : 0));
      const complete=replay.counts.count300+replay.counts.count100+replay.counts.count50===state.chart.hitObjects.length;
      // Prefer reconstructed breaks only when every recorded judgement and
      // maximum combo agree. Tail losses do not count as stable/Classic breaks.
      if (complete && p.maxCombo===replay.maxCombo && ["count300","count100","count50","countMiss"].every(key=>p.counts[key]===replay.counts[key])) return p.sliderBreaks===0;
    }
    return state.replayFullCombo===true || state.replayMapMaxCombo==null && replay.perfect===true;
  }

  function recordedResult() {
    const replay = state.replay;
    if (!replay) return null;
    const metadata = state.chart.metadata || {}, counts = replay.counts;
    const statistics = [["300", counts.count300], ["100", counts.count100], ["50", counts.count50], ["MISS", counts.countMiss]];
    if (replay.mode === 1) statistics.splice(2,1);
    if (replay.mode === 3) statistics.unshift(["MAX", counts.countGeki], ["200", counts.countKatu]);
    else if (replay.mode === 2) statistics.push(["TINY MISS", counts.countKatu]);
    const date = window.VipReplay.playedAt(replay), score = matchingPageScore(replay);
    const profile = viewerPageContext?.users?.find(user => String(user.username).toLowerCase() === replay.playerName.toLowerCase()) || score?.user;
    // osu!web's score heading shows the map's base rating, while the toolbar
    // continues to show the difficulty with replay mods applied.
    const stars = Number.isFinite(score?.beatmap?.difficulty_rating) ? score.beatmap.difficulty_rating : Number(canvas.dataset.starRating);
    const owners=score?.beatmap?.owners?.map(owner=>owner.username).filter(name=>typeof name==="string").join(` ${t("і")} `);
    const displayedMods=(score?.mods?.map(mod=>mod.acronym) || replay.mods || []).filter(m=>!(m==="CL" && replay.client!=="lazer"));
    return {mapTitle:metadata.title || t("Мапа"),artist:metadata.artist || "Unknown",modeId:replay.mode,client:replay.client === "lazer"?"Lazer":"Stable",views:Number.isFinite(score?.replay_views)?score.replay_views:null,player:replay.playerName || t("Гравець"), title:`${metadata.title || t("Мапа")} ${t("від")} ${metadata.artist || "Unknown"}`,
      version:score?.beatmap?.version || metadata.version || state.difficulty?.version || "", creator:metadata.creator || "", owners,
      mode:rulesetViewer.modes[replay.mode], mods:displayedMods.filter(m => m !== "DT" || !displayedMods.includes("NC")).join(" ") || "NM",
      score:Number(replay.totalScore).toLocaleString(i18n.locale), accuracy:window.VipReplay.accuracy(replay).toLocaleString(i18n.locale,{minimumFractionDigits:2,maximumFractionDigits:2})+"%",
      combo:replay.maxCombo+"×", statistics, labels:replay.mode === 2 ? {...resultLabels,"300":t("ФРУКТИ"),"100":t("КРАПЛІ"),"50":t("МАЛІ КРАПЛІ"),"TINY MISS":t("МАЛІ ПРОМАХИ")} : resultLabels, grade:window.VipReplay.grade(replay),
      date:date ? new Intl.DateTimeFormat(i18n.locale,{dateStyle:"long",timeStyle:"short",timeZone:"Europe/Kyiv"}).format(date).replace(" о ",", ") : t("Не записано"),
      starRating:stars, stars:Number.isFinite(stars) ? stars.toFixed(2)+"★" : "—★", cover:state.difficulty?.backgroundUrl || null,
      pp:score && Number.isFinite(score.pp) ? score.pp : state.replayPp, official:Boolean(score), globalRank:score?.rank_global, fcPp:Number.isFinite(score?.pp) && state.replayFcPp < score.pp-0.5 ? null : state.replayFcPp, fullCombo:replayHasFullCombo(replay), status:resultMapStatus(replay,score),
      coverOverlay:viewerPageContext?.presentation?.coverOverlay || "#171c20bf",profileOverlay:viewerPageContext?.presentation?.profileOverlay || "#1c242bb3",
      timing:state.replayRuntime.timing(replay.durationMs + (Number(state.chart.formatVersion) < 5 ? 24 : 0)), background:resultBackgroundUrl(viewerPageContext?.background?.url),
      lastVisit:resultLastVisit(profile?.last_visit),supporter:profile?.is_supporter === true,online:typeof profile?.is_online === "boolean"?profile.is_online:null, team:profile?.team?{name:String(profile.team.name || "").slice(0,96),flag:profileImageUrl(profile.team.flag_url)}:null,
      avatar:profileImageUrl(profile?.avatar_url), profileCover:profileImageUrl(profile?.cover?.url), country: /^[A-Z]{2}$/.test(profile?.country_code || "") ? profile.country_code : null};
  }

  function renderReplayResult() {
    const result = recordedResult(); if (!result) return;
    const heading=$("#replayResultTitle");heading.textContent=result.mapTitle;
    const artist=document.createElement("span");artist.textContent=` ${t("від")} ${result.artist}`;heading.append(artist);
    $("#replayResultMap").textContent = result.owners ? t("{version} гостова складність від {owners}", {version:result.version, owners:result.owners}) : t("{version} · створена {creator}", {version:result.version, creator:result.creator});
    setDifficultyModeMark($("#replayResultModeMark"),result.modeId,"#fff");
    $("#replayResultStars").textContent = result.stars;
    $("#replayResultStars").style.backgroundColor = difficultyStarColor(result.starRating);
    $("#replayResultStars").style.color = difficultyStarTextColor(result.starRating);
    $("#replayResultPlayer").textContent = result.player;
    const mods=$("#replayResultMods");mods.textContent="";
    for (const name of result.mods.split(" ").filter(name=>name!=="NM")) {
      const badge=document.createElement("span");badge.className="score-mod";badge.title=name;badge.setAttribute("aria-label",name);
      if (resultModIcons.has(name)) badge.style.setProperty("--mod-icon",`url(${JSON.stringify(`./assets/results/mod-${name}.svg`)})`);
      else {const text=document.createElement("span");text.textContent=name;badge.append(text);badge.classList.add("score-mod--text");}
      if (["EZ","NF","HT"].includes(name)) {badge.style.backgroundColor="#88b300";badge.style.color="#233300";}
      else if (["SO","CL"].includes(name)) {badge.style.backgroundColor="#9966ff";badge.style.color="#302060";}
      mods.append(badge);
    }
    $("#replayResultClient").textContent=result.client;
    $("#replayResultViewsLabel").hidden=$("#replayResultViews").hidden=result.views==null;
    $("#replayResultViews").textContent=result.views==null?"":t("{count} разів", {count:result.views.toLocaleString(i18n.locale)});
    $("#replayResultDate").textContent = result.date;
    $("#replayResultMode").textContent = result.mode;
    $("#replayResultScore").textContent = result.score;
    $("#replayResultAccuracy").textContent = result.accuracy;
    $("#replayResultCombo").textContent = result.combo;
    $("#replayResultPp").textContent = result.pp == null ? "—" : Math.round(result.pp).toLocaleString(i18n.locale);
    $("#replayResultPpLabel").textContent = result.official ? "pp" : t("pp · розрахунок");
    $("#replayResultPpLabel").title = result.official ? t("Із поточної сторінки того самого результату osu!") : t("{engine} · моди та оцінки з .osr; може відрізнятися від офіційного pp", {engine:result.modeId===0?t("Локальний Live v19"):t("Локальний rosu-pp 4.0.1")});
    $("#replayResultGlobal").hidden = !Number.isFinite(result.globalRank);
    $("#replayResultGlobalValue").textContent = `#${Number(result.globalRank).toLocaleString(i18n.locale)}`;
    $("#replayResultFc").hidden=result.fullCombo || result.fcPp==null;
    $("#replayResultFcPp").textContent=result.fcPp==null?"—pp":Math.round(result.fcPp).toLocaleString(i18n.locale)+"pp";
    $("#replayResultStatus").textContent=result.status;
    $("#replayResultStatus").dataset.status=result.status.toLowerCase();
    const grade = $("#replayResultGrade"); grade.textContent=result.grade.replace("H","");grade.style.backgroundImage=`url(${JSON.stringify(gradeImageUrl(result.grade))})`;grade.title=result.grade;grade.setAttribute("aria-label",t("Ранг {grade}", {grade:result.grade}));
    const ranks = $("#replayResultRanks"); ranks.textContent = "";
    const order=["SS","S","A","B","C","D"],active=order.indexOf(result.grade.replace("H",""));
    for (const [i,name] of order.entries()) {const item=document.createElement("span");item.textContent=name;item.style.backgroundImage=`url(${JSON.stringify(smallGradeUrl(name))})`;item.classList.toggle("is-active",i===active);item.classList.toggle("is-passed",i>active);ranks.append(item);}
    $("#replayScoreBody").style.backgroundImage=result.cover?`linear-gradient(${result.coverOverlay},${result.coverOverlay}),url(${JSON.stringify(result.cover)})`:"none";
    $("#replayResult").style.setProperty("--result-background",result.background||result.cover?`url(${JSON.stringify(result.background||result.cover)})`:"none");
    $("#replayResultProfile").style.backgroundImage = result.profileCover || result.cover ? `linear-gradient(${result.profileOverlay},${result.profileOverlay}),url(${JSON.stringify(result.profileCover || result.cover)})` : "none";
    $("#replayResultProfileName").textContent=result.player;
    $("#replayResultProfileNote").textContent=result.online===true?t("В мережі"):result.online===false?t("Не в мережі"):t("Локальний реплей");
    $("#replayResultOnline").classList.toggle("is-online",result.online===true);
    $("#replayResultOnline").hidden=result.online==null;
    $("#replayResultLastVisit").textContent=result.lastVisit;
    $("#replayResultLastVisit").hidden=!result.lastVisit || result.online===true;
    const flags=$("#replayResultFlags");flags.textContent="";
    if(result.country){const flag=document.createElement("img");flag.className="score-country-flag";flag.dataset.country=result.country;flag.src=countryFlagUrl(result.country);flag.alt=result.country;flags.append(flag);}
    if(result.supporter){const badge=document.createElement("span");badge.className="score-profile__supporter";badge.textContent="♥";badge.title="osu!supporter";badge.setAttribute("aria-label","osu!supporter");flags.append(badge);}
    if(result.country)flags.title=result.country;
    if(result.team?.flag){const img=document.createElement("img");img.src=result.team.flag;img.alt=result.team.name;img.title=result.team.name;flags.append(img);}
    const timing=$("#replayResultTiming");timing.hidden=result.timing.ur==null;
    timing.textContent=`Unstable Rate: ${result.timing.ur?.toFixed(2)??"—"} · ${t("Похибка")}: ${result.timing.mean>=0?"+":""}${result.timing.mean.toFixed(2)} ms${modClockRate()!==1 && result.timing.ur!=null?` · cv. UR: ${(result.timing.ur/modClockRate()).toFixed(2)}`:""}`;
    const avatar = $("#replayResultAvatar"); avatar.textContent=result.player.slice(0,1).toUpperCase();
    if (result.avatar) { const image=document.createElement("img"); image.src=result.avatar; image.alt=""; image.addEventListener("error",()=>image.remove(),{once:true}); avatar.append(image); }
    const container=$("#replayResultCounts"); container.textContent="";
    for (const [label,value] of result.statistics) { const card=document.createElement("div"), key=document.createElement("small"), total=document.createElement("strong"); card.dataset.resultLabel=label; key.textContent=result.labels[label]; total.textContent=value.toLocaleString(i18n.locale); card.append(key,total); container.append(card); }
    container.classList.toggle("has-extra-results", result.statistics.length > 4);
    container.style.gridTemplateColumns=`repeat(${result.statistics.length},minmax(0,1fr))`;
  }

  function showReplayResult() {
    if (!state.replay) return;
    pausePlayback();
    const panel=$("#replayResult");
    if (panel.hidden) focusBeforeResult=document.activeElement;
    updateReplayProgress(displayedMapTime(state.currentTime,false));
    renderReplayResult(); panel.hidden=false;
    $("#replayResultSave").focus({preventScroll:true});
  }

  function hideReplayResult(restoreFocus = true) {
    const panel=$("#replayResult"); if (!panel || panel.hidden) return;
    panel.hidden=true;
    if (restoreFocus && focusBeforeResult?.isConnected) focusBeforeResult.focus({preventScroll:true});
    focusBeforeResult=null;
  }

  async function resultImage(url) {
    if (!url) return null;
    let objectUrl;
    try {
      // The extension's permitted fetch can read public avatars even when the
      // image server omits canvas CORS headers. Decode a local blob for PNG.
      const response=await window.fetch(url,{credentials:"omit",signal:AbortSignal.timeout(5000)});
      if (!response.ok || Number(response.headers.get("content-length"))>8*1024*1024) return null;
      const blob=await response.blob();if(!blob.size || blob.size>8*1024*1024)return null;
      objectUrl=URL.createObjectURL(blob);const image=new Image();image.src=objectUrl;await image.decode();return image;
    } catch {return null;}
    finally {if(objectUrl)URL.revokeObjectURL(objectUrl);}
  }

  async function saveReplayResult() {
    if (!state.replay) return;
    const replay=state.replay,button=$("#replayResultSave");button.disabled=true;
    try {
      await Promise.all([replayResultFontsTask,document.fonts.ready,replayPpTask]);
      if (state.replay !== replay || disposed) return;
      renderReplayResult();
      await document.fonts.ready;
      const result=recordedResult(),card=$(".replay-result__card"),bounds=card.getBoundingClientRect();
      const timing=$("#replayResultTiming"),timingBounds=timing.getBoundingClientRect();
      // Use the displayed card's geometry and computed fonts so PNG and dialog
      // cannot drift into two independently styled scoreboards.
      const output=document.createElement("canvas"),scale=2;
      const height=Math.max(bounds.height,timing.hidden?0:timingBounds.bottom-bounds.top)+18;
      output.width=Math.ceil(bounds.width*scale);output.height=Math.ceil(height*scale);
      const ctx=output.getContext("2d");ctx.scale(scale,scale);
      const box=el=>{const r=el.getBoundingClientRect();return {x:r.left-bounds.left,y:r.top-bounds.top,w:r.width,h:r.height};};
      const imageFill=(image,r)=>{const ratio=Math.max(r.w/image.width,r.h/image.height);ctx.drawImage(image,r.x+(r.w-image.width*ratio)/2,r.y+(r.h-image.height*ratio)/2,image.width*ratio,image.height*ratio);};
      const imageFit=(image,r)=>{const ratio=Math.min(r.w/image.width,r.h/image.height);ctx.drawImage(image,r.x+(r.w-image.width*ratio)/2,r.y+(r.h-image.height*ratio)/2,image.width*ratio,image.height*ratio);};
      const rounded=(el,image=null,overlay=null)=>{
        const r=box(el),style=getComputedStyle(el);ctx.save();ctx.beginPath();ctx.roundRect(r.x,r.y,r.w,r.h,[style.borderTopLeftRadius,style.borderTopRightRadius,style.borderBottomRightRadius,style.borderBottomLeftRadius].map(value=>parseFloat(value)||0));ctx.clip();
        if(image)imageFill(image,r);ctx.fillStyle=overlay || style.backgroundColor;ctx.fillRect(r.x,r.y,r.w,r.h);ctx.restore();
        if(parseFloat(style.borderTopWidth)>0){ctx.strokeStyle=style.borderTopColor;ctx.lineWidth=parseFloat(style.borderTopWidth);ctx.stroke();}
      };
      const imageNodes=[...card.querySelectorAll("img")];
      const grades=[...$("#replayResultRanks").children];
      const svgNodes=[...card.querySelectorAll("svg")];
      const [background,cover,profileCover,grade,badgeMask,...images]=await Promise.all([
        resultImage(result.background || result.cover),resultImage(result.cover),resultImage(result.profileCover || result.cover),resultImage(gradeImageUrl(result.grade)),resultImage("./assets/results/mod-badge.svg"),
        ...imageNodes.map(el=>resultImage(el.src)),...grades.map(el=>resultImage(smallGradeUrl(el.textContent))),
        ...svgNodes.map(el=>{const svg=el.cloneNode(true);svg.setAttribute("xmlns","http://www.w3.org/2000/svg");const style=getComputedStyle(el);svg.style.color=style.color;svg.style.fill=style.fill;svg.style.stroke=style.stroke;svg.style.strokeWidth=style.strokeWidth;svg.style.strokeLinejoin=style.strokeLinejoin;svg.style.strokeLinecap=style.strokeLinecap;const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:"image/svg+xml"}));return resultImage(url).finally(()=>URL.revokeObjectURL(url));}),
        ...[...$("#replayResultMods").children].map(el=>resultImage(resultModIcons.has(el.title)?`./assets/results/mod-${el.title}.svg`:null))
      ]);
      ctx.fillStyle="#27282b";ctx.fillRect(0,0,bounds.width,height);
      if(background){imageFill(background,{x:-bounds.left,y:-bounds.top,w:innerWidth,h:innerHeight});ctx.fillStyle="#16192133";ctx.fillRect(0,0,bounds.width,height);}
      rounded(card);rounded($("#replayScoreInfo"));
      rounded($("#replayScoreBody"),cover,result.coverOverlay);rounded($("#replayResultProfile"),profileCover,result.profileOverlay);rounded($(".score-statistics"));rounded($("#replayResultAvatar"));
      for(const el of card.querySelectorAll(".score-star,.score-fc,.score-global>span,.replay-result__metrics small,.replay-result__counts small,.score-profile__supporter")) if(!el.closest("[hidden]"))rounded(el);
      if(grade)imageFit(grade,box($("#replayResultGrade")));
      let offset=0;
      imageNodes.forEach(el=>{const image=images[offset++];if(image){ctx.save();const r=box(el);ctx.beginPath();ctx.roundRect(r.x,r.y,r.w,r.h,parseFloat(getComputedStyle(el).borderTopLeftRadius)||6);ctx.clip();imageFit(image,r);ctx.restore();}});
      grades.forEach(el=>{const image=images[offset++];if(image){ctx.globalAlpha=Number(getComputedStyle(el).opacity);imageFit(image,box(el));ctx.globalAlpha=1;}});
      svgNodes.forEach(el=>{const image=images[offset++];if(image)imageFit(image,box(el));});
      const tinted=(image,r,color)=>{if(!image)return;const layer=document.createElement("canvas");layer.width=Math.ceil(r.w*scale);layer.height=Math.ceil(r.h*scale);const paint=layer.getContext("2d");paint.drawImage(image,0,0,layer.width,layer.height);paint.globalCompositeOperation="source-in";paint.fillStyle=color;paint.fillRect(0,0,layer.width,layer.height);ctx.drawImage(layer,r.x,r.y,r.w,r.h);};
      for(const el of $("#replayResultMods").children){const style=getComputedStyle(el),r=box(el);tinted(badgeMask,r,style.backgroundColor);tinted(images[offset++],r,style.color);}
      const online=$("#replayResultOnline");
      if(!online.hidden){const r=box(online);ctx.beginPath();ctx.arc(r.x+r.w/2,r.y+r.h/2,10.5,0,Math.PI*2);ctx.strokeStyle=result.online?"#b3d944":"#000";ctx.lineWidth=4;ctx.stroke();}
      const drawText=node=>{
        const el=node.parentElement;if(!node.textContent.trim() || !el || el.closest("[hidden],button,svg") || imageNodes.some((img,i)=>img.parentElement===el && images[i]))return;
        const style=getComputedStyle(el);if(parseFloat(style.fontSize)<=0)return;
        ctx.font=`${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;ctx.fillStyle=style.color;ctx.textBaseline="alphabetic";
        // A Range preserves the browser's wrapping and mixed inline font sizes.
        const range=document.createRange(),lines=[];
        for(let i=0;i<node.length;i++){range.setStart(node,i);range.setEnd(node,i+1);const r=range.getBoundingClientRect();if(!r.width||!r.height)continue;let line=lines.at(-1);if(!line||Math.abs(line.y-r.top)>1){line={x:r.left,y:r.top,h:r.height,text:""};lines.push(line);}line.text+=node.textContent[i];}
        for(const line of lines){const metric=ctx.measureText(line.text),ascent=metric.fontBoundingBoxAscent??metric.actualBoundingBoxAscent,descent=metric.fontBoundingBoxDescent??metric.actualBoundingBoxDescent;ctx.fillText(line.text,line.x-bounds.left,line.y-bounds.top+(line.h-ascent-descent)/2+ascent);}
      };
      const walk=document.createTreeWalker(card,NodeFilter.SHOW_TEXT);while(walk.nextNode())drawText(walk.currentNode);
      if(!timing.hidden){const walk=document.createTreeWalker(timing,NodeFilter.SHOW_TEXT);while(walk.nextNode())drawText(walk.currentNode);}
      const blob=await new Promise(resolve=>output.toBlob(resolve,"image/png"));if(!blob)throw Error(t("Не вдалося створити PNG"));
      const url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download=`osu-replay-${result.player.replace(/[^\p{L}\p{N}_.-]/gu,"_").slice(0,70)}.png`;
      document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);showToast("Скріншот результату збережено");
    } catch(error){showToast(error.message || t("Не вдалося зберегти результат"));}
    finally {button.disabled=false;}
  }

  function drawReplayJudgements(scene, time, mode, radius) {
    if (!state.replayRuntime) return;
    let events = state.replayRuntime.recentJudgements(time);
    // Taiko already draws successful hit sprites in its lane; catch droplets
    // should not cover the playfield in score labels on every falling object.
    if (mode === 1 || mode === 2) events = events.filter(event => event.result === 0);
    if (mode === 3) events = events.slice(-1);
    const runtime = currentSkinRuntime();
    for (const event of events) {
      if (event.result === -1) continue;
      const age = time - event.time, alpha = Math.min(1, (600-age)/220);
      let position = mode === 3 ? {x:256,y:155} : mode === 1 ? {x:88,y:110} : mode === 2 ? {x:event.x,y:310}
        : event.object.kind === "slider" ? visualSliderPosition(event.object, event.time, radius) : visualObjectPosition(event.object, radius);
      if (mode === 0) position = {...position,y:position.y+(event.result===0?age*.045:-Math.min(18,age*.045))};
      const base = (mode===3?"mania-":mode===1?"taiko-":"") + (event.result===320?"hit300g":"hit"+event.result);
      let key = base;
      if (scene.images[base+"-0"]) {
        let frames=0; while (frames<120 && scene.images[base+"-"+frames]) frames++;
        key = base+"-"+Math.min(frames-1,Math.floor(age/1000*(Number(runtime?.config?.animationFramerate)||60)));
      }
      if (scene.images[key]) {
        const size = runtime.logicalSize(key,64), scale = mode===0?.65:mode===3?.75:.43;
        addSprite(scene,key,position,size.width*scale,size.height*scale,"#ffffff",alpha);
      } else if (event.result > 0) addSkinComboNumber(scene,event.result===320?300:event.result,position,24,alpha);
      else { const color="#ff588a"; addCapsule(scene,{x:position.x-9,y:position.y-9},{x:position.x+9,y:position.y+9},4,color,alpha); addCapsule(scene,{x:position.x-9,y:position.y+9},{x:position.x+9,y:position.y-9},4,color,alpha); }
    }
  }

  function updateReplayKeyState(buttons) {
    const value = Number(buttons) & 1048575;
    if (value === lastReplayButtonState) return;
    lastReplayButtonState = value;
    for (const key of document.querySelectorAll("[data-replay-key]")) key.classList.toggle("is-pressed", Boolean(value & Number(key.dataset.replayKey)));
  }

  function clearReplay(showMessage = false, refresh = true) {
    resetLiveReplayPp();
    replayPpCancel?.();
    hideReplayResult(false);
    lastReplayProgressIndex = -1;
    state.pendingReplay = null;
    const active = Boolean(state.replay);
    if (active) pausePlayback();
    state.replay = null; state.replayRuntime = null; state.replaySpeed = 1; state.replayPp = null; state.replayFcPp = null; state.replayMapMaxCombo = null; state.replayFullCombo = null; replayTimingPaint = -Infinity;
    if (state.replayPreviousMods) { state.mods = state.replayPreviousMods; state.replayPreviousMods = null; rules.applyStackingForMods(state.chart, state.mods); }
    lastReplayButtonState = -1;
    updateReplayKeyState(0); updateReplayHud(); syncModControls(); updateActiveMods(); updateModsInUrl();
    for (const key of ["replayPlayer","replayFrames","replayHashVerified","replayPending","replayButtons","replayCombo","replayJudgements","replayProgressSource","replaySliderBreaks","replayNoteLock"]) delete canvas.dataset[key];
    if (active && state.chart) {
      state.duration = Math.min(Math.max(1, Number(state.difficulty.durationMs || state.chart.durationMs)), Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration * 1000 : Infinity);
      updateTimelineBounds(); state.hitsoundEvents = buildHitsoundEvents(state.chart); syncMusicPlaybackSettings(); updateStarRating();
      setupStoryboard();
    }
    updateMapPreviewPp();
    if (refresh) renderCurrentFrame();
    if (showMessage) showToast("Реплей закрито");
  }

  async function responseJson(response) {
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      // The fallback below keeps upstream/proxy errors understandable.
    }
    if (!response.ok) {
      throw new Error(payload?.detail || t("Помилка завантаження: HTTP {status}", {status:response.status}));
    }
    return payload;
  }

  async function fetchDifficulty(manifest, selectedId, operation) {
    if (!manifest?.difficulties?.length) {
      throw new Error(t("У наборі немає складностей для перегляду"));
    }
    const difficulty = manifest.difficulties.find(
      (item) => String(item.beatmapId) === String(selectedId)
    ) || manifest.difficulties[0];
    if (
      manifest.selectedChart
      && String(manifest.selectedBeatmapId) === String(difficulty.beatmapId)
    ) {
      const selectedChart = validateChartPayload(manifest.selectedChart, difficulty);
      return { difficulty, chart: await prepareChartRuntime(selectedChart, operation.signal) };
    }
    const response = await viewerFetch(difficulty.chartUrl, {
      cache: "force-cache",
      signal: operation.signal,
    });
    const payload = validateChartPayload(await responseJson(response), difficulty);
    const chart = await prepareChartRuntime(payload, operation.signal);
    return { difficulty, chart };
  }

  function validateChartPayload(chart, difficulty) {
    if (
      !chart
      || typeof chart !== "object"
      || ![0, 1, 2, 3].includes(Number(chart.mode))
      || !Array.isArray(chart.hitObjects)
      || String(chart.metadata?.beatmapId) !== String(difficulty.beatmapId)
    ) {
      throw new Error(t("Кешований чарт пошкоджений або не відповідає складності"));
    }
    return chart;
  }

  async function applyManifest(manifest, selectedId, operation) {
    let committed = false;
    try {
      let replay = state.pendingReplay, selectedChart = null;
      if (replay) for (const difficulty of manifest.difficulties || []) {
        const chart = manifest.selectedChart && String(manifest.selectedBeatmapId) === String(difficulty.beatmapId)
          ? manifest.selectedChart : await responseJson(await viewerFetch(difficulty.chartUrl, {signal:operation.signal}));
        if (chart.metadata?.beatmapHash === replay.beatmapHash) { selectedId = difficulty.beatmapId; selectedChart = chart; break; }
      }
      if (selectedChart) manifest = {...manifest, selectedBeatmapId:selectedId, selectedChart};
      const staged = await fetchDifficulty(manifest, selectedId, operation);
      if (!isCurrentLoad(operation)) return false;
      const replayRuntime = selectedChart ? prepareReplayRuntime(replay, staged.chart) : null;
      commitLoadedMap(manifest, staged.difficulty, staged.chart, true);
      if (selectedChart) { attachReplay(replay, replayRuntime); togglePlayback(); }
      committed = true;
      return true;
    } finally {
      if (!committed && manifest?.mapsetId !== undefined
        && String(state.manifest?.mapsetId) !== String(manifest.mapsetId)) {
        window.VipViewerData?.discard?.(manifest.mapsetId);
      }
    }
  }

  async function loadDifficulty(beatmapId) {
    if (!state.manifest) return;
    const manifest = state.manifest;
    const previousBeatmapId = state.difficulty?.beatmapId;
    const operation = beginLoad(t("Читаю hit objects…"));
    try {
      const staged = await fetchDifficulty(manifest, beatmapId, operation);
      if (!isCurrentLoad(operation)) return;
      commitLoadedMap(manifest, staged.difficulty, staged.chart, false);
      updateBeatmapInUrl(staged.difficulty.beatmapId, true);
    } catch (error) {
      if (!isAbortError(error) && isCurrentLoad(operation)) {
        if (previousBeatmapId !== undefined) {
          $("#difficultySelect").value = String(previousBeatmapId);
        }
        showToast(error.message || t("Не вдалося відкрити складність"));
      }
    } finally {
      finishLoad(operation);
    }
  }

  function commitLoadedMap(manifest, difficulty, chart, replaceManifest) {
    pausePlayback();
    if (state.replay) { const pending = state.pendingReplay; clearReplay(false, false); state.pendingReplay = pending; }
    rules.prepareChart(chart);
    rules.applyStackingForMods(chart, state.mods);
    rulesetViewer?.prepare(chart, rules, state.mods);
    if (replaceManifest) {
      state.manifest = manifest;
      $("#mapTitle").textContent = `${manifest.artist} — ${manifest.title}`;
      $("#mapMapper").textContent = `by ${manifest.creator}`;
      document.title = `${manifest.artist} — ${manifest.title} · Osu! ultimate · Beatmap Viewer`;

      const select = $("#difficultySelect");
      select.textContent = "";
      for (const item of manifest.difficulties) {
        const option = document.createElement("option");
        option.value = String(item.beatmapId);
        option.textContent = "…★ · " + item.name;
        option.dataset.mode = String(item.mode ?? 0);
        select.append(option);
      }
      select.disabled = false;
    }

    state.difficulty = difficulty;
    state.chart = chart;
    videoExportButton.disabled = !gpuRenderer;
    state.currentTime = 0;
    state.clockTime = 0;
    state.previousMapTime = 0;
    state.hitsoundEvents = buildHitsoundEvents(chart);
    state.sampleTimeline = buildTimingSampleTimeline(chart);
    const modeName = rulesetViewer?.modes?.[Number(chart.mode)] || "osu!";
    canvas.dataset.ruleset = modeName;
    $("#mapMapper").textContent = `by ${manifest.creator} · ${modeName}${Number(chart.mode) === 3 ? ` · ${Math.round(chart.difficulty.cs)}K` : ""}`;
    $("#replayImportButton").hidden = false;
    mapHitsounds = null;
    mapHitsoundPromise = null;
    mapHitsoundId = String(chart.metadata?.beatmapId || difficulty.beatmapId);
    canvas.dataset.mapHitsounds = Object.keys(chart.samples || {}).length ? "pending" : "none";
    canvas.dataset.mapHitsoundMode = state.disableHitsounds ? "skin-only" : "map-first";
    state.duration = Math.max(1, Number(difficulty.durationMs || chart.durationMs || 1));
    state.nextHitIndex = 0;
    buildTimingHud(chart);

    $("#difficultySelect").value = String(difficulty.beatmapId);
    const gameplayDifficulty = modifiedDifficulty();
    $("#difficultyStats").textContent = "…★";
    $("#difficultyLabel").title = `AR ${formatStat(gameplayDifficulty.effectiveAr)} · OD ${formatStat(gameplayDifficulty.od)} · ${difficulty.objectCount} objects`;
    $("#bpmValue").textContent = formatBpm(difficulty.bpm * playbackRate());
    $("#emptyState").classList.add("is-hidden");
    timeline.disabled = false;

    setupStoryboard();

    songBuffer = null;
    songBufferPromise = null;
    songAudioUrl = difficulty.audioUrl || null;
    state.audioAvailable = Boolean(difficulty.audioUrl);
    state.hasAudio = false;
    state.pendingAudioSeek = state.audioAvailable ? 0 : null;
    audio.pause();
    audio.removeAttribute("src");
    if (state.audioAvailable) {
      audio.src = difficulty.audioUrl;
      audio.preload = "metadata";
      syncAudioGains();
      syncMusicPlaybackSettings();
    }
    audio.load();

    video.pause();
    video.hidden = true;
    video.removeAttribute("src");
    state.videoAvailable = Boolean(difficulty.videoUrl);
    state.videoStartTime = Number.isFinite(Number(difficulty.videoStartTime))
      ? Number(difficulty.videoStartTime)
      : 0;
    if (state.videoAvailable) {
      video.src = difficulty.videoUrl;
      video.playbackRate = playbackRate();
    }
    video.load();
    // Release the previous archive only after all media points at this one.
    window.VipViewerData?.commit?.(manifest.mapsetId);

    updateTimelineBounds();
    seekTo(0, false);
    resizeCanvas();
    updateStarRating();
    updateMapPreviewPp();
    if (replaceManifest && manifest.nativeModeMessage) showToast(manifest.nativeModeMessage);
  }

  function updateBeatmapInUrl(beatmapId, clearTime) {
    if (!/^\d+$/.test(String(beatmapId || ""))) return;
    const url = new URL(location.href);
    url.searchParams.set("b", String(beatmapId));
    if (clearTime) url.searchParams.delete("t");
    history.replaceState(null, "", url);
  }

  function restoreCommittedDifficultySelection() {
    if (state.difficulty) {
      $("#difficultySelect").value = String(state.difficulty.beatmapId);
    }
  }

  function videoExportSource() {
    if (disposed || !state.chart || !gpuRenderer || activeLoadController) return null;
    const title = `${state.manifest.artist} - ${state.manifest.title} [${state.difficulty.name}]`;
    const player = state.replay?.playerName || "";
    const stem = (player ? `${player} - ${title}` : title).replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").slice(0, 160).trim();
    return {
      chart: state.chart, replay: state.replay, duration: state.duration,
      time: clamp(currentPlaybackTime(), 0, state.duration), playing: !state.paused, player,
      fileName: `${stem || "osu-replay"}.mp4`,
      background: background.style.backgroundImage !== "none" ? state.difficulty.backgroundUrl : null,
      dim: state.backgroundDim / 100,
      blur: state.backgroundBlur / 100 * 32,
    };
  }

  function currentVideoSource(source) {
    return !disposed && state.chart === source.chart && state.replay === source.replay;
  }

  function createVideoAudioMix() {
    const context = ensureAudioContext();
    if (!context?.createMediaStreamDestination) return null;
    const mix = context.createMediaStreamDestination();
    const buses = [musicBus, hitsoundBus];
    for (const bus of buses) bus.connect(mix);
    return {
      track: mix.stream.getAudioTracks()[0],
      close() {
        for (const bus of buses) bus.disconnect(mix);
        mix.stream.getTracks().forEach(track => track.stop());
      },
    };
  }

  async function togglePlayback(onStart) {
    if (disposed) return;
    if (!state.chart) {
      showToast("Спочатку відкрийте мапу");
      return;
    }
    if (!state.paused) {
      pausePlayback();
      return;
    }

    const generation = ++playbackStartGeneration;
    const chart = state.chart;
    const context = ensureAudioContext();
    if (context) {
      try { if (context.state === "suspended") await context.resume(); } catch { /* media fallback below */ }
      const loaders = [beginSkinHitsoundLoad(context)];
      if (!musicPreservesPitch()) loaders.push(beginSongAudioLoad(context));
      if (!state.disableHitsounds && Object.keys(chart.samples || {}).length) loaders.push(beginMapHitsoundLoad(context));
      await Promise.allSettled(loaders);
    }
    if (disposed || generation !== playbackStartGeneration || state.chart !== chart) return;
    if (onStart && (context?.state !== "running" || state.currentTime >= state.duration - 10)) return;
    if (state.currentTime >= state.duration - 10) seekTo(0, false);
    state.hasAudio = false;
    // Song and effects use the same graph/rate. HTMLAudio is metadata/fallback,
    // never a second song competing with the scheduled graph clock.
    const sharedClock = Boolean(audioTimeline && context?.state === "running" && (!state.audioAvailable || songBuffer || musicPreservesPitch()));
    audio.pause();
    if (!sharedClock && state.audioAvailable) {
      try {
        if (onStart) connectMediaMusicSource();
        syncMusicPlaybackSettings();
        state.pendingAudioSeek = state.currentTime;
        if (Number.isFinite(audio.duration)) {
          audio.currentTime = clamp(state.currentTime / 1000, 0, audio.duration || 0);
          state.pendingAudioSeek = null;
        }
        await audio.play();
        if (disposed || generation !== playbackStartGeneration || state.chart !== chart) { audio.pause(); return; }
        state.hasAudio = true;
        canvas.dataset.audioTransport = "media-fallback";
      } catch {
        audio.pause();
        state.clockTime = state.currentTime;
        showToast("Браузер не дозволив аудіо — таймлайн продовжить роботу");
      }
    }
    if (disposed || generation !== playbackStartGeneration || state.chart !== chart) return;
    if (onStart) {
      if (!onStart()) { audio.pause(); return; }
      renderCurrentFrame();
    }
    state.paused = false;
    state.timingFollowPlayhead = true;
    state.previousFrameTime = performance.now();
    nextRenderDeadline = state.previousFrameTime;
    fpsWindowStarted = state.previousFrameTime;
    fpsWindowFrames = 0;
    state.clockTime = state.currentTime;
    frameIntervalCount = frameIntervalCursor = lastMeasuredFrame = frameP95Ms = longFrameCount = 0;
    state.previousMapTime = displayedMapTime(state.currentTime, false);
    if (sharedClock) {
      state.hasAudio = Boolean(songBuffer);
      startSharedAudio();
    }
    updatePlayState();
    scheduleFrame();
    syncVideo(state.currentTime, true, true);
  }

  function mediaClockIsRunning() {
    return Boolean(mediaMusicSession || (audioTimeline?.running && songBuffer && state.hasAudio))
      || (state.audioAvailable && state.hasAudio && !audio.paused && !audio.ended && Number.isFinite(audio.currentTime));
  }

  function pausePlayback() {
    playbackStartGeneration += 1;
    musicStartGeneration += 1;
    const wasPlaying = !state.paused;
    if (wasPlaying && mediaClockIsRunning()) {
      state.currentTime = clamp(currentPlaybackTime(), 0, state.duration);
      state.clockTime = state.currentTime;
    }
    state.paused = true;
    mediaMusicSession = null;
    audioTimeline?.stop();
    cancelScheduledFrame();
    audio.pause();
    video.pause();
    stopActiveAudio();
    state.clockTime = state.currentTime;
    state.previousMapTime = displayedMapTime(state.currentTime, false);
    canvas.dataset.presentationLeadMs = "0.00";
    canvas.dataset.audioOffsetMs = String(state.audioOffsetMs);
    canvas.dataset.audioMapDeltaMs = "0.00";
    updatePlayState();
    if (wasPlaying && state.chart) {
      updateTimeline(state.currentTime);
      renderCurrentFrame();
    }
    if (videoExport.recording && !videoExport.advance(state.currentTime, state.duration)) {
      videoExport.cancel(undefined, false);
    }
  }

  function updatePlayState() {
    document.body.classList.toggle("is-playing", !state.paused);
    playButton.setAttribute("aria-label", state.paused ? t("Відтворити") : t("Пауза"));
  }

  function seekBy(delta) {
    if (!state.chart) return;
    seekTo(state.currentTime + delta, false);
  }

  function seekTo(time, fromTimeline) {
    if (!state.chart) return;
    livePpEpoch++;livePpKey=null;livePpPending=null;
    if(state.replay)paintLiveReplayPp(null);
    stopActiveAudio();
    audioTimeline?.stop();
    const nextTime = clamp(Number(time) || 0, 0, state.duration);
    if (state.replay && nextTime < state.duration - 1) hideReplayResult(false);
    state.currentTime = nextTime;
    state.clockTime = nextTime;
    replayTimingPaint = -Infinity;
    const displayedTime = displayedMapTime(nextTime, false);
    state.previousMapTime = displayedTime;
    state.nextHitIndex = lowerBoundObjects(state.hitsoundEvents, displayedTime + 1);

    if (state.audioAvailable && Number.isFinite(audio.duration)) {
      try {
        audio.currentTime = clamp(nextTime / 1000, 0, audio.duration || 0);
        const mayResume = nextTime < Math.min(state.duration, audio.duration * 1000) - 5;
        state.pendingAudioSeek = null;
        if (mayResume && !state.paused && audio.paused && state.hasAudio
          && !(audioTimeline && audioContext?.state === "running" && (songBuffer || musicPreservesPitch()))) {
          audio.play().catch(() => {
            state.hasAudio = false;
            state.clockTime = state.currentTime;
          });
        }
      } catch {
        // A failed seek must not snap the preview back to the old media time.
        audio.pause();
        state.hasAudio = false;
        state.pendingAudioSeek = nextTime;
      }
    } else if (state.audioAvailable) {
      state.pendingAudioSeek = nextTime;
    }
    if (!state.paused && audioTimeline && audioContext?.state === "running" && (!state.audioAvailable || songBuffer || musicPreservesPitch())) startSharedAudio();
    syncVideo(nextTime, !state.paused, true);
    if (!fromTimeline || !state.scrubbing) updateTimeline(nextTime);
    else updateTimeLabels(nextTime);
    render(displayedTime);
    if (state.replay && nextTime >= state.duration) showReplayResult();
  }

  function scheduleFrame() {
    if (!disposed && !animationFrameId && !state.paused) {
      scheduledFrameKind = "raf";
      animationFrameId = requestAnimationFrame(frame);
    }
  }

  function cancelScheduledFrame() {
    if (!animationFrameId) return;
    if (scheduledFrameKind === "raf") cancelAnimationFrame(animationFrameId);
    else clearTimeout(animationFrameId);
    animationFrameId = 0;
  }

  function frame(now) {
    animationFrameId = 0;
    if (disposed || state.paused) return;
    const numericLimit = videoExport.frameRate || (state.frameLimit === "unlimited" ? 0 : Number(state.frameLimit));
    if (numericLimit > 0) {
      const interval = 1000 / numericLimit;
      if (now + 0.01 < nextRenderDeadline) {
        scheduleFrame();
        return;
      }
      // Keep the fractional remainder between display refreshes. Starting
      // a fresh interval at each rendered frame turns 120 FPS into ~93
      // on a 280Hz display. Skip missed slots after stalls, without bursts.
      const slots = Math.max(1, Math.floor((now - nextRenderDeadline) / interval) + 1);
      nextRenderDeadline += slots * interval;
    }
    const elapsed = Math.min(250, Math.max(0, now - state.previousFrameTime));
    state.previousFrameTime = now;
    if (elapsed >= 4 && elapsed <= 50) {
      state.frameIntervalMs = state.frameIntervalMs * 0.9 + elapsed * 0.1;
    }

    if (state.chart && !state.paused) {
      let mapTime = state.currentTime;
      if (mediaClockIsRunning()) {
        mapTime = currentPlaybackTime(true);
        state.clockTime = mapTime;
        canvas.dataset.clockSource = audioTimeline?.running ? "webaudio" : "audio";
      } else if (audioTimeline?.running) {
        mapTime = audioTimeline.position(true);
        state.clockTime = mapTime;
        canvas.dataset.clockSource = "webaudio";
      } else {
        state.clockTime += elapsed * playbackRate();
        mapTime = state.clockTime;
        canvas.dataset.clockSource = "fallback";
      }

      const clockSample = mapTime;
      const finished = mapTime >= state.duration;
      if (finished) mapTime = state.duration;
      const automaticLead = finished ? 0 : presentationLeadMs();
      const canonicalTime = displayedMapTime(mapTime, false);
      const presentedTime = finished
        ? mapTime
        : displayedMapTime(mapTime, true);
      canvas.dataset.presentationLeadMs = automaticLead.toFixed(2);
      canvas.dataset.audioOffsetMs = String(state.audioOffsetMs);
      // Sampling the presentation clock twice also advances its smoothing state twice.
      canvas.dataset.audioMapDeltaMs = (mapTime - clockSample).toFixed(2);
      if (!audioTimeline?.running && !mediaMusicSession) {
        triggerHitsounds(state.previousMapTime, canonicalTime);
        updateSliderLoops(canonicalTime);
      }
      state.previousMapTime = canonicalTime;
      state.currentTime = mapTime;
      syncVideo(mapTime, !state.paused && !mediaMusicSession?.waiting, false);
      if (!state.scrubbing) updateTimeline(mapTime, false, now);
      const renderStarted = performance.now();
      render(presentedTime);
      recordFramePerformance(now, performance.now() - renderStarted);
      const exportFinished = videoExport.advance(mapTime, state.duration);
      if (finished || exportFinished) {
        pausePlayback();
        if (finished && state.replay && !videoExport.open) showReplayResult();
      }
    }

    scheduleFrame();
  }

  function recordFramePerformance(now, renderTime) {
    if (lastMeasuredFrame) {
      const interval = now - lastMeasuredFrame;
      frameIntervals[frameIntervalCursor] = interval;
      frameIntervalCursor = (frameIntervalCursor + 1) % frameIntervals.length;
      frameIntervalCount = Math.min(frameIntervals.length, frameIntervalCount + 1);
      if (interval > 50) longFrameCount++;
    }
    lastMeasuredFrame = now;
    fpsWindowFrames += 1;
    state.renderTimeMs = state.renderTimeMs
      ? state.renderTimeMs * 0.88 + renderTime * 0.12
      : renderTime;
    const windowDuration = now - fpsWindowStarted;
    if (windowDuration < 500) return;
    state.measuredFps = fpsWindowFrames * 1000 / Math.max(1, windowDuration);
    fpsWindowFrames = 0;
    fpsWindowStarted = now;
    const fpsValue = $("#fpsValue");
    const frameTimeValue = $("#frameTimeValue");
    if (fpsValue) fpsValue.textContent = `${Math.round(state.measuredFps)} fps`;
    if (frameIntervalCount) {
      const sorted = Array.from(frameIntervals.subarray(0, frameIntervalCount)).sort((a,b) => a-b);
      frameP95Ms = sorted[Math.floor((sorted.length - 1) * .95)];
    }
    if (frameTimeValue) {
      frameTimeValue.textContent = `${(1000 / state.measuredFps).toFixed(2)} ms`;
      frameTimeValue.title = `p95 ${frameP95Ms.toFixed(2)} ms · CPU ${state.renderTimeMs.toFixed(2)} ms`;
    }
    canvas.dataset.fps = state.measuredFps.toFixed(1);
    canvas.dataset.renderTimeMs = state.renderTimeMs.toFixed(2);
  }

  function syncVideo(mapTime, shouldPlay, forceSeek = false) {
    const enabled = state.showVideo && state.videoAvailable;
    const targetSeconds = Math.max(0, (mapTime - state.videoStartTime) / 1000);
    const inRange = mapTime >= state.videoStartTime
      && (!Number.isFinite(video.duration) || targetSeconds < video.duration);

    if (!enabled || !inRange) {
      if (!video.hidden) video.hidden = true;
      if (!video.paused) video.pause();
      return;
    }

    if (video.hidden) video.hidden = false;
    const rate = playbackRate();
    if (video.playbackRate !== rate) video.playbackRate = rate;
    if (video.readyState >= HTMLMediaElement.HAVE_METADATA) {
      const maximum = Number.isFinite(video.duration) ? Math.max(0, video.duration - 0.001) : targetSeconds;
      const target = clamp(targetSeconds, 0, maximum);
      if (forceSeek || (!video.seeking && Math.abs(video.currentTime - target) > 0.18)) {
        try {
          video.currentTime = target;
        } catch {
          // Metadata may be transitioning between selected difficulties.
        }
      }
    }

    if (shouldPlay && video.paused) {
      video.play().catch(() => {
        // Muted video can still be blocked while the document is inactive.
      });
    } else if (!shouldPlay && !video.paused) {
      video.pause();
    }
  }

  function requestEmbeddedClose() {
    if (disposed || window.parent === window
      || !["chrome-extension:", "moz-extension:"].includes(location.protocol)) return false;
    window.parent.postMessage({ type: "vip-viewer:request-close" }, "https://osu.ppy.sh");
    return true;
  }

  function handleKeyboard(event) {
    if (event.defaultPrevented || disposed || videoExport.open) return;
    if (!$("#replayResult").hidden && !document.body.classList.contains("settings-open")) {
      if (event.key === "Escape") { event.preventDefault(); hideReplayResult(); }
      else if (event.key === "Tab") {
        const buttons = [...$("#replayResult").querySelectorAll("button:not([disabled])")];
        const index = buttons.indexOf(document.activeElement);
        if (index < 0 || (!event.shiftKey && index === buttons.length - 1) || (event.shiftKey && index === 0)) { event.preventDefault(); buttons[event.shiftKey ? buttons.length - 1 : 0]?.focus(); }
      }
      return;
    }
    if (document.body.classList.contains("settings-open")) {
      if (event.key === "Escape") {
        event.preventDefault();
        setSettings(false);
      } else if (event.key === "Tab") {
        trapSettingsFocus(event);
      }
      return;
    }
    const interactive = event.target instanceof HTMLElement
      && event.target.matches("input, select, textarea, button");
    if (interactive || !state.chart) return;

    if (event.code === "Space") {
      event.preventDefault();
      togglePlayback();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      seekBy(event.shiftKey ? -1000 : -5000);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      seekBy(event.shiftKey ? 1000 : 5000);
    }
  }

  function trapSettingsFocus(event) {
    const focusable = Array.from($("#settings").querySelectorAll(
      "button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex='-1'])"
    )).filter((element) => !element.closest("[hidden]") && element.getClientRects().length > 0);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    } else if (!focusable.includes(document.activeElement)) {
      event.preventDefault();
      first.focus();
    }
  }

  function handleViewerWheel(event) {
    if (!state.chart || event.target === timeline || event.target.closest("#replayResult") || document.body.classList.contains("settings-open")) return;
    event.preventDefault();
    seekBy(event.deltaY > 0 ? 1000 : -1000);
  }

  function installDropHandlers() {
    const hasFiles = (event) => Array.from(event.dataTransfer?.types || []).includes("Files");
    window.addEventListener("dragenter", (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth += 1;
      viewer.classList.add("is-dragging");
    });
    window.addEventListener("dragover", (event) => {
      if (hasFiles(event)) event.preventDefault();
    });
    window.addEventListener("dragleave", (event) => {
      if (!hasFiles(event)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) viewer.classList.remove("is-dragging");
    });
    window.addEventListener("drop", (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth = 0;
      viewer.classList.remove("is-dragging");
      const file = event.dataTransfer.files?.[0];
      if (!file) return;
      if (/\.osr$/i.test(file.name)) importReplayFile(file);
      else if (/\.(osk|zip)$/i.test(file.name)) importSkinFile(file);
      else uploadAndLoad(file);
    });
  }

  function handleModChange(input) {
    if (state.replay) { syncModControls(); return; }
    const transportTime = currentPlaybackTime();
    const mod = input.value;
    if (input.checked) {
      state.mods.add(mod);
      if (mod === "HR") state.mods.delete("EZ");
      if (mod === "EZ") state.mods.delete("HR");
    } else {
      state.mods.delete(mod);
    }
    syncModControls();
    rules.applyStackingForMods(state.chart, state.mods);
    syncMusicPlaybackSettings();
    if (!state.paused && audioTimeline?.running) seekTo(transportTime, false);
    syncVideo(state.currentTime, !state.paused, true);
    if (state.difficulty) {
      const difficulty = modifiedDifficulty();
      updateTimingHud(state.currentTime);
      $("#difficultyStats").textContent = "…★";
      $("#difficultyLabel").title = `AR ${formatStat(difficulty.effectiveAr)} · OD ${formatStat(difficulty.od)} · ${state.difficulty.objectCount} objects`;
      updateStarRating();
    }
    updateMapPreviewPp();
    updateActiveMods();
    updateModsInUrl();
    persistPreferences();
    renderCurrentFrame();
  }

  function syncModControls() {
    for (const input of document.querySelectorAll(".mod-card input")) {
      input.checked = state.mods.has(input.value);
    }
  }

  function updateActiveMods() {
    const container = $("#activeMods");
    container.textContent = "";
    for (const mod of ["HD", "HR", "DT", "HT", "EZ", "MR"]) {
      if (!state.mods.has(mod)) continue;
      const badge = document.createElement("span");
      badge.textContent = mod;
      container.append(badge);
    }
  }

  function updateModsInUrl() {
    const url = new URL(location.href);
    const mods = ["HD", "HR", "DT", "EZ"].filter((mod) => state.mods.has(mod)).join("");
    if (mods) url.searchParams.set("m", mods);
    else url.searchParams.delete("m");
    history.replaceState(null, "", url);
  }

  async function loadRosuModule() {
    if (rosuModulePromise) return rosuModulePromise;
    rosuModulePromise = import("../vendor/rosu_pp_js.js?v=4.0.1")
      .then(async (module) => {
        await module.default({ module_or_path: "../vendor/rosu_pp_js_bg.wasm" });
        return module;
      })
      .catch((error) => {
        rosuModulePromise = null;
        throw error;
      });
    return rosuModulePromise;
  }

  function serializeChartForRosu(chart) {
    if (typeof chart?.osuSource === "string" && chart.osuSource.startsWith("osu file format")) return chart.osuSource;
    const difficulty = chart?.difficulty || {};
    const general = chart?.general || {};
    const finiteOr = (value, fallback) => {
      const numeric = Number(value);
      return Number.isFinite(numeric) ? numeric : fallback;
    };
    const lines = [
      `osu file format v${Math.max(1, Number(chart?.formatVersion) || 14)}`,
      "",
      "[General]",
      "AudioFilename: preview-audio.ogg",
      `Mode: ${Number(chart?.mode) || 0}`,
      `StackLeniency: ${finiteOr(general.stackLeniency, 0.7)}`,
      "",
      "[Metadata]",
      `Title:${chart?.metadata?.title || "Preview"}`,
      `Artist:${chart?.metadata?.artist || "Unknown"}`,
      `Creator:${chart?.metadata?.creator || "Unknown"}`,
      `Version:${chart?.metadata?.version || "Difficulty"}`,
      "",
      "[Difficulty]",
      `HPDrainRate:${finiteOr(difficulty.hp, 5)}`,
      `CircleSize:${finiteOr(difficulty.cs, 5)}`,
      `OverallDifficulty:${finiteOr(difficulty.od, 5)}`,
      `ApproachRate:${finiteOr(difficulty.ar ?? difficulty.od, 5)}`,
      `SliderMultiplier:${finiteOr(difficulty.sliderMultiplier, 1.4)}`,
      `SliderTickRate:${finiteOr(difficulty.sliderTickRate, 1)}`,
      "",
      "[TimingPoints]",
    ];
    for (const point of chart?.timingPoints || []) {
      lines.push([
        Number(point.time) || 0,
        Number(point.beatLength) || 500,
        Math.max(1, Number(point.meter) || 4),
        Number(point.sampleSet) || 1,
        Number(point.sampleIndex) || 0,
        Number(point.volume) || 100,
        point.uninherited ? 1 : 0,
        Number(point.effects) || 0,
      ].join(","));
    }
    lines.push("", "[HitObjects]");
    for (const object of chart?.hitObjects || []) {
      let type = object.kind === "slider" ? 2 : object.kind === "spinner" ? 8 : object.kind === "hold" ? 128 : 1;
      if (object.newCombo) type |= 4;
      type |= (Math.max(0, Number(object.comboOffset) || 0) & 7) << 4;
      const base = [
        Math.round(Number(object.x) || 0),
        Math.round(Number(object.y) || 0),
        Math.round(Number(object.time) || 0),
        type,
        Number(object.hitSound) || 0,
      ];
      if (object.kind === "slider") {
        const curve = [object.curveType || "B", ...(object.points || []).filter((point, index) => index !== 0 || point[0] !== object.x || point[1] !== object.y).map((point) => `${point[0]}:${point[1]}`)].join("|");
        lines.push([
          ...base,
          curve,
          Math.max(1, Number(object.repeats) || 1),
          Math.max(0, Number(object.pixelLength) || 0),
          (object.edgeSounds || []).join("|"),
          (object.edgeSets || []).join("|"),
          object.hitSample || "0:0:0:0:",
        ].join(","));
      } else if (object.kind === "spinner") {
        lines.push([...base, Math.round(Number(object.endTime) || Number(object.time) || 0), object.hitSample || "0:0:0:0:"].join(","));
      } else if (object.kind === "hold") {
        lines.push([...base, `${Math.round(Number(object.endTime) || Number(object.time) || 0)}:${object.hitSample || "0:0:0:0:"}`].join(","));
      } else {
        lines.push([...base, object.hitSample || "0:0:0:0:"].join(","));
      }
    }
    return lines.join("\n");
  }

  function calculateViewerDifficulty(chart, mods) {
    if (!viewerDifficultyWorker) {
      viewerDifficultyWorker = new Worker("../vendor/live-v19/live-v19-worker.js");
      const fail = error => {
        for (const pending of viewerDifficultyRequests.values()) { clearTimeout(pending.timer); pending.reject(error); }
        viewerDifficultyRequests.clear();
        viewerDifficultyWorker?.terminate(); viewerDifficultyWorker = null;
      };
      viewerDifficultyWorker.onerror = () => fail(new Error("difficulty worker unavailable"));
      viewerDifficultyWorker.onmessage = ({ data }) => {
        if (data.type === "startup-error") { fail(new Error(data.error)); return; }
        const pending = viewerDifficultyRequests.get(data.requestId);
        if (!pending) return;
        clearTimeout(pending.timer); viewerDifficultyRequests.delete(data.requestId);
        if (data.type === "result") pending.resolve(data.attributes);
        else pending.reject(new Error(data.error || "difficulty calculation failed"));
      };
    }
    return new Promise((resolve, reject) => {
      const requestId = ++viewerDifficultyRequestId;
      const timer = setTimeout(() => { viewerDifficultyRequests.delete(requestId); reject(new Error("difficulty timeout")); }, 20000);
      viewerDifficultyRequests.set(requestId, { resolve, reject, timer });
      viewerDifficultyWorker.postMessage({ type: "calculate", requestId, osuFile: serializeChartForRosu(chart), mods,
        modsCsv: mods.join(","), ruleset: Number(chart.mode) || 0 });
    });
  }

  function difficultyStarColor(stars) {
    const stops = [[.1,"#4290FB"],[1.25,"#4FC0FF"],[2,"#4FFFD5"],[2.5,"#7CFF4F"],[3.3,"#F6F05C"],[4.2,"#FF8068"],[4.9,"#FF4E6F"],[5.8,"#C645B8"],[6.7,"#6563DE"],[7.7,"#18158E"],[9,"#000000"]];
    if (!Number.isFinite(stars) || stars < .1) return "#AAAAAA";
    if (stars >= 9) return "#000000";
    for (let i = 1; i < stops.length; i++) {
      if (stars > stops[i][0]) continue;
      const t = clamp((stars-stops[i-1][0])/(stops[i][0]-stops[i-1][0]),0,1);
      const rgb = [1,3,5].map(offset => {
        const a = parseInt(stops[i-1][1].slice(offset,offset+2),16), b = parseInt(stops[i][1].slice(offset,offset+2),16);
        return Math.round(Math.pow(Math.pow(a,2.2)*(1-t)+Math.pow(b,2.2)*t,1/2.2));
      });
      return "rgb("+rgb.join(",")+")";
    }
    return "#000000";
  }

  function difficultyStarTextColor(stars) {
    const sr = Number(stars) || 0;
    if (sr < 6.5) return "#000000";
    if (sr < 9) return "#F6F05C";
    const stops = [[9,"#F6F05C"],[9.9,"#FF8068"],[10.6,"#FF4E6F"],[11.5,"#C645B8"],[12.4,"#6563DE"]];
    for (let i = 1; i < stops.length; i++) {
      if (sr > stops[i][0]) continue;
      const ratio = clamp((sr-stops[i-1][0])/(stops[i][0]-stops[i-1][0]),0,1);
      const rgb = [1,3,5].map(offset => {
        const from = parseInt(stops[i-1][1].slice(offset,offset+2),16), to = parseInt(stops[i][1].slice(offset,offset+2),16);
        return Math.round(Math.pow(Math.pow(from,2.2)*(1-ratio)+Math.pow(to,2.2)*ratio,1/2.2));
      });
      return "rgb("+rgb.join(", ")+")";
    }
    return stops.at(-1)[1];
  }

  function sortDifficultyOptions(select) {
    const selectedValue = select.value;
    const options = Array.from(select.options);
    const stars = option => {
      const value = option.dataset.stars;
      return value !== undefined && value !== "" && Number.isFinite(Number(value))
        ? Number(value) : Infinity;
    };
    // Sort the actual calculated values, not rounded labels or filenames.
    // Keep missing ratings last and equal ratings in their existing order.
    options.sort((left, right) => {
      const a = stars(left), b = stars(right);
      return a === b ? 0 : a - b;
    });
    if (options.some((option, index) => option !== select.options[index])) {
      select.append(...options);
      select.value = selectedValue;
    }
  }

  async function updateStarRating() {
    const selected = state.difficulty, manifest = state.manifest;
    if (!selected || !manifest) return;
    const generation = ++starRatingGeneration;
    const mods = ["HD", "HR", "DT", "HT", "EZ", "MR"].filter(mod => state.mods.has(mod));
    const select = $("#difficultySelect");
    for (const option of select.options) {
      const item = manifest.difficulties.find(d => String(d.beatmapId) === option.value);
      option.textContent = item ? "…★ · " + item.name : option.textContent;
      delete option.dataset.starColor;
      delete option.dataset.stars;
    }
    $("#difficultyStats").textContent = "…★";
    const ordered = [selected, ...manifest.difficulties.filter(d => d !== selected)];
    for (const difficulty of ordered) {
      if (generation !== starRatingGeneration || state.manifest !== manifest || disposed) return;
      const key = [difficulty.chartUrl, mods.join("") || "NM"].join(":");
      let stars = starRatingCache.get(key);
      if (!starRatingCache.has(key)) {
        try {
          const chart = difficulty === state.difficulty ? state.chart : await (await viewerFetch(difficulty.chartUrl)).json();
          const attributes = await calculateViewerDifficulty(chart, mods);
          stars = Number(attributes.star_rating ?? attributes.stars);
          if (!Number.isFinite(stars) || stars < 0) throw new Error("invalid stars");
          starRatingCache.set(key, stars);
        } catch { stars = null; }
      }
      if (generation !== starRatingGeneration || state.manifest !== manifest || disposed) return;
      const valid = Number.isFinite(stars), label = valid ? stars.toFixed(2)+"★" : "—★";
      const option = Array.from(select.options).find(o => o.value === String(difficulty.beatmapId));
      if (option) {
        option.textContent = label + " · " + difficulty.name;
        option.dataset.starColor = difficultyStarColor(valid ? stars : NaN);
        option.dataset.stars = valid ? String(stars) : "";
      }
      if (difficulty === state.difficulty) {
        $("#difficultyStats").textContent = label;
        $("#difficultyLabel").title = label + " · " + mods.join(" ");
        canvas.dataset.starRating = valid ? stars.toFixed(4) : "unavailable";
      }
      // Let input/audio timers run between charts in large mapsets.
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    if (generation === starRatingGeneration && state.manifest === manifest && !disposed) {
      sortDifficultyOptions(select);
    }
  }

  function modClockRate() {
    return state.mods.has("DT") ? 1.5 : state.mods.has("HT") ? 0.75 : 1;
  }

  // The saved checkbox is an explicit listening override. Otherwise choose
  // music pitch from the original mods, before NC is normalised to visual DT.
  function musicPreservesPitch() {
    if (state.preservePitch) return true;
    const mods = state.replay?.mods || [...state.mods];
    const speedMod = mods.includes("NC") ? "NC" : mods.includes("DT") ? "DT" : mods.includes("HT") ? "HT" : null;
    const settings = state.replay?.modSettings?.find(mod => mod.acronym === speedMod)?.settings;
    if (typeof settings?.adjust_pitch === "boolean") return !settings.adjust_pitch;
    return speedMod === "DT" || speedMod === "HT";
  }

  function syncMusicPlaybackSettings() {
    audio.preservesPitch = musicPreservesPitch();
    audio.playbackRate = playbackRate();
  }

  function playbackRate() {
    return modClockRate() * (state.replay ? state.replaySpeed : 1);
  }

  function changeReplaySpeed() {
    if (!state.replay) return;
    const rate = Number($("#replaySpeed").value);
    if (![.25, .5, .75, 1].includes(rate) || rate === state.replaySpeed) return;
    const position = currentPlaybackTime();
    state.replaySpeed = rate;
    syncMusicPlaybackSettings();
    // Restart the shared audio/input clock at the same map position. Clear
    // queued samples so sounds scheduled at the previous rate cannot leak.
    seekTo(position, false);
    updateTimingHud(state.currentTime);
    renderCurrentFrame();
  }

  function presentationLeadMs() {
    // Device output position is already known. An FPS-dependent lead made
    // notes speed up/slow down whenever rendering performance changed.
    return 0;
  }

  function displayedMapTime(mapTime, includePresentationLead = false) {
    const lead = includePresentationLead ? presentationLeadMs() : 0;
    return clamp((Number(mapTime) || 0) + state.audioOffsetMs + lead, 0, state.duration);
  }

  function renderCurrentFrame() {
    render(displayedMapTime(state.currentTime, !state.paused));
  }

  function updateStoryboardBackground() {
    const url = state.difficulty?.backgroundUrl;
    background.style.backgroundImage = url && !(state.storyboard && storyboardRenderer?.usesBackground(url))
      ? `url("${url}")` : "none";
  }

  function setupStoryboard() {
    const sources = state.chart?.storyboard || [];
    if (sources.length && !storyboardRenderer && window.VipStoryboard) {
      storyboardRenderer = window.VipStoryboard.create($("#storyboardBackground"), $("#storyboardOverlay"), () => {
        if (disposed || !state.paused || storyboardRefreshFrame) return;
        storyboardRefreshFrame = requestAnimationFrame(() => {
          storyboardRefreshFrame = 0;
          renderCurrentFrame();
        });
      });
    }
    storyboardLife = sources.length ? String(state.replay?.lifeBar || "").split(",").flatMap(entry => {
      const [time, health] = entry.split("|").map(Number);
      return Number.isFinite(time) && Number.isFinite(health) ? [{ start: time, passing: health >= 0.5 }] : [];
    }).sort((a, b) => a.start - b.start) : [];
    let passing = true;
    const transitions = [];
    for (const point of storyboardLife) {
      if (passing !== point.passing) transitions.push({ time: point.start, type: point.passing ? "Passing" : "Failing" });
      passing = point.passing;
    }
    if (sources.length) for (const event of state.hitsoundEvents) {
      if (event.kind === "comboBreak" || event.kind === "storyboardSample") continue;
      if (["hit", "sliderEdge", "sliderTick"].includes(event.kind)) {
        const sample = resolvedHitsound(event);
        transitions.push({ time: event.time, type: "HitSound", bank: sample.normalSet, addition: sample.additionSet,
          index: sample.sampleIndex, bits: Number(event.hitSound) || 0 });
      }
      if (event.kind === "hit") transitions.push({ time: event.time, type: "HitObjectHit" });
    }
    storyboardRenderer?.set(sources, transitions);
    storyboardChart = state.chart;
    const effects = storyboardRenderer?.samples() || [];
    for (const effect of effects) (state.chart.samples ||= {})[effect.key] = effect.url;
    if (effects.length) state.hitsoundEvents = state.hitsoundEvents.filter(event => event.kind !== "storyboardSample")
      .concat(effects).sort((a, b) => a.time - b.time);
    updateStoryboardBackground();
  }

  function storyboardPassingAt(time) {
    return !storyboardLife.length || (storyboardLife[window.VipStoryboard.upperBound(storyboardLife, time) - 1]?.passing ?? true);
  }

  function modifiedDifficulty() {
    const source = state.chart?.difficulty || { cs: 5, ar: 5, od: 5, hp: 5 };
    const apply = state.replayRuntime?.client === "stable" && Number(state.chart?.mode) === 0 && rules.applyStableDifficultyMods ? rules.applyStableDifficultyMods : rules.applyDifficultyMods;
    const result = apply(source, state.mods, modClockRate());
    // Mania CS means native key count, so HR/EZ must never change its lanes.
    if (Number(state.chart?.mode) === 3) result.cs = source.cs;
    return result;
  }

  function resizeCanvas() {
    if (disposed) return;
    const rect = viewer.getBoundingClientRect();

    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    // Bound framebuffer memory, including high-DPI fullscreen surfaces.
    const output = videoExport.outputSize;
    const displayDpr = Math.min(2, window.devicePixelRatio || 1);
    const exportDpr = output ? Math.min(output.width / width, output.height / height) : 0;
    const dpr = Math.min(Math.max(displayDpr, exportDpr), Math.sqrt(8388608 / (width * height)));
    const timingHeight = $("#timingHud")?.hidden ? 0 : $("#timingHud").offsetHeight + 8;
    const controlsHeight = Math.max(0, $("#transport").offsetHeight + timingHeight + 8);
    const availableWidth = Math.max(100, width - 16);
    const availableHeight = Math.max(100, height - controlsHeight - 8);
    // osu!stable places the 512x384 playfield inside a 640x480 gameplay
    // coordinate space. Keeping those 64x48 margins prevents edge objects
    // and their approach circles from being cut off by the viewer bounds.
    const scale = Math.max(0.15, Math.min(availableWidth / 640, availableHeight / 480));
    state.viewport = {
      width,
      height,
      dpr,
      scale,
      x: (width - 512 * scale) / 2,
      y: Math.max(4, (height - controlsHeight - 384 * scale) / 2),
    };
    if (gpuRenderer) gpuRenderer.resize(width, height, dpr);
    else {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    renderCurrentFrame();
  }

  let lastSceneSample = -Infinity;
  function render(time) {
    if (disposed) return;
    const view = state.viewport;
    if (storyboardRenderer) {
      storyboardRenderer.draw(time, view, state.storyboard, storyboardPassingAt(time));
    }
    if (!gpuRenderer) return;
    // Snapshot diagnostics separately from gameplay, especially large mania note arrays.
    const sampleScene = state.paused || time < lastSceneSample || time - lastSceneSample >= 100;
    if (sampleScene) {
      lastSceneSample = time;
      canvas.dataset.viewScale = view.scale.toFixed(4);
      canvas.dataset.playfieldInsetTop = view.y.toFixed(2);
      canvas.dataset.playfieldInsetLeft = view.x.toFixed(2);
    }
    const runtime = currentSkinRuntime();
    const spriteReady = Boolean(runtime?.ready?.());
    const scene = {
      view,
      antialias: state.antialiasing,
      primitives: [],
      images: spriteReady ? runtime.getImages() : {},
    };
    canvas.dataset.skinSprites = spriteReady ? state.skin : "sdf";
    canvas.dataset.cursorMode = state.replay ? "replay" : (state.autoCursor ? "autoplay" : "none");
    if (!state.chart) {
      submitScene(scene);
      return;
    }

    const mode = Number(state.chart.mode) || 0;
    const difficulty = modifiedDifficulty();
    const preempt = state.replayRuntime?.client === "stable" && mode === 0 && rules.stableApproachPreempt ? rules.stableApproachPreempt(difficulty.ar) : rules.approachPreempt(difficulty.ar);
    const effectiveCs = clamp(Number.isFinite(Number(difficulty.cs)) ? Number(difficulty.cs) : 5, 0, 10);
    const radius = state.replayRuntime?.client === "stable" && mode === 0 && rules.stableCircleRadius ? rules.stableCircleRadius(effectiveCs) : rules.circleRadius(effectiveCs);
    if (sampleScene) {
      canvas.dataset.circleRadius = radius.toFixed(3);
      canvas.dataset.effectiveCs = effectiveCs.toFixed(3);
      canvas.dataset.sliderOuterWidth = (radius * 2).toFixed(3);
    }
    const skin = skinDefinitions[state.skin] || skinDefinitions.aristia;
    queueMapPreviewPp(time);
    updateReplayProgress(time);
    canvas.dataset.ruleset = rulesetViewer?.modes?.[mode] || "osu!";
    if (mode !== 0 && rulesetViewer) {
      const details = rulesetViewer.render(scene, state.chart, time, { mods: state.mods, ar: difficulty.ar, cs: difficulty.cs, skinRuntime: runtime, skinConfig: runtime?.config, maniaScrollSpeed: state.maniaScrollSpeed, playbackRate: modClockRate(), replay: state.replayRuntime }, rules);
      if (state.replayRuntime) { const sample = state.replayRuntime.sample(time); updateReplayKeyState(mode === 3 ? sample?.columns : sample?.buttons); canvas.dataset.replayButtons = String(mode === 3 ? sample?.columns || 0 : sample?.buttons || 0); }
      drawReplayJudgements(scene, time, mode, radius);
      if (sampleScene) canvas.dataset.rulesetDetails = JSON.stringify(details);
      canvas.dataset.primitiveCount = String(scene.primitives.length);
      submitScene(scene);
      return;
    }
    const mapColors = skin.useMapColors && !state.disableBeatmapSkin && state.chart.colors?.length
      ? state.chart.colors
      : skin.colors;

    drawPlayfieldFrame(scene);
    if (state.grid) drawGrid(scene);
    const objects = state.chart.hitObjects;
    const startIndex = visualObjectStartIndex(state.chart, time - 240);
    const visible = [];
    for (let index = startIndex; index < objects.length; index += 1) {
      const object = objects[index];
      if (object.time > time + preempt) break;
      if (visualObjectEnd(object) < time - 240) continue;
      visible.push(object);
    }

    if (state.followPoints) drawFollowPoints(scene, objects, time, preempt, radius, runtime);
    for (let index = visible.length - 1; index >= 0; index -= 1) {
      const object = visible[index];
      if (object.kind === "slider") drawSlider(scene, object, time, preempt, radius, skin, mapColors);
      else if (object.kind === "spinner") drawSpinner(scene, object, time, preempt, skin);
    }


    for (let index = visible.length - 1; index >= 0; index -= 1) {
      const object = visible[index];
      if (object.kind === "circle") drawHitCircle(scene, object, time, preempt, radius, skin, mapColors, true);
      else if (object.kind === "slider" && time < object.time + 250) {
        drawHitCircle(scene, object, time, preempt, radius, skin, mapColors, true);
      }
    }
    drawReplayJudgements(scene, time, mode, radius);
    if (state.replay) drawReplayCursor(scene, time, skin);
    else if (state.autoCursor) drawAutoplayCursor(scene, objects, time, preempt, radius, skin);
    if (sampleScene) {
      let arrows = 0;
      for (const primitive of scene.primitives) if (primitive.name === "reverseArrow") arrows++;
      canvas.dataset.reverseArrowCount = String(arrows);
    }
    canvas.dataset.primitiveCount = String(scene.primitives.length);
    submitScene(scene);
  }

  const parsedColorCache = new Map();

  function parseColor(value) {
    if (Array.isArray(value)) return value.slice(0, 4);
    const key = String(value || "#ffffff").trim().toLowerCase();
    if (parsedColorCache.has(key)) return parsedColorCache.get(key).slice();
    let result = [1, 1, 1, 1];
    if (/^#[0-9a-f]{3}$/i.test(key)) {
      result = [
        parseInt(key[1] + key[1], 16) / 255,
        parseInt(key[2] + key[2], 16) / 255,
        parseInt(key[3] + key[3], 16) / 255,
        1,
      ];
    } else if (/^#[0-9a-f]{6}$/i.test(key)) {
      result = [
        parseInt(key.slice(1, 3), 16) / 255,
        parseInt(key.slice(3, 5), 16) / 255,
        parseInt(key.slice(5, 7), 16) / 255,
        1,
      ];
    } else {
      const match = key.match(/^rgba?\(([^)]+)\)$/);
      if (match) {
        const parts = match[1].split(/[\s,/]+/).filter(Boolean).map(Number);
        result = [
          clamp((parts[0] || 0) / 255, 0, 1),
          clamp((parts[1] || 0) / 255, 0, 1),
          clamp((parts[2] || 0) / 255, 0, 1),
          clamp(parts.length > 3 ? parts[3] : 1, 0, 1),
        ];
      }
    }
    parsedColorCache.set(key, result);
    return result.slice();
  }

  function addCapsule(scene, from, to, radius, color, alpha = 1, innerRadius = 0) {
    if (!Number.isFinite(radius) || radius <= 0 || alpha <= 0) return;
    const rgba = parseColor(color);
    rgba[3] *= clamp(alpha, 0, 1);
    if (rgba[3] <= 0) return;
    scene.primitives.push({
      x1: from.x,
      y1: from.y,
      x2: to.x,
      y2: to.y,
      radius,
      innerRadius: clamp(innerRadius, 0, Math.max(0, radius - 0.01)),
      color: rgba,
    });
  }

  function addCircle(scene, position, radius, color, alpha = 1) {
    addCapsule(scene, position, position, radius, color, alpha, 0);
  }

  function addRing(scene, position, radius, width, color, alpha = 1) {
    addCapsule(scene, position, position, radius, color, alpha, Math.max(0, radius - width));
  }

  function addPolyline(scene, points, radius, color, alpha = 1) {
    for (let index = 1; index < points.length; index += 1) {
      addCapsule(scene, points[index - 1], points[index], radius, color, alpha);
    }
  }

  function addSprite(scene, image, position, width, height, color = "#ffffff", alpha = 1, options = {}) {
    if (!scene.images?.[image] || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 || alpha <= 0) return;
    scene.primitives.push({
      type: "sprite",
      image,
      x: position.x,
      y: position.y,
      width,
      height,
      anchorX: options.anchorX ?? 0.5,
      anchorY: options.anchorY ?? 0.5,
      rotation: options.rotation || 0,
      flipX: Boolean(options.flipX),
      flipY: Boolean(options.flipY),
      opacity: clamp(alpha, 0, 1),
      additive: Boolean(options.additive),
      color: parseColor(color),
      name: options.name || "",
    });
  }

  function drawPlayfieldFrame(scene) {
    const color = "rgba(255, 255, 255, .055)";
    addCapsule(scene, { x: 0, y: 0 }, { x: 512, y: 0 }, 0.65, color);
    addCapsule(scene, { x: 512, y: 0 }, { x: 512, y: 384 }, 0.65, color);
    addCapsule(scene, { x: 512, y: 384 }, { x: 0, y: 384 }, 0.65, color);
    addCapsule(scene, { x: 0, y: 384 }, { x: 0, y: 0 }, 0.65, color);
  }

  function drawGrid(scene) {
    for (let x = 0; x <= 512; x += 64) {
      addCapsule(scene, { x, y: 0 }, { x, y: 384 }, x === 256 ? 0.55 : 0.32, "rgba(255,255,255,.08)");
    }
    for (let y = 0; y <= 384; y += 48) {
      addCapsule(scene, { x: 0, y }, { x: 512, y }, y === 192 ? 0.55 : 0.32, "rgba(255,255,255,.08)");
    }
  }

  // Every component of a Stable replay shares its native path and clock.
  // The ordinary preview keeps its Lazer geometry when the replay is removed.
  const stableVisualEndIndexes = new WeakMap();
  function stableReplayGeometry() {
    return state.replayRuntime?.client === "stable" && Number(state.chart?.mode || 0) === 0;
  }
  function visualObjectEnd(object) {
    return stableReplayGeometry() && object.kind === "slider"
      ? rules.stableSliderTiming(object).endTime : object.endTime;
  }
  function visualObjectStartIndex(chart, minimumEndTime) {
    if (!stableReplayGeometry()) return rules.visibleObjectStartIndex(chart, minimumEndTime);
    let ends = stableVisualEndIndexes.get(chart);
    if (!ends) {
      let maximum = -Infinity;
      ends = chart.hitObjects.map(object => maximum = Math.max(maximum, visualObjectEnd(object)));
      stableVisualEndIndexes.set(chart, ends);
    }
    let low = 0, high = ends.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (ends[middle] < minimumEndTime) low = middle + 1;
      else high = middle;
    }
    return low;
  }
  function visualObjectPosition(object, radius) {
    return stableReplayGeometry() ? rules.stableObjectPosition(object, state.mods, radius)
      : rules.objectPosition(object, state.mods, radius);
  }
  function visualSliderPath(object) {
    return stableReplayGeometry() ? object.runtimeStablePath : object.runtimePath;
  }
  function visualSliderPathPoint(object, progress, radius) {
    const transform = stableReplayGeometry() ? rules.stableTransformPoint : rules.transformPoint;
    return transform(rules.pointAlongPath(visualSliderPath(object), progress), state.mods, radius, object.stackHeight || 0);
  }
  function visualSliderPosition(object, time, radius) {
    return stableReplayGeometry() ? rules.stableSliderPoint(object, time, state.mods, radius)
      : rules.sliderPoint(object, rules.sliderProgress(object, time), state.mods, radius);
  }

  function drawHitCircle(scene, object, time, preempt, radius, skin, colors, drawApproach) {
    const alpha = objectAlpha(object, time, preempt);
    if (alpha <= 0) return;
    const position = visualObjectPosition(object, radius);
    const color = colors[positiveModulo(object.comboColor, colors.length)];
    const useSprites = Boolean(skin.spriteSkin && scene.images?.hitCircle);
    const record = state.replayRuntime?.records.get(object);
    const animationTime = record ? (record.hitTime ?? Infinity) : object.time;
    const delta = object.time - time;
    const animationDelta = animationTime - time;
    if (drawApproach && delta > 0 && time < animationTime && !state.mods.has("HD")) {
      const approachRadius = radius * (1 + 3 * clamp(delta / preempt, 0, 1));
      if (useSprites && scene.images.approachCircle) {
        const approachSize = currentSkinRuntime()?.logicalSize?.(
          "approachCircle", approachRadius, approachRadius * 2, approachRadius * 2,
        ) || { width: approachRadius * 2, height: approachRadius * 2 };
        addSprite(scene, "approachCircle", position, approachSize.width, approachSize.height, color || skin.approach, approachAlpha(object, time, preempt));
      } else {
        const approachWidth = Math.max(2, radius * 0.08);
        addRing(scene, position, approachRadius, approachWidth, color || skin.approach, alpha * 0.9);
      }
    }
    const hitProgress = clamp((time - animationTime) / 240, 0, 1);
    // Legacy skin pieces expand to 1.4x over 240ms using easing-out.
    // Version 2+ combo digits fade over 60ms without enlarging.
    const hitScale = 1 + 0.4 * (1 - (1 - hitProgress) ** 2);
    const displayRadius = radius * (state.hitAnim && time > animationTime ? hitScale : 1);
    if (useSprites) {
      const runtime = currentSkinRuntime();
      const customSliderStart = object.kind === "slider" && scene.images.sliderStartCircle;
      const baseKey = customSliderStart ? "sliderStartCircle" : "hitCircle";
      // Stable intentionally does not fall back to hitcircleoverlay when a
      // custom sliderstartcircle exists without its matching overlay.
      let overlayKey = customSliderStart
        ? (scene.images.sliderStartCircleOverlay ? "sliderStartCircleOverlay" : null)
        : (scene.images.hitCircleOverlay ? "hitCircleOverlay" : null);
      if (overlayKey === "hitCircleOverlay") overlayKey = runtime?.getFrame?.(overlayKey, time - object.time + preempt, 1000 / 60) || overlayKey;
      const baseSize = runtime?.logicalSize?.(baseKey, displayRadius, displayRadius * 2, displayRadius * 2)
        || { width: displayRadius * 2, height: displayRadius * 2 };
      const overlaySize = overlayKey
        ? runtime?.logicalSize?.(overlayKey, displayRadius, displayRadius * 2, displayRadius * 2)
          || { width: displayRadius * 2, height: displayRadius * 2 }
        : null;
      const overlayAbove = runtime?.config?.hitCircleOverlayAboveNumber !== false;
      addSprite(scene, baseKey, position, baseSize.width, baseSize.height, color || "#ffffff", alpha);
      if (overlayKey && overlaySize && !overlayAbove) {
        addSprite(scene, overlayKey, position, overlaySize.width, overlaySize.height, "#ffffff", alpha);
      }
      const modernFont = runtime?.config?.version === "latest" || Number(runtime?.config?.version || 2) >= 2;
      const numberAlpha = modernFont && time > animationTime
        ? clamp(1 - (time - animationTime) / 60, 0, 1) : alpha;
      addSkinComboNumber(scene, String(object.comboNumber), position, modernFont ? radius : displayRadius, numberAlpha);
      if (overlayKey && overlaySize && overlayAbove) {
        addSprite(scene, overlayKey, position, overlaySize.width, overlaySize.height, "#ffffff", alpha);
      }
      return;
    }
    const comboBorderWidth = clamp(radius * 0.13, 3, 6);
    const innerRadius = Math.max(2, displayRadius - comboBorderWidth);
    const rimWidth = clamp(radius * 0.055, 1.3, 2.5);
    addCircle(scene, position, displayRadius + 1.8, "rgba(0,0,0,.45)", alpha * 0.7);
    addCircle(scene, position, innerRadius, skin.circleFill, alpha);
    addRing(scene, position, displayRadius, comboBorderWidth, color || skin.circleBorder, alpha);
    addRing(scene, position, innerRadius, rimWidth, skin.circleBorder, alpha);
    addComboNumber(scene, String(object.comboNumber), position, radius, skin.number, alpha);
  }

  function drawSlider(scene, object, time, preempt, radius, skin, colors) {
    const pathAlpha = sliderAlpha(object, time, preempt);
    const path = visualSliderPath(object), endTime = visualObjectEnd(object);
    if (pathAlpha <= 0 || !path?.points?.length) return;
    const color = colors[positiveModulo(object.comboColor, colors.length)];
    const useSprites = Boolean(skin.spriteSkin);
    // Legacy hitcircle PNGs include five padding pixels on each side;
    // slider bodies do not. Match osu!'s 59/64 legacy path radius.
    const bodyRadius = radius * (skin.spriteSkin ? 59 / 64 : 1);
    const borderWidth = clamp(bodyRadius * 0.1, 2, 5);
    let startProgress = 0;
    let endProgress = 1;
    if (state.snakeIn && time < object.time) {
      const snakeDuration = Math.min(420, preempt * 0.7);
      endProgress = clamp((time - (object.time - snakeDuration)) / Math.max(1, snakeDuration), 0, 1);
    }
    if (state.snakeOut && time >= object.time) {
      const duration = Math.max(1, endTime - object.time);
      const snakeDuration = Math.min(220, Math.max(60, duration * 0.3));
      const amount = clamp((time - (endTime - snakeDuration)) / snakeDuration, 0, 1);
      if ((object.repeats || 1) % 2 === 0) endProgress = Math.min(endProgress, 1 - amount);
      else startProgress = Math.max(startProgress, amount);
    }
    const points = sliderPathSlice(object, startProgress, endProgress, radius);
    const trackColor = skin.slider || color || "#111111";
    scene.primitives.push({ type: "slider-path", points, radius,
      border: parseColor(skin.sliderBorder), track: parseColor(trackColor), opacity: pathAlpha });
    if (useSprites && scene.images.hitCircle && endProgress >= 0.999) {
      const runtime = currentSkinRuntime();
      const customTail = Boolean(scene.images.sliderEndCircle);
      const tailKey = customTail ? "sliderEndCircle" : "hitCircle";
      const overlayKey = customTail
        ? (scene.images.sliderEndCircleOverlay ? "sliderEndCircleOverlay" : null)
        : (scene.images.hitCircleOverlay ? "hitCircleOverlay" : null);
      const endPosition = visualSliderPathPoint(object, 1, radius);
      const endSize = runtime?.logicalSize?.(tailKey, radius, radius * 2, radius * 2)
        || { width: radius * 2, height: radius * 2 };
      addSprite(scene, tailKey, endPosition, endSize.width, endSize.height, color || "#ffffff", pathAlpha);
      if (overlayKey) {
        const overlaySize = runtime?.logicalSize?.(overlayKey, radius, radius * 2, radius * 2)
          || { width: radius * 2, height: radius * 2 };
        addSprite(scene, overlayKey, endPosition, overlaySize.width, overlaySize.height, "#ffffff", pathAlpha);
      }
    }
    const nativeTicks = stableReplayGeometry();
    const tickEvents = nativeTicks ? window.VipStableSlider.tickEvents(object, rules)
      : (object.runtimeTicks || []).map(pathProgress => ({ pathProgress }));
    for (const tick of tickEvents) {
      if (tick.pathProgress < startProgress || tick.pathProgress > endProgress) continue;
      const tickPosition = nativeTicks ? visualSliderPosition(object, tick.time, radius)
        : visualSliderPathPoint(object, tick.pathProgress, radius);
      const tickAlpha = nativeTicks ? stableTickVisualAlpha(object, tick, time, preempt, pathAlpha)
        : sliderTickVisualAlpha(object, tick.pathProgress, time, preempt, pathAlpha);
      if (tickAlpha <= 0) continue;
      if (useSprites && scene.images.sliderScorePoint) {
        const runtime = currentSkinRuntime();
        const tickKey = runtime?.getFrame?.("sliderScorePoint", time - object.time + preempt) || "sliderScorePoint";
        const tickSize = runtime?.logicalSize?.(tickKey, radius, radius * 0.5, radius * 0.5)
          || { width: Math.max(5, radius * 0.5), height: Math.max(5, radius * 0.5) };
        addSprite(scene, tickKey, tickPosition, tickSize.width, tickSize.height, "#ffffff", tickAlpha * 0.86);
      } else {
        addCircle(scene, tickPosition, Math.max(2.2, radius * 0.12), skin.circleBorder, tickAlpha * 0.72);
      }
    }
    const spans = Math.max(1, Number(object.repeats) || 1);
    const spanDuration = Math.max(1, (endTime - object.time) / spans);
    const activeSpan = stableReplayGeometry()
      ? Math.min(spans - 1, rules.stableSliderTiming(object).spanEndTimes.filter(end => end < time).length)
      : Math.min(spans - 1, Math.max(0, Math.floor((time - object.time) / spanDuration)));
    if (spans > 1 && time < endTime
      && activeSpan < spans - 1 && endProgress - startProgress > 0.001) {
      const repeatProgress = activeSpan % 2 === 0 ? 1 : 0;
      const repeatPosition = visualSliderPathPoint(object, repeatProgress, radius);
      const reverseAlpha = state.mods.has("HD")
        ? objectFadeInAlpha(object, time, preempt)
        : pathAlpha;
      if (useSprites && scene.images.reverseArrow) {
        const beforeProgress = repeatProgress === 1 ? 0.98 : 0.02;
        const beforeRepeat = visualSliderPathPoint(object, beforeProgress, radius);
        // A reverse arrow points back INTO the path. Aristia draws this
        // as a half-circle, so the old outward vector put its arc below
        // an upward slider instead of above it (a 180-degree inversion).
        const rotation = Math.atan2(beforeRepeat.y - repeatPosition.y, beforeRepeat.x - repeatPosition.x);
        const runtime = currentSkinRuntime();
        const arrowSize = runtime?.logicalSize?.("reverseArrow", radius, radius * 2, radius * 2)
          || { width: radius * 2, height: radius * 2 };
        addSprite(scene, "reverseArrow", repeatPosition, arrowSize.width, arrowSize.height, "#ffffff", reverseAlpha * 0.9, {
          rotation,
          name: "reverseArrow",
        });
      } else {
        addRing(scene, repeatPosition, radius * 0.54, Math.max(1.5, radius * 0.08), skin.circleBorder, reverseAlpha * 0.82);
      }
    }
    if (time >= object.time && time <= endTime && endTime > object.time) {
      const ball = visualSliderPosition(object, time, radius);
      if (useSprites && scene.images.sliderBall) {
        const runtime = currentSkinRuntime();
        const followKey = runtime?.getFrame?.("sliderFollowCircle", time - object.time) || "sliderFollowCircle";
        const followSize = runtime?.logicalSize?.(followKey, radius, radius * 4, radius * 4)
          || { width: radius * 4, height: radius * 4 };
        const velocity = (path?.length || object.pixelLength || 0) / spanDuration;
        const frameDelay = Math.max(0.15 / Math.max(0.001, velocity) * (1000 / 60), 1000 / 60);
        const ballKey = runtime?.getFrame?.("sliderBall", time - object.time, frameDelay) || "sliderBall";
        const ballSize = runtime?.logicalSize?.(ballKey, radius, radius * (170 / 64), radius * (170 / 64))
          || { width: radius * (170 / 64), height: radius * (170 / 64) };
        if (scene.images.sliderFollowCircle && (!state.replayRuntime || state.replayRuntime.held(object, time))) {
          const followFade = clamp((time - object.time) / 150, 0, 1);
          const followScale = 0.5 + 0.5 * (1 - (1 - followFade) * (1 - followFade));
          addSprite(scene, followKey, ball, followSize.width * followScale, followSize.height * followScale, "#ffffff", followFade);
        }
        if (scene.images.sliderBallNd && runtime?.config?.useDefaultSliderBallLayers !== false) {
          const size = runtime?.logicalSize?.("sliderBallNd", radius, ballSize.width, ballSize.height) || ballSize;
          addSprite(scene, "sliderBallNd", ball, size.width, size.height, "#050505", 1);
        }
        addSprite(
          scene,
          ballKey,
          ball,
          ballSize.width,
          ballSize.height,
          state.tintSliderBall && runtime?.config?.allowSliderBallTint !== false ? color : "#ffffff",
          1,
          { flipX: runtime?.config?.sliderBallFlip !== false && activeSpan % 2 === 1,
            rotation: sliderBallRotation(object, time, radius, activeSpan) },
        );
        for (const [key, tint] of [["sliderBallSpec", "#ffffff"]]) {
          if (!scene.images[key] || runtime?.config?.useDefaultSliderBallLayers === false) continue;
          const size = runtime?.logicalSize?.(key, radius, ballSize.width, ballSize.height) || ballSize;
          addSprite(scene, key, ball, size.width, size.height, tint, 1, { additive: key === "sliderBallSpec" });
        }
      } else {
        addRing(scene, ball, radius * 1.35, Math.max(1.6, radius * 0.07), skin.circleBorder, 0.6);
        addCircle(scene, ball, radius + 1.8, "rgba(0,0,0,.45)", 0.7);
        addCircle(scene, ball, radius, state.tintSliderBall ? color : skin.circleBorder, 1);
        addCircle(scene, ball, Math.max(2, radius - borderWidth), skin.circleFill, 1);
      }
    }
  }

  function sliderBallRotation(object, time, radius, activeSpan) {
    const progress = rules.sliderProgress(object, time);
    const direction = activeSpan % 2 ? -1 : 1;
    const a = stableReplayGeometry() ? visualSliderPosition(object, time - 0.01 * direction, radius)
      : visualSliderPathPoint(object, Math.max(0, progress - 0.001), radius);
    const b = stableReplayGeometry() ? visualSliderPosition(object, time + 0.01 * direction, radius)
      : visualSliderPathPoint(object, Math.min(1, progress + 0.001), radius);
    // Flip the animation on a reverse span; its texture remains aligned to the path.
    return Math.atan2(b.y - a.y, b.x - a.x)
      + (currentSkinRuntime()?.config?.sliderBallFlip === false && activeSpan % 2 === 1 ? Math.PI : 0);
  }

  function drawSpinner(scene, object, time, preempt, skin) {
    const alpha = spinnerAlpha(object, time, preempt);
    if (alpha <= 0) return;
    // Legacy spinner sprites live in the 640x480 window, with a fixed .625 scale.
    // They do not change size with CS or inherit HR's playfield reflection.
    const center = { x: 256, y: 200 };
    const progress = object.endTime > object.time
      ? clamp((time - object.time) / (object.endTime - object.time), 0, 1) : 0;
    const rotation = state.replayRuntime ? state.replayRuntime.spinnerAngle(object, time) : Math.max(0, time - object.time) / 1000 * Math.PI * 2 * 5;
    const runtime = currentSkinRuntime();
    const sprite = (key, scale = 1, angle = 0, tint = "#ffffff", opacity = alpha) => {
      if (!scene.images[key]) return;
      const size = runtime?.logicalSize?.(key, 40, 0, 0);
      if (size?.width > 0 && size?.height > 0) addSprite(scene, key, center,
        size.width * scale, size.height * scale, tint, opacity, { rotation: angle, additive: key === "spinnerGlow" });
    };
    if (skin.spriteSkin && (scene.images.spinnerTop || scene.images.spinnerCircle)) {
      if (runtime?.config?.spinnerStyle !== 1 && scene.images.spinnerTop) {
        const scale = 0.8 + 0.2 * (1 - (1 - progress) * (1 - progress));
        sprite("spinnerGlow", scale, 0, "#0397ff", alpha * progress);
        sprite("spinnerBottom", scale, rotation / (scene.images.spinnerMiddle2 ? 6 : 3));
        sprite("spinnerTop", scale, rotation / (scene.images.spinnerMiddle2 ? 2 : 1));
        sprite("spinnerMiddle2", scale, rotation);
        sprite("spinnerMiddle", scale, 0, [1, 1 - progress, 1 - progress, 1]);
      } else {
        sprite("spinnerBackground", 1, 0, "#646464");
        sprite("spinnerCircle", 1, rotation);
      }
      sprite("spinnerApproachCircle", 1.86 + (0.1 - 1.86) * progress);
      return;
    }
    // A skin with no spinner graphics still exposes its duration without fake textures.
    addRing(scene, center, 104, 2.2, skin.circleBorder, alpha);
    addRing(scene, center, 104 * (1 - progress), 2, skin.approach, alpha);
  }

  function sliderPathSlice(object, startProgress, endProgress, radius) {
    const path = visualSliderPath(object);
    const start = clamp(startProgress, 0, 1);
    const end = clamp(endProgress, start, 1);
    const points = [rules.pointAlongPath(path, start)];
    for (let index = 1; index < path.points.length - 1; index += 1) {
      const progress = path.length ? path.cumulative[index] / path.length : 0;
      if (progress > start && progress < end) points.push(path.points[index]);
    }
    points.push(rules.pointAlongPath(path, end));
    const transform = stableReplayGeometry() ? rules.stableTransformPoint : rules.transformPoint;
    return points.map((point) => transform(
      point,
      state.mods,
      radius,
      object.stackHeight || 0,
    ));
  }

  function drawFollowPoints(scene, objects, time, preempt, radius, runtime) {
    // Aristia's bundled followpoint.png is an intentionally blank placeholder.
    if (!runtime || runtime === window.AristiaSkin) return;
    if (!scene.images[runtime.getFrame?.("followPoint", 0) || "followPoint"]) return;
    // ppy/osu: follow points are spaced in playfield units, and each point has
    // its own clock between the stacked end and the next object's stacked head.
    const spacing = 32;
    const fadeDuration = 400;
    const lead = 800 * Math.min(1, preempt / 450);
    const minTime = time - fadeDuration;
    const maxTime = time + lead;
    const startIndex = Math.min(lowerBoundObjects(objects, minTime), visualObjectStartIndex(state.chart, minTime) + 1);
    for (let index = Math.max(1, startIndex); index < objects.length; index += 1) {
      const object = objects[index];
      const previous = objects[index - 1];
      const fromTime = visualObjectEnd(previous);
      if (Math.min(fromTime, object.time) > maxTime) break;
      if (Math.max(fromTime, object.time) <= minTime || object.newCombo
        || object.kind === "spinner" || previous.kind === "spinner") continue;
      const from = previous.kind === "slider"
        ? visualSliderPathPoint(previous, previous.repeats % 2 ? 1 : 0, radius)
        : visualObjectPosition(previous, radius);
      const to = visualObjectPosition(object, radius);
      const dx = to.x - from.x, dy = to.y - from.y;
      const length = Math.floor(Math.hypot(dx, dy));
      const rotation = Math.atan2(dy, dx);
      for (let offset = spacing * 1.5; offset < length - spacing; offset += spacing) {
        const fraction = offset / length;
        const fadeOut = fromTime + (object.time - fromTime) * fraction;
        const age = time - (fadeOut - lead);
        const remaining = fadeOut + fadeDuration - time;
        if (age <= 0 || remaining <= 0) continue;
        const alpha = Math.min(1, age / fadeDuration, remaining / fadeDuration);
        const motion = (1 - Math.min(1, age / fadeDuration)) ** 2;
        const position = { x: from.x + dx * (fraction - 0.1 * motion), y: from.y + dy * (fraction - 0.1 * motion) };
        const key = runtime.getFrame?.("followPoint", age) || "followPoint";
        if (!scene.images[key]) continue;
        const size = runtime.logicalSize(key, radius, radius / 8, radius / 8);
        const scale = (1 + motion * 0.5) * Math.min(1, 2 * radius / size.width, radius / size.height);
        addSprite(scene, key, position, size.width * scale, size.height * scale, "#ffffff", alpha, { rotation });
      }
    }
  }

  function replayFrameAt(time) {
    return state.replayRuntime?.sample(time) || null;
  }

  // The bundled cursor has a small white core inside a 200px glow texture.
  // Its 128px box and 48px trail keep that core visible at the default 1x.
  // Imported skins retain their own logical sprite dimensions.
  function importedCursorSize(runtime, key, fallback) {
    if (!runtime || runtime === window.AristiaSkin) return { width: fallback, height: fallback };
    return runtime.logicalSize?.(key, 64, fallback, fallback) || { width: fallback, height: fallback };
  }

  function drawReplayCursor(scene, time, skin) {
    const frame = replayFrameAt(time);
    if (!frame) {
      updateReplayKeyState(0);
      return;
    }
    const position = { x: frame.x, y: frame.y };
    const size = clamp(state.cursorSize, 0.1, 2);
    const runtime = currentSkinRuntime();
    if (skin.spriteSkin && scene.images?.cursor) {
      if (scene.images.cursorTrail) {
        const trailSize = importedCursorSize(runtime, "cursorTrail", 48);
        const frames = state.replay.frames;
        let drawn = 0;
        for (let index = Math.min(frame.index, frames.length - 1); index >= 0 && drawn < 7; index -= 1) {
          const sample = frames[index];
          const age = frame.time - Number(sample[0]);
          if (age > 95) break;
          addSprite(scene, "cursorTrail", { x: Number(sample[1]), y: Number(sample[2]) },
            trailSize.width * size, trailSize.height * size, "#ffffff", clamp(0.58 - age / 180, 0.08, 0.58));
          drawn += 1;
        }
      }
      const cursorSize = importedCursorSize(runtime, "cursor", 128);
      addSprite(scene, "cursor", position, cursorSize.width * size, cursorSize.height * size, "#ffffff", 1);
    } else {
      addCircle(scene, { x: position.x + 2.5 * size, y: position.y + 3 * size }, 12 * size, "rgba(0,0,0,.35)", 0.75);
      addRing(scene, position, 11.5 * size, 2.4 * size, "#ffffff", 0.96);
      addRing(scene, position, 7.2 * size, 1.3 * size, "#89dceb", 0.96);
      addCircle(scene, position, 2.4 * size, "#ffffff", 1);
    }
    canvas.dataset.cursorMode = "replay";
    canvas.dataset.replayButtons = String(frame.buttons);
    updateReplayKeyState(frame.buttons);
  }

  function drawAutoplayCursor(scene, objects, time, preempt, radius, skin) {
    const position = rules.autoplayCursor(objects, time, preempt, state.mods, radius);
    if (!position) return;
    const size = clamp(state.cursorSize, 0.1, 2);
    if (skin.spriteSkin && scene.images?.cursor) {
      const runtime = currentSkinRuntime();
      const trailSize = importedCursorSize(runtime, "cursorTrail", 48);
      const cursorSize = importedCursorSize(runtime, "cursor", 128);
      if (scene.images.cursorTrail) {
        addSprite(scene, "cursorTrail", position, trailSize.width * size, trailSize.height * size, "#ffffff", 0.8);
      }
      addSprite(scene, "cursor", position, cursorSize.width * size, cursorSize.height * size, "#ffffff", 1);
      canvas.dataset.cursorMode = "autoplay";
      return;
    }
    addCircle(scene, { x: position.x + 2.5 * size, y: position.y + 3 * size }, 12 * size, "rgba(0,0,0,.35)", 0.75);
    addRing(scene, position, 11.5 * size, 2.4 * size, "#ffffff", 0.96);
    addRing(scene, position, 7.2 * size, 1.3 * size, "#89dceb", 0.96);
    addCircle(scene, position, 2.4 * size, "#ffffff", 1);
    canvas.dataset.cursorMode = "autoplay";
  }

  function objectAlpha(object, time, preempt) {
    const record = state.replayRuntime?.records.get(object);
    const hitTime = record ? (record.hitTime ?? record.expire) : object.time;
    const delta = hitTime - time;
    const postHitFade = state.hitAnim ? 240 : 0;
    if (object.time - time > preempt || time > hitTime + postHitFade) return 0;
    // Hidden objects must be gone at the hit instant. Applying the regular
    // post-hit animation here creates a visible ghost after autoplay presses
    // the note, which does not match osu!'s Hidden presentation.
    if (delta < 0) {
      if (state.mods.has("HD")) return 0;
      return postHitFade > 0 ? clamp(1 + delta / postHitFade, 0, 1) : 0;
    }
    const fadeIn = objectFadeInAlpha(object, time, preempt);
    if (!state.mods.has("HD")) return fadeIn;
    const sinceAppearance = preempt - delta;
    // osu!lazer's OsuModHidden starts fading once its shortened 0.4x
    // preempt fade-in has completed, then fades for another 0.3x preempt.
    const hiddenFadeOutStart = preempt * 0.4;
    const hiddenFadeOut = 1 - clamp(
      (sinceAppearance - hiddenFadeOutStart) / Math.max(1, preempt * 0.3),
      0,
      1,
    );
    return fadeIn * hiddenFadeOut;
  }

  function approachAlpha(object, time, preempt) {
    const fadeIn = 400 * Math.min(1, preempt / 450);
    return 0.9 * clamp((time - (object.time - preempt)) / Math.min(fadeIn * 2, preempt), 0, 1);
  }

  function objectFadeInAlpha(object, time, preempt) {
    const sinceAppearance = time - (object.time - preempt);
    const duration = state.mods.has("HD")
      ? preempt * 0.4
      : 400 * Math.min(1, preempt / 450);
    return clamp(sinceAppearance / Math.max(1, duration), 0, 1);
  }

  function sliderAlpha(object, time, preempt) {
    const postEndFade = 70;
    const endTime = visualObjectEnd(object);
    const appearanceTime = object.time - preempt;
    if (time < appearanceTime) return 0;

    if (state.mods.has("HD")) {
      if (time >= endTime) return 0;
      const fadeStartTime = appearanceTime + preempt * 0.4;
      if (time <= fadeStartTime) return objectFadeInAlpha(object, time, preempt);
      // OsuModHidden applies FadeOut(..., Easing.Out) from the end of the
      // 0.4x fade-in all the way to the slider end. Easing.Out maps to the
      // quadratic complement here, avoiding the old visibility jump at head.
      const progress = clamp(
        (time - fadeStartTime) / Math.max(1, endTime - fadeStartTime),
        0,
        1,
      );
      return (1 - progress) ** 2;
    }

    if (time >= endTime + postEndFade) return 0;
    if (time > endTime) {
      return state.hitAnim ? clamp(1 - (time - endTime) / postEndFade, 0, 1) : 0;
    }
    if (time >= object.time) return 1;
    return objectFadeInAlpha(object, time, preempt);
  }

  function stableTickVisualAlpha(object, tick, time, preempt, pathAlpha) {
    if (time >= tick.time) return 0;
    const timing = rules.stableSliderTiming(object);
    let fadeStart, fadeEnd;
    if (tick.spanIndex === 0) {
      const snakeStart = object.time - preempt;
      const snakeEnd = state.snakeIn ? object.time - preempt * 2 / 3 : snakeStart;
      fadeStart = Math.max(tick.spanProgress * (snakeEnd - snakeStart) + snakeStart,
        (tick.time - object.time) / 2 + object.time - preempt * 2 / 3);
      fadeEnd = Math.min(fadeStart + 150, tick.time - 36);
    } else {
      const spanStart = timing.spanEndTimes[tick.spanIndex - 1] ?? object.time;
      fadeEnd = spanStart + (tick.time - spanStart) / 2;
      fadeStart = fadeEnd - 200;
    }
    const fadeIn = fadeEnd <= fadeStart ? Number(time >= fadeEnd)
      : clamp((time - fadeStart) / (fadeEnd - fadeStart), 0, 1);
    const fadeOutStart = Math.max(fadeEnd, tick.time - 1000);
    const fadeOut = state.mods.has("HD")
      ? 1 - clamp((time - fadeOutStart) / Math.max(1, tick.time - fadeOutStart), 0, 1) : 1;
    return pathAlpha * fadeIn * fadeOut;
  }

  function sliderTickVisualAlpha(object, pathProgress, time, preempt, fallbackAlpha) {
    if (!state.mods.has("HD")) return fallbackAlpha;
    const fadeDuration = Math.min(Math.max(1, preempt - 150), 1000);
    let maximum = 0;
    let eventsByProgress = sliderTickVisualEventCache.get(object);
    if (!eventsByProgress) {
      eventsByProgress = new Map();
      for (const tick of rules.sliderTickEvents(object)) {
        const key = tick.pathProgress.toFixed(6);
        if (!eventsByProgress.has(key)) eventsByProgress.set(key, []);
        eventsByProgress.get(key).push(tick);
      }
      sliderTickVisualEventCache.set(object, eventsByProgress);
    }
    for (const tick of eventsByProgress.get(pathProgress.toFixed(6)) || []) {
      const fadeStart = tick.time - fadeDuration;
      const alpha = time <= fadeStart
        ? 1
        : time >= tick.time
          ? 0
          : 1 - (time - fadeStart) / fadeDuration;
      maximum = Math.max(maximum, alpha);
    }
    return maximum;
  }

  function spinnerAlpha(object, time, preempt) {
    const fadeDurationIn = 400 * Math.min(1, preempt / 450);
    const appearanceTime = object.time - fadeDurationIn;
    if (time < appearanceTime) return 0;
    const fadeIn = clamp((time - appearanceTime) / Math.max(1, fadeDurationIn), 0, 1);
    if (time <= object.endTime) return fadeIn;
    const fadeDuration = state.mods.has("HD") ? preempt * 0.3 : 80;
    return clamp(1 - (time - object.endTime) / Math.max(1, fadeDuration), 0, 1);
  }

  const numberSegments = {
    0: "abcedf", 1: "bc", 2: "abged", 3: "abgcd", 4: "fgbc",
    5: "afgcd", 6: "afgecd", 7: "abc", 8: "abcdefg", 9: "abfgcd",
  };
  const segmentLines = {
    a: [[-0.38, -0.58], [0.38, -0.58]],
    b: [[0.42, -0.53], [0.42, -0.05]],
    c: [[0.42, 0.05], [0.42, 0.53]],
    d: [[-0.38, 0.58], [0.38, 0.58]],
    e: [[-0.42, 0.05], [-0.42, 0.53]],
    f: [[-0.42, -0.53], [-0.42, -0.05]],
    g: [[-0.36, 0], [0.36, 0]],
  };

  // A seven-segment "1" only has strokes on its right edge.  Treating every
  // digit as a fixed-width cell therefore offsets it visibly to the right of
  // the hit circle.  Measure the actual capsule geometry instead, so both an
  // individual digit and a multi-digit combo are centred by their painted
  // bounds rather than their nominal advance.
  const comboDigitBounds = Object.fromEntries(
    Object.entries(numberSegments).map(([digit, segments]) => {
      let minX = Infinity;
      let maxX = -Infinity;
      for (const segment of segments) {
        const line = segmentLines[segment];
        for (const point of line) {
          minX = Math.min(minX, point[0]);
          maxX = Math.max(maxX, point[0]);
        }
      }
      return [digit, { minX, maxX }];
    }),
  );

  function layoutComboDigits(digits, digitWidth, stroke) {
    const gap = Math.max(stroke * 1.2, digitWidth * 0.12);
    const glyphs = digits.map((digit) => {
      const bounds = comboDigitBounds[digit] || comboDigitBounds[0];
      // Capsule caps extend the visible glyph on each side by `stroke`.
      const left = bounds.minX * digitWidth - stroke;
      const right = bounds.maxX * digitWidth + stroke;
      return { digit, left, width: right - left };
    });
    const totalWidth = glyphs.reduce((width, glyph) => width + glyph.width, 0)
      + gap * Math.max(0, glyphs.length - 1);
    let cursor = -totalWidth / 2;

    return glyphs.map((glyph, index) => {
      const originX = cursor - glyph.left;
      cursor += glyph.width + (index < glyphs.length - 1 ? gap : 0);
      return { digit: glyph.digit, originX };
    });
  }

  function addComboNumber(scene, value, center, radius, color, alpha) {
    const digits = value.slice(-3).split("");
    const digitWidth = radius * 0.46;
    const height = radius * 0.82;
    const stroke = Math.max(0.9, radius * 0.045);
    for (const { digit, originX } of layoutComboDigits(digits, digitWidth, stroke)) {
      for (const segment of numberSegments[digit] || "") {
        const line = segmentLines[segment];
        addCapsule(scene, {
          x: center.x + originX + line[0][0] * digitWidth,
          y: center.y + line[0][1] * height,
        }, {
          x: center.x + originX + line[1][0] * digitWidth,
          y: center.y + line[1][1] * height,
        }, stroke, color, alpha);
      }
    }
  }

  function addSkinComboNumber(scene, value, center, radius, alpha) {
    const runtime = currentSkinRuntime();
    if (!runtime?.layoutDigits) {
      addComboNumber(scene, value, center, radius, "#ffffff", alpha);
      return;
    }
    let layout;
    try {
      layout = runtime.layoutDigits(value, radius);
    } catch {
      addComboNumber(scene, value, center, radius, "#ffffff", alpha);
      return;
    }
    for (const glyph of layout.digits) {
      addSprite(scene, glyph.image, {
        x: center.x + glyph.offsetX,
        y: center.y + glyph.offsetY,
      }, glyph.width, glyph.height, "#ffffff", alpha, {
        anchorX: glyph.anchorX,
        anchorY: glyph.anchorY,
      });
    }
  }

  function buildHitsoundEvents(chart) {
    const events = Number(chart?.mode) !== 0 && rulesetViewer ? rulesetViewer.soundEvents(chart, rules) : [];
    for (const object of Number(chart?.mode) !== 0 ? [] : chart?.hitObjects || []) {
      if (object.kind === "circle") {
        events.push({ time: object.time, kind: "hit", hitSound: object.hitSound || 0, object });
        continue;
      }
      if (object.kind !== "slider") continue;
      const spans = Math.max(1, Number(object.repeats) || 1);
      const spanDuration = Math.max(0, object.endTime - object.time) / spans;
      const edgeSounds = Array.isArray(object.edgeSounds) ? object.edgeSounds : [];
      const edgeSets = Array.isArray(object.edgeSets) ? object.edgeSets : [];
      events.push({ time: object.time, kind: "hit", hitSound: edgeSounds[0] ?? object.hitSound ?? 0,
        edgeSet: edgeSets[0], object });
      for (const tick of rules.sliderTickEvents(object)) {
        events.push({ time: tick.time, kind: "sliderTick", hitSound: 0, object });
      }
      for (let edge = 1; edge <= spans; edge += 1) {
        events.push({ time: object.time + spanDuration * edge, kind: "sliderEdge",
          hitSound: edgeSounds[edge] ?? object.hitSound ?? 0, edgeSet: edgeSets[edge], object });
      }
    }
    events.sort((a, b) => a.time - b.time);
    const timeline = buildTimingSampleTimeline(chart);
    for (const event of events) {
      // Legacy tick/body samples are selected at slider start (+6ms);
      // other nested samples use their own hit time with 5ms leniency.
      const sampleTime = event.object?.kind === "hold" ? event.object.endTime + 5
        : event.kind === "sliderTick" ? event.object.time + 6 : event.time + 5;
      event.timingSample = timingSampleAt(timeline, sampleTime);
    }
    const playbackEvents = state.replayRuntime ? [...state.replayRuntime.soundEvents(events), ...state.replayRuntime.breakEvents] : events;
    if (chart?.storyboard?.length && storyboardChart === chart) playbackEvents.push(...(storyboardRenderer?.samples() || []));
    return playbackEvents.sort((a,b) => a.time-b.time);
  }

  function sampleSetName(value) {
    const text = String(value ?? "").trim().toLowerCase();
    if (text === "2" || text === "soft") return "soft";
    if (text === "3" || text === "drum") return "drum";
    return "normal";
  }

  function buildTimingSampleTimeline(chart) {
    const fallback = { sampleSet: sampleSetName(chart?.general?.sampleSet), sampleIndex: 0,
      volume: clamp(Number(chart?.general?.sampleVolume ?? 100), 0, 100) / 100 };
    let timeline;
    if (Array.isArray(chart?.sampleTimeline)) {
      timeline = chart.sampleTimeline.map(point => Object.freeze({ time: Number(point.time) || 0,
        sampleSet: sampleSetName(point.sampleSet), sampleIndex: Math.max(0, Math.trunc(Number(point.sampleIndex) || 0)),
        volume: clamp(Number(point.volume ?? 1), 0, 1) }));
    } else {
      const groups = new Map();
      for (const point of chart?.timingPoints || []) {
        const time = Number(point.time) || 0;
        let group = groups.get(time);
        if (!group) groups.set(time, group = []);
        group.push(point);
      }
      timeline = [...groups].sort((a, b) => a[0] - b[0]).map(([time, points]) => {
        // A green sample control point wins over a coincident red point,
        // regardless of their file order. Point values do not inherit banks.
        const green = points.filter(point => !point.uninherited);
        const point = green.at(-1) || points[0];
        return Object.freeze({ time, sampleSet: point.sampleSet == null ? fallback.sampleSet : sampleSetName(point.sampleSet),
          sampleIndex: Math.max(0, Math.trunc(Number(point.sampleIndex) || 0)),
          volume: point.volume == null ? fallback.volume : clamp(Number(point.volume), 0, 100) / 100 });
      });
    }
    Object.defineProperty(timeline, "defaultSample", { value: Object.freeze(timeline[0] || fallback), enumerable: false });
    return timeline;
  }

  function timingSampleAt(timeline, time) {
    const index = lowerBoundObjects(timeline, time + 1e-7) - 1;
    return index >= 0 ? timeline[index] : timeline.defaultSample;
  }

  function parseSamplePair(value) {
    const parts = String(value || "").split(":");
    return { normalSet: Number(parts[0]) || 0, additionSet: Number(parts[1]) || 0 };
  }

  function resolvedHitsound(event) {
    const timing = event.timingSample || { sampleSet: state.chart?.general?.sampleSet || "normal", sampleIndex: 0, volume: 1 };
    const hit = String(event.object?.hitSample || "").split(":");
    const hasEdgeBank = event.edgeSet !== undefined && event.edgeSet !== null && event.edgeSet !== "";
    const edge = parseSamplePair(event.edgeSet);
    const normalSet = (hasEdgeBank ? edge.normalSet : Number(hit[0])) || timing.sampleSet;
    const additionSet = (hasEdgeBank ? edge.additionSet : Number(hit[1])) || normalSet;
    const slider = event.object?.kind === "slider";
    const volume = !slider && Number(hit[3]) > 0 ? clamp(Number(hit[3]) / 100, 0, 1) : timing.volume;
    return { normalSet: sampleSetName(normalSet), additionSet: sampleSetName(additionSet),
      sampleIndex: (!slider && Math.max(0, Math.trunc(Number(hit[2]) || 0))) || timing.sampleIndex || 0,
      volume, customFilename: slider ? "" : hit.slice(4).join(":").trim().replaceAll("\\", "/") };
  }

  function triggerHitsounds(previousTime, currentTime) {
    // Only the rare HTMLMediaElement/no-WebAudio fallback uses frame triggering.
    // Normal decoded playback queues sample deadlines ahead of rendering.
    if (!state.chart || state.paused || state.hitsoundVolume <= 0 || state.masterVolume <= 0) return;
    const events = state.hitsoundEvents;
    if (currentTime < previousTime || currentTime - previousTime > 100) {
      state.nextHitIndex = lowerBoundObjects(events, currentTime + 1);
      return;
    }
    while (state.nextHitIndex < events.length && events[state.nextHitIndex].time <= currentTime) {
      const event = events[state.nextHitIndex++];
      if (event.time > previousTime) playHitsound(event);
    }
  }

  function beginSkinHitsoundLoad(context) {
    const skinId = state.skin;
    const runtime = currentSkinRuntime();
    if (skinHitsoundId !== skinId) {
      skinHitsounds = null; skinHitsoundPromise = null; skinHitsoundId = skinId;
    }
    if (skinHitsounds) return Promise.resolve(skinHitsounds);
    if (skinHitsoundPromise) return skinHitsoundPromise;
    canvas.dataset.hitsoundSkin = `${skinId}-loading`;
    const fallback = window.AristiaSkin;
    const sources = [fallback?.loadHitsounds ? fallback.loadHitsounds(context) : Promise.resolve(null)];
    if (runtime && runtime !== fallback && runtime.loadHitsounds) sources.push(runtime.loadHitsounds(context));
    skinHitsoundPromise = Promise.allSettled(sources).then(results => {
      if (disposed || state.skin !== skinId) return null;
      const buffers = Object.assign({}, ...results.filter(result => result.status === "fulfilled").map(result => result.value || {}));
      skinHitsounds = buffers;
      canvas.dataset.hitsoundSkin = Object.keys(buffers).length ? `${skinId}-ready` : "unavailable";
      return buffers;
    });
    return skinHitsoundPromise;
  }

  function beginSongAudioLoad(context) {
    const url = songAudioUrl;
    if (!url) return Promise.resolve(null);
    if (songBuffer) return Promise.resolve(songBuffer);
    if (songBufferPromise) return songBufferPromise;
    canvas.dataset.songDecode = "loading";
    songBufferPromise = viewerFetch(url, { cache: "force-cache" }).then(response => {
      if (!response.ok) throw new Error(`Song HTTP ${response.status}`);
      return response.arrayBuffer();
    }).then(bytes => context.decodeAudioData(bytes)).then(buffer => {
      if (disposed || songAudioUrl !== url || audioContext !== context) return null;
      songBuffer = buffer;
      const mappedDuration = Number(state.difficulty?.durationMs || state.chart?.durationMs || state.duration);
      state.duration = playbackDuration(mappedDuration, buffer.duration * 1000);
      updateTimelineBounds();
      canvas.dataset.songDecode = "ready";
      return buffer;
    }).catch(() => {
      if (songAudioUrl === url) canvas.dataset.songDecode = "media-fallback";
      return null;
    });
    return songBufferPromise;
  }

  function currentPlaybackTime(audible = false) {
    if (audioTimeline?.running) return audioTimeline.position(audible);
    if (mediaMusicSession && Number.isFinite(audio.currentTime)) {
      const position = audio.currentTime * 1000;
      if (!audible) return position;
      // Samples already sent to the device still drain after native waiting.
      // Follow those samples to the held position, then freeze with the music.
      const pending = Math.max(0, mediaMusicSession.holdGraphTime - audioTimeline.outputTime());
      return Math.max(mediaMusicSession.holdMinimum, position - pending * 1000 * playbackRate());
    }
    if (state.audioAvailable && state.hasAudio && !audio.paused && !audio.ended && Number.isFinite(audio.currentTime)) return audio.currentTime * 1000;
    return state.currentTime;
  }

  function holdMediaMusic() {
    if (!mediaMusicSession || mediaMusicSession.waiting || disposed || state.paused) return;
    const position = currentPlaybackTime(true);
    mediaMusicSession.holdGraphTime = audioContext.currentTime;
    mediaMusicSession.holdMinimum = position;
    mediaMusicSession.waiting = true;
    state.currentTime = clamp(position, 0, state.duration);
    state.clockTime = state.currentTime;
    audioTimeline.stop();
    stopActiveAudio();
    video.pause();
  }

  function resumeMediaMusic() {
    const session = mediaMusicSession;
    if (!session || disposed || state.paused || session.musicGeneration !== musicStartGeneration
      || session.generation !== playbackStartGeneration || audio.paused || audio.seeking || audio.ended
      || audio.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) return;
    if (!session.waiting && audioTimeline.running) return;
    session.waiting = false;
    state.currentTime = audio.currentTime * 1000;
    state.clockTime = state.currentTime;
    audioTimeline.start({ offsetMs: state.currentTime, rate: playbackRate(), startDelayMs: 0,
      positionProvider: () => audio.currentTime * 1000 });
    syncVideo(state.currentTime, true, true);
  }

  function connectMediaMusicSource() {
    if (mediaMusicSource) return;
    mediaMusicSource = audioContext.createMediaElementSource(audio);
    mediaMusicSource.connect(musicBus);
    syncAudioGains();
  }

  function startSharedAudio() {
    if (!audioTimeline || disposed || state.paused) return;
    const musicGeneration = ++musicStartGeneration;
    mediaMusicSession = null;
    audio.pause();
    stopActiveAudio();
    audioTimeline.setEvents(state.hitsoundEvents, state.audioOffsetMs);
    if (musicPreservesPitch() && state.audioAvailable && (!Number.isFinite(audio.duration) || state.currentTime < audio.duration * 1000 - 1)) {
      // Native time stretching changes tempo without shifting music pitch.
      // Effects use the same media position rather than an independent song.
      connectMediaMusicSource();
      audio.preservesPitch = true;
      syncMusicPlaybackSettings();
      audio.currentTime = state.currentTime / 1000;
      audioTimeline.stop();
      const generation = playbackStartGeneration;
      state.hasAudio = true;
      // Keep rendering tied to the stationary media clock during async startup.
      mediaMusicSession = { musicGeneration, generation, waiting: true,
        holdGraphTime: audioContext.currentTime, holdMinimum: state.currentTime };
      audio.play().then(() => {
        if (musicGeneration !== musicStartGeneration) return;
        if (state.paused || generation !== playbackStartGeneration) { audio.pause(); return; }
        resumeMediaMusic();
      })
        .catch(() => { if (musicGeneration === musicStartGeneration && generation === playbackStartGeneration && !state.paused) { pausePlayback(); showToast("Браузер не дозволив аудіо — таймлайн продовжить роботу"); } });
      canvas.dataset.audioTransport = "pitch-preserving-media";
    } else {
      audio.preservesPitch = false;
      const buffer=musicPreservesPitch()?null:songBuffer;
      state.hasAudio=Boolean(buffer && state.currentTime<buffer.duration*1000);
      audioTimeline.start({ buffer, output: musicBus, offsetMs: state.currentTime, rate: playbackRate() });
      canvas.dataset.audioTransport = buffer ? "shared-webaudio" : "silent-webaudio";
    }
    canvas.dataset.musicContextStart = audioTimeline.contextAnchor.toFixed(6);
    canvas.dataset.musicMapStartMs = audioTimeline.mapAnchor.toFixed(3);
    canvas.dataset.musicRate = String(audioTimeline.rate);
  }

  function resetSoundScheduling() {
    stopActiveAudio();
    if (!audioTimeline?.running) return;
    audioTimeline.setEvents(state.hitsoundEvents, state.audioOffsetMs);
    audioTimeline.pump();
  }

  function beginMapHitsoundLoad(context) {
    const chartId = String(state.chart?.metadata?.beatmapId || "");
    const urls = state.chart?.samples || {};
    if (!chartId || !Object.keys(urls).length) {
      canvas.dataset.mapHitsounds = "none";
      return Promise.resolve(null);
    }
    if (mapHitsoundId !== chartId) {
      mapHitsounds = null;
      mapHitsoundPromise = null;
      mapHitsoundId = chartId;
    }
    if (mapHitsounds) return Promise.resolve(mapHitsounds);
    if (mapHitsoundPromise) return mapHitsoundPromise;

    canvas.dataset.mapHitsounds = "loading";
    const decodedByUrl = new Map();
    const decodeUrl = (url) => {
      if (!decodedByUrl.has(url)) {
        decodedByUrl.set(url, viewerFetch(url, { cache: "force-cache" })
          .then((response) => {
            if (!response.ok) throw new Error(`Map hitsound HTTP ${response.status}`);
            return response.arrayBuffer();
          })
          .then((payload) => context.decodeAudioData(payload.slice(0)))
          .catch(() => null));
      }
      return decodedByUrl.get(url);
    };
    mapHitsoundPromise = Promise.all(Object.entries(urls).map(async ([key, url]) => [
      String(key).toLowerCase(),
      await decodeUrl(url),
    ])).then((entries) => {
      if (String(state.chart?.metadata?.beatmapId || "") !== chartId) return null;
      mapHitsounds = Object.fromEntries(entries.filter(([, buffer]) => buffer));
      canvas.dataset.mapHitsounds = "ready";
      canvas.dataset.mapHitsoundCount = String(Object.keys(mapHitsounds).length);
      return mapHitsounds;
    }).catch(() => {
      mapHitsoundPromise = null;
      canvas.dataset.mapHitsounds = "fallback";
      return null;
    });
    return mapHitsoundPromise;
  }

  function ensureAudioContext() {
    if (disposed) return null;
    if (!window.AudioContext && !window.webkitAudioContext) return null;
    if (!audioContext) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      audioContext = new AudioContextClass({ latencyHint: "interactive" });
      hitsoundBus = audioContext.createGain();
      hitsoundBus.connect(audioContext.destination);
      musicBus = audioContext.createGain();
      musicBus.connect(audioContext.destination);
      if (window.VipAudioTimeline?.AudioTimeline) {
        audioTimeline = new window.VipAudioTimeline.AudioTimeline(audioContext, {
          onEvent: (event, when, drift) => {
            if (disposed || state.paused) return;
            scheduledHitsoundCount += 1;
            canvas.dataset.scheduledHitsounds = String(scheduledHitsoundCount);
            canvas.dataset.lastHitsoundDriftMs = drift.toFixed(3);
            playHitsound(event, when);
          },
          onLate: () => { lateDroppedHitsounds += 1; canvas.dataset.lateDroppedHitsounds = String(lateDroppedHitsounds); },
          onTick: time => {
            if (state.paused || disposed) return;
            if (time >= state.duration) {
              state.currentTime = state.duration;
              pausePlayback();
              if (state.replay && !videoExport.open) showReplayResult();
              return;
            }
            updateSliderLoops(displayedMapTime(time, false));
          },
          onEnded: () => {
            if (disposed || state.paused) return;
            state.currentTime = state.duration;
            pausePlayback();
            if (state.replay && !videoExport.open) showReplayResult();
          },
        });
      }
      syncAudioGains();
    }
    if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
    beginSkinHitsoundLoad(audioContext);
    if (!state.disableHitsounds) beginMapHitsoundLoad(audioContext);
    return audioContext;
  }

  function playDecodedSample(context, buffer, volume, when = context.currentTime) {
    if (!buffer || !hitsoundBus) return false;
    const source = context.createBufferSource();
    const sampleGain = context.createGain();
    source.buffer = buffer;
    sampleGain.gain.value = clamp(volume, 0, 1);
    source.connect(sampleGain).connect(hitsoundBus);
    trackAudioSource(source, sampleGain);
    if (state.chart?.general?.samplesMatchPlaybackRate) source.playbackRate.value = playbackRate();
    source.start(Math.max(context.currentTime, when));
    return true;
  }

  function playSkinSample(context, key, volume, when) {
    const modeKey = Number(state.chart?.mode ?? state.chart?.general?.mode) === 1 && /^(normal|soft|drum)-hit/.test(key) ? "taiko-" + key : key;
    const selected = skinHitsounds?.[modeKey] ? modeKey : key;
    if (!playDecodedSample(context, skinHitsounds?.[selected], volume, when)) return false;
    canvas.dataset.lastHitsoundSource = "skin";
    canvas.dataset.lastHitsoundKey = selected;
    return true;
  }

  function playMapSample(context, key, volume, when) {
    const normalized = String(key || "").trim().replaceAll("\\", "/").toLowerCase();
    const basename = normalized.split("/").pop() || normalized;
    const stem = basename.replace(/\.(?:wav|ogg|mp3)$/i, "");
    const buffer = mapHitsounds?.[normalized] || mapHitsounds?.[basename] || mapHitsounds?.[stem];
    if (!playDecodedSample(context, buffer, volume, when)) return false;
    canvas.dataset.lastMapHitsound = stem;
    canvas.dataset.lastHitsoundSource = "map";
    canvas.dataset.lastHitsoundKey = stem;
    canvas.dataset.lastHitsoundVolume = Number(volume).toFixed(3);
    return true;
  }

  function indexedSampleKey(sampleSet, sound, sampleIndex) {
    const suffix = Number(sampleIndex) > 1 ? String(Math.trunc(Number(sampleIndex))) : "";
    return `${sampleSet}-${sound}${suffix}`;
  }

  function playHitsound(event, when = audioContext?.currentTime || 0) {
    const context = ensureAudioContext();
    if (!context || !hitsoundBus) return;
    if (event.kind === "storyboardSample") {
      if (!state.storyboard || state.disableHitsounds) return;
      const passing = storyboardPassingAt(event.time);
      if ((event.layer === "Pass" && !passing) || (event.layer === "Fail" && passing)) return;
      playDecodedSample(context, mapHitsounds?.[event.key], event.volume, when);
      return;
    }
    if (event.kind === "comboBreak") {
      if (playSkinSample(context, "combobreak", 1, when)) {
        canvas.dataset.lastComboBreakTime = String(event.time);
        canvas.dataset.comboBreakScheduled = String(Number(canvas.dataset.comboBreakScheduled || 0) + 1);
      }
      return;
    }
    const sample = resolvedHitsound(event);
    if (sample.volume <= 0) return;
    canvas.dataset.lastHitsoundEventMs = Number(event.time).toFixed(3);
    canvas.dataset.lastHitsoundScheduledContext = Number(when).toFixed(6);
    canvas.dataset.lastHitsoundVolume = Number(sample.volume).toFixed(3);
    canvas.dataset.lastHitsoundSampleIndex = String(sample.sampleIndex || 0);
    const playComponent = (bank, sound) => {
      // Legacy index 0 means skin. Index >1 never falls back to a map's
      // unnumbered sample; it falls back to the user's corresponding skin.
      const key = indexedSampleKey(bank, sound, sample.sampleIndex);
      if (!state.disableHitsounds && sample.sampleIndex > 0) {
        if (Number(state.chart?.mode) === 1 && playMapSample(context, "taiko-" + key, sample.volume, when)) return true;
        if (playMapSample(context, key, sample.volume, when)) return true;
      }
      return playSkinSample(context, `${bank}-${sound}`, sample.volume, when)
        || (bank !== "normal" && playSkinSample(context, `normal-${sound}`, sample.volume, when));
    };
    if (event.kind === "sliderTick") { playComponent(sample.normalSet, "slidertick"); return; }
    const bits = Number(event.hitSound) || 0;
    const layered = Number(state.chart?.mode) === 3 || currentSkinRuntime()?.config?.layeredHitSounds !== false;
    // A custom file replaces only the normal layer, not clap/whistle/finish.
    let normalPlayed = false;
    if (!state.disableHitsounds && sample.customFilename) normalPlayed = playMapSample(context, sample.customFilename, sample.volume, when);
    if (!normalPlayed && (layered || bits === 0 || Boolean(bits & 1))) playComponent(sample.normalSet, "hitnormal");
    if (bits & 2) playComponent(sample.additionSet, "hitwhistle");
    if (bits & 4) playComponent(sample.additionSet, "hitfinish");
    if (bits & 8) playComponent(sample.additionSet, "hitclap");
  }

  function trackAudioSource(source, gain) {
    activeAudioSources.add(source);
    source.onended = () => {
      activeAudioSources.delete(source);
      try { source.disconnect(); gain?.disconnect(); } catch { /* already released */ }
    };
  }

  function stopActiveAudio() {
    for (const source of activeAudioSources) { try { source.stop(); } catch { /* already ended */ } }
    activeAudioSources.clear();
    sliderLoops.clear();
  }

  function updateSliderLoops(time) {
    if (!audioContext || !hitsoundBus || state.paused || !state.chart || Number(state.chart.mode) !== 0) return;
    const wanted = new Set();
    const shared = Boolean(audioTimeline?.running);
    const horizon = time + (shared ? audioTimeline.lookahead * 1000 * audioTimeline.rate : 0);
    const first = rules.visibleObjectStartIndex(state.chart, time);
    for (let index = first; index < state.chart.hitObjects.length; index += 1) {
      const object = state.chart.hitObjects[index];
      if (object.time > horizon) break;
      if (object.kind !== "slider" || object.endTime <= time) continue;
      if (state.replayRuntime && !state.replayRuntime.held(object, time)) continue;
      // Slider body loops keep the start control point for their whole life;
      // dense volume/bank markers must not restart them on every visual frame.
      const sample = resolvedHitsound({ object, timingSample: timingSampleAt(state.sampleTimeline, object.time + 6) });
      if (sample.volume <= 0) continue;
      for (const sound of (object.hitSound & 2) ? ["sliderslide", "sliderwhistle"] : ["sliderslide"]) {
        const bank = sound === "sliderwhistle" ? sample.additionSet : sample.normalSet;
        const indexed = indexedSampleKey(bank, sound, sample.sampleIndex);
        const buffer = (!state.disableHitsounds && sample.sampleIndex > 0 && mapHitsounds?.[indexed])
          || skinHitsounds?.[`${bank}-${sound}`] || skinHitsounds?.[`normal-${sound}`];
        if (!buffer) continue;
        const key = `${index}:${sound}:${bank}:${sample.sampleIndex}:${state.skin}:${state.disableHitsounds}`;
        wanted.add(key);
        let loop = sliderLoops.get(key);
        if (!loop) {
          const source = audioContext.createBufferSource();
          const gain = audioContext.createGain();
          source.buffer = buffer;
          source.loop = true;
          const matchRate = Boolean(state.chart.general?.samplesMatchPlaybackRate);
          source.playbackRate.value = matchRate ? playbackRate() : 1;
          gain.gain.value = clamp(sample.volume, 0, 1);
          source.connect(gain).connect(hitsoundBus);
          trackAudioSource(source, gain);
          const release = source.onended;
          source.onended = () => { release(); if (sliderLoops.get(key)?.source === source) sliderLoops.delete(key); };
          const start = shared ? Math.max(audioContext.currentTime, audioTimeline.contextTimeAt(object.time)) : audioContext.currentTime;
          const elapsed = Math.max(0, time - object.time) / 1000 / (matchRate ? 1 : playbackRate());
          source.start(start, elapsed % Math.max(0.001, buffer.duration));
          if (shared) source.stop(Math.max(start, audioTimeline.contextTimeAt(object.endTime)));
          loop = { source, gain };
          sliderLoops.set(key, loop);
        }
      }
    }
    for (const [key, loop] of sliderLoops) if (!wanted.has(key)) {
      try { loop.source.stop(); } catch { /* already ended */ }
      sliderLoops.delete(key);
    }
    canvas.dataset.sliderAudioLoops = String(sliderLoops.size);
  }

  function dispose() {
    resetLiveReplayPp();
    clearTimeout(mapPreviewPpTimer);
    mapPreviewPpTimer = 0;
    clearTimeout(mapPreviewPpTimeout);
    mapPreviewPpTimeout = 0;
    mapPreviewPpGeneration += 1;
    mapPreviewPpWorker?.terminate();
    mapPreviewPpWorker = null;
    for(const id of [...importedSkinRuntimes.keys()])releaseSkinResources(id);
    replayPpCancel?.();
    if (disposed) return;
    videoExport.dispose();
    pausePlayback();
    disposed = true;
    cancelAnimationFrame(storyboardRefreshFrame);
    storyboardRenderer?.set([]);
    storyboardRenderer = null;
    storyboardChart = null;
    storyboardLife = [];
    loadGeneration += 1;
    playbackStartGeneration += 1;
    rendererGeneration += 1;
    clearTimeout(gpuRecoveryTimer); gpuRecoveryTimer = 0;
    activeLoadController?.abort();
    activeLoadController = null;
    clearTimeout(loadingTimer);
    clearTimeout(toastTimer);
    resizeObserver.disconnect();
    beatmapWorker?.terminate();
    beatmapWorker = null;
    for (const pending of beatmapWorkerPending.values()) {
      pending.cleanup();
      pending.reject(new DOMException("Viewer closed", "AbortError"));
    }
    beatmapWorkerPending.clear();
    stopActiveAudio();
    viewerDifficultyWorker?.terminate(); viewerDifficultyWorker = null;
    for (const pending of viewerDifficultyRequests.values()) { clearTimeout(pending.timer); pending.reject(new DOMException("Viewer closed", "AbortError")); }
    viewerDifficultyRequests.clear();
    gpuRenderer?.destroy();
    gpuRenderer = null;
    audio.removeAttribute("src"); audio.load();
    video.removeAttribute("src"); video.load();
    audioTimeline?.stop();
    audioTimeline = null;
    songBuffer = null;
    songBufferPromise = null;
    songAudioUrl = null;
    musicBus = null;
    mediaMusicSource = null;
    try { audioContext?.close().catch(() => {}); } catch { /* closed context */ }
    audioContext = null;
    hitsoundBus = null;
    window.VipReplay?.dispose();
    state.replay = state.pendingReplay = state.replayRuntime = null;
    window.VipViewerData?.dispose?.();
    canvas.dataset.disposed = "true";
  }

  window.VipBeatmapViewer = Object.freeze({
    dispose,
    getState: () => ({ disposed, paused: state.paused, time: state.currentTime, duration: state.duration,
      replay: state.replay ? {player:state.replay.playerName, frames:state.replay.frames.length, hash:state.replay.beatmapHash, mode:state.replay.mode, mods:state.replay.mods, score:state.replay.totalScore, accuracy:window.VipReplay.accuracy(state.replay), speed:state.replaySpeed, grade:window.VipReplay.grade(state.replay), pp:state.replayPp, fcPp:state.replayFcPp, mapMaxCombo:state.replayMapMaxCombo, fullCombo:replayHasFullCombo(state.replay), timing:state.replayRuntime.timing(state.currentTime), breakEvents:state.replayRuntime.breakEvents.map(event=>event.time), hitsounds:state.hitsoundEvents.length, client:state.replayRuntime.client, classic:state.replayRuntime.classic, sliderAccuracy:state.replayRuntime.sliderAccuracy, noteLock:state.replayRuntime.noteLock, blockedPresses:state.replayRuntime.blockedPresses, reconstructedProgress:state.replayRuntime.progress(state.currentTime), progress:state.replayRuntime.progress(state.currentTime,state.currentTime>=state.duration), resultVisible:!$("#replayResult").hidden, sample:state.replayRuntime.sample(state.currentTime)} : null,
      pendingReplay: Boolean(state.pendingReplay),
      noteLock: state.noteLock,
      mode: Number(state.chart?.mode) || 0, renderer: state.rendererBackend,
      followPoints: state.followPoints, preservePitch: state.preservePitch,
      livePp: canvas.dataset.replayLivePp ? Number(canvas.dataset.replayLivePp) : null,
      mapPreviewPp: canvas.dataset.mapPreviewPp ? Number(canvas.dataset.mapPreviewPp) : null,
      mapPreviewPpWorkerActive: Boolean(mapPreviewPpWorker),
      framePerformance: { fps: state.measuredFps, intervalMs: state.measuredFps ? 1000 / state.measuredFps : 0, p95Ms: frameP95Ms, cpuMs: state.renderTimeMs, longFrames: longFrameCount },
      livePpWorkerActive: Boolean(livePpWorker), loadedSkinCount: importedSkinRuntimes.size, pendingSkinCount: pendingSkinRuntimes.size,
      audioClock: mediaClockIsRunning(), audioSources: activeAudioSources.size, sliderLoops: sliderLoops.size,
      audioTransport: { kind: canvas.dataset.audioTransport || "stopped", preservesPitch: musicPreservesPitch(), graphTime: audioContext?.currentTime || 0,
        buffering: Boolean(mediaMusicSession?.waiting),
        running: Boolean(audioTimeline?.running), position: currentPlaybackTime(),
        audiblePosition: currentPlaybackTime(true), rate: audioTimeline?.rate || playbackRate(),
        scheduled: scheduledHitsoundCount, dropped: lateDroppedHitsounds, nextEvent: audioTimeline?.nextEvent ?? state.nextHitIndex } }),
  });
  window.addEventListener("pagehide", dispose);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      videoExport.cancel(undefined, false);
      if (!state.paused) pausePlayback();
    }
  });
  window.addEventListener("message", event => {
    if (event.source !== window.parent || window.parent === window || !["vip-viewer:close","vip-viewer:context","vip-viewer:fonts","vip-viewer:replay","vip-viewer:replay-status"].includes(event.data?.type)) return;
    let parentOrigin = "";
    try { const referrer = new URL(document.referrer); parentOrigin = `${referrer.protocol}//${referrer.host}`; } catch { /* Extension embeds can omit the referrer. */ }
    if (!parentOrigin && ["chrome-extension:", "moz-extension:"].includes(location.protocol)) parentOrigin = "https://osu.ppy.sh";
    if (!parentOrigin || event.origin !== parentOrigin) return;
    if (event.data.type === "vip-viewer:replay-status") {
      if (event.origin !== "https://osu.ppy.sh" || typeof event.data.message !== "string") return;
      showToast(event.data.message.slice(0,250));
      return;
    }
    if (event.data.type === "vip-viewer:replay") {
      if (event.origin !== "https://osu.ppy.sh" || !(event.data.bytes instanceof ArrayBuffer) || !event.data.bytes.byteLength || event.data.bytes.byteLength > window.VipReplay.limits.file || disposed) return;
      importReplayFile(new File([event.data.bytes], "score-replay.osr", {type:"application/octet-stream"}), event.data.mapHint);
      return;
    }
    if (event.data.type === "vip-viewer:fonts") {
      if (event.origin !== "https://osu.ppy.sh" || !Array.isArray(event.data.faces) || event.data.faces.length>4 || disposed) return;
      replayResultFontsTask=Promise.all(event.data.faces.map(async face=>{
        if (![300,400,600,700].includes(face?.weight) || !(face.bytes instanceof ArrayBuffer) || !face.bytes.byteLength || face.bytes.byteLength>262144 || replayResultFontWeights.has(face.weight)) return;
        replayResultFontWeights.add(face.weight);
        try {const font=await new FontFace("Score Torus",face.bytes,{weight:String(face.weight),display:"swap"}).load();if(!disposed)document.fonts.add(font);}
        catch {replayResultFontWeights.delete(face.weight);}
      }));
      return;
    }
    if (event.data.type === "vip-viewer:context") {
      if (event.origin !== "https://osu.ppy.sh") return;
      viewerPageContext = {users:Array.isArray(event.data.users)?event.data.users.filter(user=>typeof user?.username==="string").slice(0,8):[],score:event.data.score,map:event.data.map,background:event.data.background,presentation:{}};
      const presentation=event.data.presentation,panel=$("#replayResult");
      for(const key of ["coverOverlay","profileOverlay"]) if(typeof presentation?.[key]==="string" && presentation[key].length<100 && CSS.supports("color",presentation[key]))viewerPageContext.presentation[key]=presentation[key];
      if (typeof presentation?.background==="string" && presentation.background.length<100 && CSS.supports("color",presentation.background) && presentation.background!=="rgba(0, 0, 0, 0)") panel.style.setProperty("--result-panel-background",presentation.background);
      if (typeof presentation?.blur==="string" && /^(?:none|blur\((?:\d{1,2}|100)(?:\.\d+)?px\))$/.test(presentation.blur)) panel.style.setProperty("--result-panel-blur",presentation.blur);
      if (state.replay && !panel.hidden) renderReplayResult();
      return;
    }
    dispose();
    window.parent.postMessage({ type: "vip-viewer:closed" }, parentOrigin);
  });
  if (window.parent !== window && ["chrome-extension:","moz-extension:"].includes(location.protocol)) {
    window.parent.postMessage({type:"vip-viewer:request-context"},"https://osu.ppy.sh");
  }

  function timingStateAt(time) {
    const resolved = rules.timingStateAt(state.chart?.timingPoints, time);
    return {
      ...resolved,
      timingOffset: Number(resolved.anchorTime) || 0,
    };
  }

  function buildTimingHud(chart) {
    const hud = $("#timingHud");
    if (!hud) return;
    state.timingZoom = 1;
    state.timingViewStartMs = 0;
    renderTimingStaticLayers(chart);
    hud.hidden = false;
    updateTimingHud(state.currentTime);
  }

  function timingVisibleDuration() {
    return Math.max(1, state.duration / Math.max(1, state.timingZoom));
  }

  function timingWindow() {
    const duration = timingVisibleDuration();
    const start = clamp(state.timingViewStartMs, 0, Math.max(0, state.duration - duration));
    return { start, end: Math.min(state.duration, start + duration), duration };
  }

  function timingTimeFromRatio(ratio) {
    const view = timingWindow();
    return clamp(view.start + clamp(ratio, 0, 1) * view.duration, 0, state.duration);
  }

  function setTimingViewStart(value, redraw = false) {
    const maximum = Math.max(0, state.duration - timingVisibleDuration());
    const next = clamp(Number(value) || 0, 0, maximum);
    if (Math.abs(next - state.timingViewStartMs) < 0.5) return;
    state.timingViewStartMs = next;
    state.timingFollowPlayhead = false;
    if (redraw) renderTimingStaticLayers();
    updateTimingHud(state.currentTime);
  }

  function setTimingZoom(value, anchorTime = state.currentTime, anchorRatio = 0.5) {
    if (!state.chart) return;
    const maximumZoom = Math.min(128, Math.max(1, state.duration / 2000));
    const next = clamp(Number(value) || 1, 1, maximumZoom);
    const oldView = timingWindow();
    const ratio = clamp(Number(anchorRatio), 0, 1);
    const anchor = Number.isFinite(Number(anchorTime))
      ? clamp(Number(anchorTime), 0, state.duration)
      : oldView.start + oldView.duration * ratio;
    state.timingZoom = next;
    state.timingFollowPlayhead = false;
    state.timingViewStartMs = clamp(
      anchor - timingVisibleDuration() * ratio,
      0,
      Math.max(0, state.duration - timingVisibleDuration()),
    );
    renderTimingStaticLayers();
    updateTimingHud(state.currentTime);
  }

  function panTimingView(wheelDelta) {
    const amount = clamp(Number(wheelDelta) || 0, -500, 500) / 500 * timingVisibleDuration() * 0.65;
    setTimingViewStart(state.timingViewStartMs + amount, true);
  }

  function seekFromTimingPointer(clientX, scrubbing) {
    const track = $("#timingRailTrack");
    const rect = track.getBoundingClientRect();
    const ratio = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    state.timingFollowPlayhead = true;
    seekTo(timingTimeFromRatio(ratio), scrubbing);
  }

  function ensureTimingTimeVisible(time) {
    if (state.timingZoom <= 1 || !state.timingFollowPlayhead) return;
    const view = timingWindow();
    const margin = view.duration * 0.06;
    if (time >= view.start + margin && time <= view.end - margin) return;
    const nextStart = clamp(
      time - view.duration * 0.18,
      0,
      Math.max(0, state.duration - view.duration),
    );
    if (Math.abs(nextStart - state.timingViewStartMs) < 0.5) return;
    state.timingViewStartMs = nextStart;
    renderTimingStaticLayers();
  }

  function renderTimingStaticLayers(chart = state.chart) {
    const bpmLayer = $("#timingBpmMarkers");
    const svLayer = $("#timingSvMarkers");
    const bookmarkLayer = $("#timingBookmarkMarkers");
    const breakLayer = $("#timingBreakMarkers");
    const labels = $("#timingSubdivisionLabels");
    if (!bpmLayer || !svLayer || !bookmarkLayer || !breakLayer || !labels) return;
    for (const layer of [bpmLayer, svLayer, bookmarkLayer, breakLayer]) layer.textContent = "";
    if (!chart) return;

    const view = timingWindow();
    const markerPosition = (time) => `${clamp((Number(time) - view.start) / view.duration * 100, 0, 100).toFixed(4)}%`;
    const maximumMarkers = 1800;
    const visiblePoints = (chart.timingPoints || []).filter((point) => {
      const time = Number(point.time);
      return Number.isFinite(time) && time >= view.start && time <= view.end;
    });
    const pointStride = Math.max(1, Math.ceil(visiblePoints.length / maximumMarkers));
    for (let index = 0; index < visiblePoints.length; index += pointStride) {
      const point = visiblePoints[index];
      const pointTime = Number(point.time);
      const length = Number(point.beatLength);
      const marker = document.createElement("i");
      marker.style.setProperty("--marker-position", markerPosition(pointTime));
      if (point.uninherited && length > 0) {
        marker.title = `${formatBpm(Number(point.bpm) || 60000 / length)} BPM · ${formatTime(pointTime)}`;
        bpmLayer.append(marker);
      } else if (!point.uninherited) {
        const velocity = length < 0
          ? clamp(Number(point.sliderVelocity) || -100 / length, 0.1, 10)
          : 1;
        marker.title = `${velocity.toFixed(2)}x SV · ${formatTime(pointTime)}`;
        svLayer.append(marker);
      }
    }

    const bookmarks = chart?.editor?.bookmarks || chart?.bookmarks || [];
    for (const time of bookmarks) {
      if (!Number.isFinite(Number(time)) || Number(time) < view.start || Number(time) > view.end) continue;
      const marker = document.createElement("i");
      marker.style.setProperty("--marker-position", markerPosition(time));
      marker.title = `Mapper bookmark · ${formatTime(time)}`;
      bookmarkLayer.append(marker);
    }

    for (const item of chart?.breaks || []) {
      const start = Number(item.startTime ?? item.start ?? 0);
      const end = Number(item.endTime ?? item.end ?? start);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || start > view.end || end < view.start) continue;
      const marker = document.createElement("i");
      const visibleStart = clamp(start, view.start, view.end);
      const visibleEnd = clamp(end, view.start, view.end);
      marker.style.setProperty("--marker-position", markerPosition(visibleStart));
      marker.style.setProperty("--break-width", `${clamp((visibleEnd - visibleStart) / view.duration * 100, 0.05, 100).toFixed(4)}%`);
      marker.title = `Break · ${formatTime(start)}–${formatTime(end)}`;
      breakLayer.append(marker);
    }

    renderTimingSubdivisionGrid(chart);
    $("#timingZoomValue").textContent = state.timingZoom <= 1.005 ? "Fit" : `${state.timingZoom.toFixed(state.timingZoom < 10 ? 1 : 0)}x`;
  }

  function renderTimingSubdivisionGrid(chart = state.chart) {
    const layer = $("#timingBeatMarkers");
    const labels = $("#timingSubdivisionLabels");
    if (!layer || !labels) return;
    layer.textContent = "";
    labels.textContent = "";
    if (!chart) return;

    const divisor = state.timingSubdivision;
    const view = timingWindow();
    const times = rules.beatSubdivisionTimes(chart.timingPoints, view.start, view.end, divisor);
    const trackWidth = Math.max(320, Math.round($("#timingRailTrack").clientWidth || 1600));
    const buckets = new Map();
    const strengthRank = { subdivision: 1, beat: 2, measure: 3 };
    for (let index = 0; index < times.length; index += 1) {
      const time = times[index];
      const timing = rules.timingStateAt(chart.timingPoints, time);
      const step = timing.beatLength / divisor;
      const subdivisionIndex = Math.round((time - timing.anchorTime) / step);
      const beatIndex = positiveModulo(subdivisionIndex, divisor);
      const measureIndex = positiveModulo(subdivisionIndex, divisor * Math.max(1, timing.meter || 4));
      const strength = measureIndex === 0 ? "measure" : beatIndex === 0 ? "beat" : "subdivision";
      const ratio = clamp((time - view.start) / view.duration, 0, 1);
      const bucket = Math.round(ratio * trackWidth);
      if (!buckets.has(bucket) || strengthRank[strength] > strengthRank[buckets.get(bucket)]) {
        buckets.set(bucket, strength);
      }
    }
    const commands = { subdivision: [], beat: [], measure: [] };
    for (const [bucket, strength] of buckets) {
      const x = bucket / trackWidth * 1000;
      const height = strength === "measure" ? 18 : strength === "beat" ? 9 : 5;
      commands[strength].push(`M${x.toFixed(2)} ${18 - height}V18`);
    }
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 1000 18");
    svg.setAttribute("preserveAspectRatio", "none");
    for (const strength of ["subdivision", "beat", "measure"]) {
      if (!commands[strength].length) continue;
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("class", `timing-grid-${strength}`);
      path.setAttribute("d", commands[strength].join(""));
      path.setAttribute("fill", "none");
      layer.append(svg);
      svg.append(path);
    }

    const summary = document.createElement("span");
    summary.textContent = `1/${divisor} grid · anchored to BPM timing points`;
    const count = document.createElement("span");
    count.textContent = `${buckets.size} visible · ${formatTime(view.start)}–${formatTime(view.end)}`;
    labels.append(summary, count);
    $("#currentSnapValue").textContent = `1/${divisor}`;
    canvas.dataset.timingSubdivision = String(divisor);
  }

  function currentSnapAt(time, timing) {
    return `1/${state.timingSubdivision}`;
  }

  function updateTimingHud(time) {
    if (!state.chart) return;
    ensureTimingTimeVisible(time);
    const timing = timingStateAt(time);
    const rate = playbackRate();
    const bpm = formatBpm(timing.bpm * rate);
    setTimingText("#currentBpmValue", bpm);
    setTimingText("#currentSvValue", timing.sliderVelocity.toFixed(2));
    setTimingText("#currentSnapValue", currentSnapAt(time, timing));
    const firstRed = (state.chart.timingPoints || []).find((point) => point.uninherited && Number(point.beatLength) > 0);
    const offset = Math.round(Number(firstRed?.time) || 0);
    setTimingText("#mapTimingOffsetValue", offset > 0 ? `+${offset}` : String(offset));
    setTimingText("#bpmValue", bpm);
    const view = timingWindow();
    const progressRatio = clamp((Number(time) - view.start) / view.duration, 0, 1);
    const track = $("#timingRailTrack");
    track.style.setProperty("--timing-progress", `${(progressRatio * 100).toFixed(4)}%`);
    track.style.setProperty("--timing-progress-ratio", progressRatio.toFixed(6));
    track.setAttribute("aria-valuemax", String(Math.round(state.duration)));
    track.setAttribute("aria-valuenow", String(Math.round(clamp(time, 0, state.duration))));
    $("#timingRail").setAttribute(
      "aria-label",
      `${formatBpm(timing.bpm * rate)} BPM, ${timing.sliderVelocity.toFixed(2)}x slider velocity, ${currentSnapAt(time, timing)} snap`,
    );
  }

  function setTimingText(selector, value) {
    const element = $(selector);
    if (element.textContent !== value) element.textContent = value;
  }

  function updateTimelineBounds() {
    timeline.max = String(Math.max(1, Math.round(state.duration)));
    $("#durationTime").textContent = formatTime(state.duration);
    updateTimeline(state.currentTime);
  }

  function updateTimeline(time, force = true, now = performance.now()) {
    if (!force && now - lastTransportUiUpdate < 33) return;
    lastTransportUiUpdate = now;
    timeline.value = String(Math.round(clamp(time, 0, state.duration)));
    updateRangeVisual(timeline);
    updateTimeLabels(time);
  }

  function updateTimeLabels(time) {
    $("#currentTime").textContent = formatTime(time);
    updateTimingHud(time);
  }

  function updateRangeVisual(input) {
    const min = Number(input.min || 0);
    const max = Number(input.max || 1);
    const value = Number(input.value || 0);
    const percentage = max > min ? clamp((value - min) / (max - min) * 100, 0, 100) : 0;
    input.style.setProperty("--range-progress", `${percentage}%`);
  }

  function updateVolumeLabels() {
    $("#masterVolumeValue").textContent = `${Math.round(state.masterVolume * 100)}%`;
    $("#playerMasterVolume").value = String(state.masterVolume);
    $("#playerMasterVolumeValue").textContent = `${Math.round(state.masterVolume * 100)}%`;
    $("#musicVolumeValue").textContent = `${Math.round(state.musicVolume * 100)}%`;
    $("#hitsoundVolumeValue").textContent = `${Math.round(state.hitsoundVolume * 100)}%`;
    $("#playerMusicVolume").value = String(state.musicVolume);
    $("#playerEffectVolume").value = String(state.hitsoundVolume);
    $("#playerMusicVolumeValue").textContent = `${Math.round(state.musicVolume * 100)}%`;
    $("#playerEffectVolumeValue").textContent = `${Math.round(state.hitsoundVolume * 100)}%`;
    for (const input of [$("#masterVolume"), $("#playerMasterVolume"), $("#musicVolume"), $("#hitsoundVolume"), $("#playerMusicVolume"), $("#playerEffectVolume")]) {
      updateRangeVisual(input);
    }
    $("#cursorSizeValue").textContent = `${state.cursorSize.toFixed(2)}x`;
    $("#backgroundDimValue").textContent = `${Math.round(state.backgroundDim)}%`;
    $("#backgroundBlurValue").textContent = `${Math.round(state.backgroundBlur)}%`;
    if ($("#maniaScrollSpeedValue")) $("#maniaScrollSpeedValue").textContent = String(Math.round(state.maniaScrollSpeed));
    const offsetLabel = state.audioOffsetMs > 0 ? `+${state.audioOffsetMs} ms` : `${state.audioOffsetMs} ms`;
    $("#audioOffsetValue").textContent = offsetLabel;
    $("#transportOffsetValue").textContent = offsetLabel;
    canvas.dataset.audioOffsetMs = String(state.audioOffsetMs);
  }

  function showLoading(visible, text = t("Підготовка…")) {
    $("#loading").hidden = !visible;
    if (visible) $("#loadingText").textContent = i18n.message(text);
  }

  function showToast(message) {
    const toast = $("#toast");
    toast.textContent = i18n.message(message);
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("show"), 4200);
  }

  function persistPreferences() {
    const payload = {
      maniaScrollSpeed: state.maniaScrollSpeed,
      noteLock: state.noteLock,
      skin: state.skin,
      skinBundleVersion: 1,
      mods: ["HD", "HR", "DT", "EZ"].filter((mod) => (state.replayPreviousMods || state.mods).has(mod)),
      masterVolume: state.masterVolume,
      musicVolume: state.musicVolume,
      hitsoundVolume: state.hitsoundVolume,
      audioOffsetMs: state.audioOffsetMs,
      disableHitsounds: state.disableHitsounds,
      cursorSize: state.cursorSize,
      backgroundDim: state.backgroundDim,
      backgroundBlur: state.backgroundBlur,
      disableBeatmapSkin: state.disableBeatmapSkin,
      grid: state.grid,
      followPoints: state.followPoints,
      storyboard: state.storyboard,
      preservePitch: state.preservePitch,
      snakeIn: state.snakeIn,
      snakeOut: state.snakeOut,
      tintSliderBall: state.tintSliderBall,
      hitAnim: state.hitAnim,
      autoCursor: state.autoCursor,
      showVideo: state.showVideo,
      asyncLoading: state.asyncLoading,
      antialiasing: state.antialiasing,
      mirror: state.mirror,
      rendererPreference: state.rendererPreference,
      frameLimit: state.frameLimit,
      timingSubdivision: state.timingSubdivision,
    };
    try {
      localStorage.setItem(preferenceKey, JSON.stringify(payload));
    } catch {
      // Private browsing/storage denial should not affect playback.
    }
  }

  function normalizePreferences(value) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const allowedMods = new Set(["HD", "HR", "DT", "EZ"]);
    const mods = Array.isArray(source.mods)
      ? source.mods.filter((mod) => allowedMods.has(mod))
      : [];
    const finiteVolume = (candidate, fallback) => {
      const numeric = Number(candidate);
      return Number.isFinite(numeric) ? clamp(numeric, 0, 1) : fallback;
    };
    const finiteRange = (candidate, fallback, minimum, maximum) => {
      const numeric = Number(candidate);
      return Number.isFinite(numeric) ? clamp(numeric, minimum, maximum) : fallback;
    };
    const boolean = (key, fallback) => typeof source[key] === "boolean" ? source[key] : fallback;
    const allowedMirrors = new Set(["auto", "nerinyan", "mino", "nekoha", "sayobot"]);
    const allowedFrameLimits = new Set(["30", "60", "120", "144", "240", "unlimited"]);
    const allowedSubdivisions = new Set([1, 2, 3, 4, 6, 8, 12, 16]);
    return {
      maniaScrollSpeed: clamp(Number(source.maniaScrollSpeed) || 24, 1, 40),
      noteLock: source.noteLock === "lazer" ? "lazer" : "stable",
      skin: Number(source.skinBundleVersion) >= 1
        && typeof source.skin === "string"
        && (skinDefinitions[source.skin] || /^skin-[0-9a-f]{16}$/.test(source.skin))
          ? source.skin
          : "aristia",
      mods,
      masterVolume: finiteVolume(source.masterVolume, 1),
      musicVolume: finiteVolume(source.musicVolume, 0.5),
      hitsoundVolume: finiteVolume(source.hitsoundVolume, 0.5),
      audioOffsetMs: Math.round(finiteRange(source.audioOffsetMs, 0, -200, 200)),
      disableHitsounds: boolean("disableHitsounds", false),
      cursorSize: finiteRange(source.cursorSize, 1, 0.1, 2),
      backgroundDim: finiteRange(source.backgroundDim, 72, 0, 100),
      backgroundBlur: finiteRange(source.backgroundBlur, 42, 0, 100),
      disableBeatmapSkin: boolean("disableBeatmapSkin", false),
      grid: boolean("grid", false),
      followPoints: boolean("followPoints", true),
      storyboard: boolean("storyboard", true),
      preservePitch: boolean("preservePitch", false),
      snakeIn: boolean("snakeIn", true),
      snakeOut: boolean("snakeOut", false),
      tintSliderBall: boolean("tintSliderBall", true),
      hitAnim: boolean("hitAnim", true),
      autoCursor: boolean("autoCursor", true),
      showVideo: boolean("showVideo", false),
      asyncLoading: boolean("asyncLoading", true),
      antialiasing: boolean("antialiasing", true),
      mirror: allowedMirrors.has(source.mirror) ? source.mirror : "auto",
      rendererPreference: source.rendererPreference === "webgpu" ? "webgpu" : "webgl",
      frameLimit: allowedFrameLimits.has(String(source.frameLimit)) ? String(source.frameLimit) : "unlimited",
      timingSubdivision: allowedSubdivisions.has(Number(source.timingSubdivision))
        ? Number(source.timingSubdivision)
        : 4,
    };
  }

  function loadPreferences() {
    try {
      const current = localStorage.getItem(preferenceKey);
      const legacy = current === null ? localStorage.getItem(legacyPreferenceKey) : null;
      const raw = current ?? legacy ?? "{}";
      const parsed = JSON.parse(raw) || {};
      if (current === null && legacy !== null) {
        try {
          localStorage.setItem(preferenceKey, legacy);
        } catch {
          // Readable legacy preferences still apply if storage is read-only.
        }
      }
      return parsed;
    } catch {
      return {};
    }
  }

  function lowerBoundObjects(objects, target) {
    let low = 0;
    let high = objects.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (objects[middle].time < target) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  function formatTime(milliseconds) {
    const safe = Math.max(0, Math.round(Number(milliseconds) || 0));
    const minutes = Math.floor(safe / 60000);
    const seconds = Math.floor((safe % 60000) / 1000);
    const millis = safe % 1000;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(millis).padStart(3, "0")}`;
  }

  function formatBpm(value) {
    if (!Number.isFinite(value) || value <= 0) return "—";
    return String(Math.round(value * 10) / 10);
  }

  function formatStat(value) {
    return Number(value || 0).toFixed(1);
  }

  function positiveModulo(value, divisor) {
    if (!divisor) return 0;
    return ((Number(value) % divisor) + divisor) % divisor;
  }

  function clamp(value, minimum, maximum) {
    return Math.min(maximum, Math.max(minimum, value));
  }
})();
