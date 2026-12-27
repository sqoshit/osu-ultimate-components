"use strict";

importScripts("./osu-gameplay.js?v=7");

self.addEventListener("message", (event) => {
  const { id, chart } = event.data || {};
  if (!Number.isInteger(id) || !chart) return;
  try {
    self.OsuLazerRules.prepareChart(chart);
    self.postMessage({ id, chart });
  } catch (error) {
    self.postMessage({
      id,
      error: error instanceof Error ? error.message : String(error),
    });
  }
});
