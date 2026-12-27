(() => {
  "use strict";

  const mp4 = "video/mp4;codecs=avc1,mp4a.40.2";
  const t = window.VipViewerI18n.t;
  const interrupted = "Рендер перервано. Залиште плеєр активним і спробуйте ще раз.";
  const failed = "Не вдалося записати MP4. Спробуйте нижчу роздільну здатність або частоту кадрів.";

  function cover(ctx, image, width, height) {
    const sourceWidth = image.videoWidth || image.naturalWidth;
    const sourceHeight = image.videoHeight || image.naturalHeight;
    const scale = Math.max(width / sourceWidth, height / sourceHeight);
    const drawnWidth = sourceWidth * scale;
    const drawnHeight = sourceHeight * scale;
    ctx.drawImage(image, (width - drawnWidth) / 2, (height - drawnHeight) / 2, drawnWidth, drawnHeight);
  }

  async function loadBackground(source) {
    if (!source) return null;
    const image = new Image();
    if (/^https?:/i.test(source) && new URL(source).origin !== location.origin) image.crossOrigin = "anonymous";
    image.src = source;
    try {
      await image.decode();
      return image;
    } catch {
      return null;
    }
  }

  function paintBackground(job, image, dim, blur) {
    const { width, height } = job.output;
    const layer = document.createElement("canvas");
    layer.width = width;
    layer.height = height;
    const ctx = layer.getContext("2d", { alpha: false });
    ctx.fillStyle = "#0a0a12";
    ctx.fillRect(0, 0, width, height);
    if (image) {
      if (blur) {
        ctx.filter = `blur(${blur}px)`;
        ctx.translate(-blur * 2, -blur * 2);
      }
      cover(ctx, image, width + blur * 4, height + blur * 4);
      ctx.resetTransform();
      ctx.filter = "none";
      ctx.fillStyle = `rgba(0, 0, 0, ${dim})`;
      ctx.fillRect(0, 0, width, height);
    }
    return layer;
  }

  function create({ button, getSource, createAudioMix, startPlayback, restorePlayback, video, storyboardBack, storyboardFront, replayHud }) {
    const find = id => document.getElementById("videoExport" + id);
    const dialog = find("Dialog");
    const form = find("Form");
    const fields = find("Options");
    const startInput = find("Start");
    const endInput = find("End");
    const startButton = find("StartButton");
    const closeButton = find("Close");
    const download = find("Download");
    const status = find("Status");
    const progress = find("Progress");
    const supported = typeof window.MediaRecorder?.isTypeSupported === "function"
      && MediaRecorder.isTypeSupported(mp4)
      && typeof HTMLCanvasElement.prototype.captureStream === "function";
    let active = null;
    let downloadUrl = null;

    function clearDownload() {
      download.hidden = true;
      download.removeAttribute("href");
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
      downloadUrl = null;
    }

    function updateOptions(duration) {
      const seconds = String(Math.floor(duration) / 1000);
      startInput.max = endInput.max = seconds;
      startInput.value = "0";
      endInput.value = seconds;
      startInput.setCustomValidity("");
    }

    function settle(job, message, { restore = true, blob = null } = {}) {
      if (active !== job) return;
      active = null;
      clearTimeout(job.stopTimer);
      if (job.recorder && job.recorder.state !== "inactive") job.recorder.stop();
      job.capture?.getTracks().forEach(track => track.stop());
      job.audio?.close();
      fields.disabled = !supported;
      startButton.disabled = !supported;
      closeButton.textContent = t("Закрити");
      progress.hidden = !blob;
      status.textContent = t(message);
      if (blob) {
        progress.value = 100;
        downloadUrl = URL.createObjectURL(blob);
        download.href = downloadUrl;
        download.download = job.source.fileName;
        download.hidden = false;
        download.focus();
      }
      if (job.playbackTaken) restorePlayback(job.source, restore);
    }

    function cancel(message = interrupted, restore = true) {
      if (active) settle(active, message, { restore });
    }

    function finish(job) {
      if (active !== job || job.phase !== "recording") return;
      job.phase = "finishing";
      status.textContent = t("Зберігаю відео…");
      job.stopTimer = setTimeout(() => settle(job, failed), 15000);
      if (job.recorder.state !== "inactive") job.recorder.stop();
    }

    function advance(time, duration) {
      const job = active;
      if (job?.phase !== "recording") return false;
      const end = Math.min(job.end, duration);
      if (time >= end) {
        finish(job);
        return true;
      }
      const percent = Math.max(0, Math.floor((time - job.start) * 100 / (end - job.start)));
      if (Math.floor(progress.value / 5) !== Math.floor(percent / 5)) {
        status.textContent = t("Рендер MP4 · {progress}%", { progress: percent });
      }
      progress.value = percent;
      return false;
    }

    function draw(field) {
      const job = active;
      if (job?.phase !== "recording") return;
      const now = performance.now();
      if (now + 1 < job.nextFrame) return;
      const slots = Math.max(1, Math.floor((now - job.nextFrame) / job.interval) + 1);
      job.nextFrame += slots * job.interval;
      try {
        const { ctx, source } = job;
        const { width, height } = job.output;
        ctx.drawImage(job.background, 0, 0);
        if (job.videoSafe && !video.hidden && video.readyState >= 2 && video.videoWidth) {
          cover(ctx, video, width, height);
          ctx.fillStyle = `rgba(0, 0, 0, ${source.dim})`;
          ctx.fillRect(0, 0, width, height);
        }
        const scale = Math.min(width / field.width, height / field.height);
        const w = field.width * scale, h = field.height * scale;
        const x = (width - w) / 2, y = (height - h) / 2;
        ctx.globalAlpha = 1 - source.dim;
        ctx.drawImage(storyboardBack, x, y, w, h);
        ctx.globalAlpha = 1;
        ctx.drawImage(field, x, y, w, h);
        ctx.drawImage(storyboardFront, x, y, w, h);
        if (source.player) {
          const unit = height / 45;
          ctx.fillStyle = "#ffffff";
          ctx.shadowColor = "#000000";
          ctx.shadowBlur = 6;
          ctx.textBaseline = "top";
          ctx.font = `600 ${unit}px system-ui`;
          ctx.fillText(source.player, unit, unit, width / 3);
          ctx.textAlign = "right";
          ctx.fillText(replayHud.accuracy.textContent, width - unit, unit);
          ctx.fillText(replayHud.combo.textContent, width - unit, unit * 2.25);
          ctx.textAlign = "left";
          ctx.shadowBlur = 0;
        }
        job.track.requestFrame?.();
      } catch {
        // The frame is drawn during GPU submission. Cleanup after that call
        // returns so restoring the viewer cannot reenter its renderer.
        queueMicrotask(() => settle(job, failed));
      }
    }

    function initRecorder(job, fps) {
      job.capture = job.output.captureStream(fps);
      job.track = job.capture.getVideoTracks()[0];
      job.capture.addTrack(job.audio.track);
      job.recorder = new MediaRecorder(job.capture, {
        mimeType: mp4,
        videoBitsPerSecond: job.output.height * fps * 180,
        audioBitsPerSecond: 192000,
      });
      const chunks = [];
      job.recorder.addEventListener("dataavailable", event => {
        if (active === job && event.data.size) chunks.push(event.data);
      });
      job.recorder.addEventListener("error", () => settle(job, failed));
      job.recorder.addEventListener("stop", async () => {
        if (active !== job) return;
        const blob = new Blob(chunks, { type: "video/mp4" });
        const header = await blob.slice(4, 8).text();
        if (job.phase !== "finishing" || header !== "ftyp") {
          settle(job, failed);
          return;
        }
        settle(job, "Відео готове до завантаження.", { blob });
      }, { once: true });
    }

    button.addEventListener("click", () => {
      const source = getSource();
      if (!source || dialog.open) return;
      updateOptions(source.duration);
      clearDownload();
      progress.hidden = true;
      fields.disabled = !supported;
      startButton.disabled = !supported;
      status.textContent = supported ? "" : t("Рендер MP4 з H.264 і AAC недоступний у цьому браузері.");
      dialog.showModal();
    });

    closeButton.addEventListener("click", () => {
      if (active) cancel("Рендер скасовано.");
      else dialog.close();
    });
    dialog.addEventListener("cancel", event => {
      if (!active) return;
      event.preventDefault();
      cancel("Рендер скасовано.");
    });
    dialog.addEventListener("close", () => {
      cancel("Рендер скасовано.");
      clearDownload();
    });
    for (const input of [startInput, endInput]) {
      input.addEventListener("input", () => startInput.setCustomValidity(""));
    }
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (!supported || active) return;
      const source = getSource();
      if (!source) return;
      const start = Math.round(startInput.valueAsNumber * 1000);
      const end = Math.min(Math.round(endInput.valueAsNumber * 1000), source.duration);
      const minimum = Math.min(1000, Math.floor(source.duration));
      if (end - start < minimum) {
        startInput.setCustomValidity(t("Виберіть відрізок тривалістю щонайменше {duration} с.", { duration: minimum / 1000 }));
        startInput.reportValidity();
        return;
      }
      const height = find("Height").value === "720" ? 720 : 1080;
      const fps = find("Fps").value === "60" ? 60 : 30;
      const output = document.createElement("canvas");
      output.width = height * 16 / 9;
      output.height = height;
      const ctx = output.getContext("2d", { alpha: false });
      const job = { source, start, end, output, ctx, phase: "preparing", interval: 1000 / fps };
      const videoUrl = video.currentSrc || video.src;
      job.videoSafe = Boolean(videoUrl && (videoUrl.startsWith("blob:") || new URL(videoUrl).origin === location.origin || video.crossOrigin));
      active = job;
      clearDownload();
      fields.disabled = true;
      startButton.disabled = true;
      closeButton.textContent = t("Скасувати");
      progress.value = 0;
      progress.hidden = false;
      status.textContent = t("Готую рендер…");
      try {
        // Resume Web Audio within the submit gesture before waiting for artwork.
        job.audio = createAudioMix();
        if (!job.audio || !ctx) throw new Error("Capture unavailable");
        const image = await loadBackground(source.background);
        if (active !== job) return;
        job.background = paintBackground(job, image, source.dim, source.blur);
        initRecorder(job, fps);
        job.playbackTaken = true;
        await startPlayback(source, start, () => {
          if (active !== job) return false;
          job.recorder.start(1000);
          job.phase = "recording";
          job.nextFrame = performance.now();
          status.textContent = t("Рендер MP4 · {progress}%", { progress: 0 });
          return true;
        });
        if (job.phase === "preparing") settle(job, interrupted);
      } catch {
        settle(job, failed);
      }
    });

    return {
      get outputSize() { return active?.playbackTaken ? active.output : null; },
      get frameRate() { return active?.phase === "recording" ? 1000 / active.interval : 0; },
      get recording() { return active?.phase === "recording"; },
      get open() { return dialog.open; },
      draw,
      advance,
      cancel,
      dispose() {
        cancel(interrupted, false);
        clearDownload();
        if (dialog.open) dialog.close();
      },
    };
  }

  window.VipVideoExport = Object.freeze({ create });
})();
