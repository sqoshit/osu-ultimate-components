(() => {
  "use strict";

  const PLAYFIELD_WIDTH = 512;
  const PLAYFIELD_HEIGHT = 384;
  const STACK_DISTANCE = 3;
  const DEFAULT_BEAT_LENGTH = 1000;

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const lerp = (a, b, amount) => a + (b - a) * amount;
  const lerpPoint = (a, b, amount) => ({
    x: lerp(a.x, b.x, amount),
    y: lerp(a.y, b.y, amount),
  });

  function approachPreempt(ar) {
    const value = clamp(Number(ar) || 0, 0, 11);
    if (value < 5) return Math.trunc(1200 + 600 * (5 - value) / 5);
    if (value > 5) return Math.trunc(1200 - 750 * (value - 5) / 5);
    return 1200;
  }

  function approachRateFromPreempt(preempt) {
    if (preempt > 1200) return 5 - (preempt - 1200) * 5 / 600;
    if (preempt < 1200) return 5 + (1200 - preempt) * 5 / 750;
    return 5;
  }

  function circleRadius(cs) {
    const value = clamp(Number(cs) || 0, 0, 10);
    const scale = (1 - 0.7 * ((value - 5) / 5)) / 2 * 1.00041;
    return 64 * scale;
  }

  function hitWindows(od) {
    const value = clamp(Number(od) || 0, 0, 11);
    return {
      great: Math.floor(80 - 6 * value) - 0.5,
      ok: Math.floor(140 - 8 * value) - 0.5,
      meh: Math.floor(200 - 10 * value) - 0.5,
      miss: 400,
    };
  }

  function stableHitWindows(od) {
    // Legacy difficulty settings are float32. Retain the piecewise operation
    // order: simplifying this to 200 - 10 * OD changes a boundary millisecond
    // for values such as OD 9.8. Stable grades use abs(integer error) < int
    // window, represented here by the existing half-millisecond comparison.
    const value = Math.fround(clamp(Number(od) || 0, 0, 11));
    const range = (minimum, midpoint, maximum) => value > 5
      ? midpoint + (maximum - midpoint) * (value - 5) / 5
      : value < 5 ? midpoint - (midpoint - minimum) * (5 - value) / 5 : midpoint;
    return {
      great: Math.trunc(range(80, 50, 20)) - 0.5,
      ok: Math.trunc(range(140, 100, 60)) - 0.5,
      meh: Math.trunc(range(200, 150, 100)) - 0.5,
      miss: 400,
    };
  }

  function applyDifficultyMods(base, mods, clockRate = 1) {
    const result = {
      cs: Number(base?.cs ?? 5),
      ar: Number(base?.ar ?? base?.od ?? 5),
      od: Number(base?.od ?? 5),
      hp: Number(base?.hp ?? 5),
    };
    if (mods?.has("HR")) {
      result.cs = Math.min(10, result.cs * 1.3);
      result.ar = Math.min(10, result.ar * 1.4);
      result.od = Math.min(10, result.od * 1.4);
      result.hp = Math.min(10, result.hp * 1.4);
    } else if (mods?.has("EZ")) {
      result.cs *= 0.5;
      result.ar *= 0.5;
      result.od *= 0.5;
      result.hp *= 0.5;
    }

    const rate = Math.max(0.1, Number(clockRate) || 1);
    result.realtimePreempt = approachPreempt(result.ar) / rate;
    result.effectiveAr = clamp(
      approachRateFromPreempt(result.realtimePreempt),
      0,
      11,
    );
    const windows = hitWindows(result.od);
    result.hitWindows = Object.fromEntries(
      Object.entries(windows).map(([key, value]) => [key, value / rate]),
    );
    return result;
  }

  function stableDifficultyRange(value, minimum, midpoint, maximum) {
    const difficulty = Math.fround(value);
    return difficulty > 5 ? midpoint + (maximum - midpoint) * (difficulty - 5) / 5
      : difficulty < 5 ? midpoint - (midpoint - minimum) * (5 - difficulty) / 5 : midpoint;
  }

  function stableApproachPreempt(ar) {
    return Math.trunc(stableDifficultyRange(clamp(Number(ar) || 0, 0, 11), 1800, 1200, 450));
  }

  function stableCircleRadius(cs) {
    // Stable's radius is computed through its difficulty range, with the
    // legacy allowance, and stored as a single-precision collision radius.
    return Math.fround(stableDifficultyRange(clamp(Number(cs) || 0, 0, 10), 54.4, 32, 9.6) * 1.00041);
  }

  function applyStableDifficultyMods(base, mods, clockRate = 1) {
    // BeatmapDifficulty CS/AR/OD/HP are float fields. Native HR/EZ assignments
    // round both the multiplier and assigned result to that precision.
    // ppy/osu BeatmapDifficulty and OsuModHardRock define these field types.
    const result = {
      cs: Math.fround(Number(base?.cs ?? 5)),
      ar: Math.fround(Number(base?.ar ?? base?.od ?? 5)),
      od: Math.fround(Number(base?.od ?? 5)),
      hp: Math.fround(Number(base?.hp ?? 5)),
    };
    for (const key of ["cs", "ar", "od", "hp"]) {
      if (mods?.has("HR")) result[key] = Math.min(10, Math.fround(result[key] * Math.fround(key === "cs" ? 1.3 : 1.4)));
      else if (mods?.has("EZ")) result[key] = Math.fround(result[key] * 0.5);
    }
    const rate = Math.max(0.1, Number(clockRate) || 1);
    result.realtimePreempt = stableApproachPreempt(result.ar) / rate;
    result.effectiveAr = clamp(approachRateFromPreempt(result.realtimePreempt), 0, 11);
    result.hitWindows = Object.fromEntries(Object.entries(stableHitWindows(result.od)).map(([key, value]) => [key, value / rate]));
    return result;
  }

  // Curve/path algorithms follow ppy osu-framework PathApproximator and
  // osu.Game SliderPath (Copyright (c) ppy Pty Ltd, MIT). The shipped ppy
  // licence is in vendor/live-v19/ppy-osu-LICENCE.
  // https://github.com/ppy/osu-framework/blob/master/osu.Framework/Utils/PathApproximator.cs
  // https://github.com/ppy/osu/blob/master/osu.Game/Rulesets/Objects/SliderPath.cs
  function subdivideBezier(points) {
    const work = points.map(point => ({ ...point }));
    const left = [], right = [];
    for (let level = 0; level < points.length; level += 1) {
      left.push(work[0]);
      right.unshift(work[points.length - level - 1]);
      for (let index = 0; index < points.length - level - 1; index += 1) {
        work[index] = lerpPoint(work[index], work[index + 1], 0.5);
      }
    }
    return [left, right];
  }

  function sampleBezier(points) {
    if (points.length < 2) return points.slice();
    const output = [], pending = [{ points, depth: 0 }];
    let subdivisions = 0;
    while (pending.length) {
      const segment = pending.pop(), controls = segment.points;
      let flat = true;
      // The official tolerance tests the second derivative, rather than the
      // distance to the chord. Flat segments retain averaged interior points.
      for (let index = 1; index < controls.length - 1; index += 1) {
        const dx = controls[index - 1].x - 2 * controls[index].x + controls[index + 1].x;
        const dy = controls[index - 1].y - 2 * controls[index].y + controls[index + 1].y;
        if (dx * dx + dy * dy > 0.25 * 0.25 * 4) { flat = false; break; }
      }
      const [left, right] = subdivideBezier(controls);
      if (flat) {
        const joined = left.concat(right.slice(1));
        output.push(controls[0]);
        for (let index = 1; index < controls.length - 1; index += 1) {
          const cursor = index * 2;
          output.push({
            x: 0.25 * (joined[cursor - 1].x + 2 * joined[cursor].x + joined[cursor + 1].x),
            y: 0.25 * (joined[cursor - 1].y + 2 * joined[cursor].y + joined[cursor + 1].y),
          });
        }
      } else {
        if (segment.depth >= 32 || ++subdivisions > 100000 || output.length > 200000) {
          throw new Error("Slider curve is too complex to approximate safely");
        }
        pending.push({ points: right, depth: segment.depth + 1 });
        pending.push({ points: left, depth: segment.depth + 1 });
      }
    }
    output.push(points[points.length - 1]);
    return output;
  }

  const samePoint = (a, b) => a.x === b.x && a.y === b.y;
  function splitBezierAnchors(points) {
    const segments = [];
    let segment = [points[0]];
    for (let index = 1; index < points.length; index += 1) {
      const point = points[index];
      if (samePoint(point, points[index - 1])) {
        if (segment.length > 1) segments.push(segment);
        segment = [point];
      } else segment.push(point);
    }
    // Preserve SliderPath's terminal repeated anchor, which prevents extending
    // an otherwise shorter path to its declared length in the Lazer mesh.
    if (segment.length || !segments.length) segments.push(segment);
    return segments;
  }

  function sampleCatmull(points) {
    if (points.length < 2) return { points: points.slice(), removedLength: 0 };
    const sampled = [];
    for (let index = 0; index < points.length - 1; index += 1) {
      const p0 = points[Math.max(0, index - 1)];
      const p1 = points[index], p2 = points[index + 1];
      const p3 = points[index + 2] || { x: 2 * p2.x - p1.x, y: 2 * p2.y - p1.y };
      const at = t => {
        const t2 = t * t, t3 = t * t2;
        return {
          x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t
            + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2
            + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
          y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t
            + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2
            + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
        };
      };
      for (let step = 0; step < 50; step += 1) {
        sampled.push(at(step / 50), at((step + 1) / 50));
      }
    }
    // Stable removes Catmull bulbs around repeated knots at draw time. Keep
    // the removed distance: discarding it changes the slider's timing/end.
    const output = [];
    let lastStart = null, accumulated = 0, removedLength = 0;
    for (let index = 0; index < sampled.length; index += 1) {
      const point = sampled[index];
      if (lastStart === null) { output.push(point); lastStart = point; continue; }
      const fromStart = distance(lastStart, point);
      accumulated += distance(sampled[index - 1], point);
      if (fromStart > 6 || (index + 1) % 100 === 0 || index === sampled.length - 1) {
        output.push(point);
        removedLength += accumulated - fromStart;
        lastStart = null;
        accumulated = 0;
      }
    }
    return { points: output, removedLength };
  }

  function samplePerfectArc(points) {
    if (points.length !== 3) return sampleBezier(points);
    const [a, b, c] = points;
    const determinant = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
    if (Math.abs(determinant) < 0.001) return sampleBezier(points);
    const a2 = a.x * a.x + a.y * a.y, b2 = b.x * b.x + b.y * b.y, c2 = c.x * c.x + c.y * c.y;
    const center = {
      x: (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / determinant,
      y: (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / determinant,
    };
    const radius = distance(center, a), start = Math.atan2(a.y - center.y, a.x - center.x);
    let end = Math.atan2(c.y - center.y, c.x - center.x);
    while (end < start) end += Math.PI * 2;
    let direction = 1, sweep = end - start;
    if ((c.y - a.y) * (b.x - a.x) - (c.x - a.x) * (b.y - a.y) < 0) {
      direction = -1;
      sweep = Math.PI * 2 - sweep;
    }
    const count = radius * 2 <= 0.1 ? 2 : Math.max(2, Math.ceil(sweep / (2 * Math.acos(1 - 0.1 / radius))));
    // The official SliderPath falls back to Bezier for huge/nearly straight
    // arcs instead of allocating thousands of numerically fragile vertices.
    if (count >= 1000) return sampleBezier(points);
    const sampled = [];
    for (let index = 0; index < count; index += 1) {
      const angle = start + direction * sweep * index / (count - 1);
      sampled.push({ x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius });
    }
    return sampled;
  }

  function trimPath(points, expectedLength, removedLength = 0) {
    const path = points.slice(), cumulative = [0];
    let length = removedLength;
    for (let index = 1; index < path.length; index += 1) {
      length += distance(path[index - 1], path[index]);
      cumulative.push(length);
    }
    const target = Math.max(0, Number(expectedLength) || 0);
    if (length !== target) {
      if (path.length >= 2 && samePoint(path[path.length - 1], path[path.length - 2]) && target > length) {
        return { points: path, cumulative, length };
      }
      cumulative.pop();
      let last = path.length - 1;
      if (length > target) {
        while (cumulative.length && cumulative[cumulative.length - 1] >= target) {
          cumulative.pop();
          path.splice(last--, 1);
        }
      }
      if (last <= 0) return { points: path.slice(0, 1), cumulative: [0], length: 0 };
      const before = path[last - 1], after = path[last], segmentLength = distance(before, after);
      if (segmentLength > 0) {
        const remaining = target - cumulative[cumulative.length - 1];
        path[last] = {
          x: before.x + (after.x - before.x) / segmentLength * remaining,
          y: before.y + (after.y - before.y) / segmentLength * remaining,
        };
      }
      cumulative.push(target);
      length = target;
    }
    return { points: path, cumulative, length };
  }

  function buildSliderPath(object) {
    const anchors = [
      { x: Number(object.x) || 0, y: Number(object.y) || 0 },
      ...(object.points || []).map(point => ({ x: Number(point[0]) || 0, y: Number(point[1]) || 0 })),
    ];
    let sampled, removedLength = 0;
    switch (String(object.curveType || "B").toUpperCase()) {
      case "L": sampled = anchors; break;
      case "C": {
        const catmull = sampleCatmull(anchors);
        sampled = catmull.points;
        removedLength = catmull.removedLength;
        break;
      }
      case "P": sampled = samplePerfectArc(anchors); break;
      default:
        sampled = [];
        for (const segment of splitBezierAnchors(anchors)) {
          const part = sampleBezier(segment);
          // Joining genuine multi-point segments removes their shared start;
          // a one-point terminal segment retains Stable's repeated endpoint.
          if (sampled.length && part.length > 1 && samePoint(sampled[sampled.length - 1], part[0])) part.shift();
          sampled.push(...part);
        }
        break;
    }
    return trimPath(sampled, object.pixelLength, removedLength);
  }

  // Stable's path arithmetic uses single-precision vectors and a different
  // perfect-arc tessellation from SliderPath. These numeric operations keep
  // those choices separate from the normal Lazer mesh above.
  const singlePoint = (x, y) => ({x: Math.fround(x), y: Math.fround(y)});
  const singleAdd = (a, b) => singlePoint(a.x + b.x, a.y + b.y);
  const singleSubtract = (a, b) => singlePoint(a.x - b.x, a.y - b.y);
  const singleMultiply = (point, amount) => singlePoint(point.x * amount, point.y * amount);
  const singleDistance = (a, b) => {
    const delta = singleSubtract(b, a);
    return Math.fround(Math.sqrt(Math.fround(delta.x * delta.x + delta.y * delta.y)));
  };

  function sampleStableBezier(anchors) {
    const f = Math.fround, output = [], pending = [{points: anchors, depth: 0}];
    if (anchors.length < 2) return anchors.slice();
    let subdivisions = 0;
    while (pending.length) {
      const {points, depth} = pending.pop();
      let flat = true;
      for (let index = 1; index < points.length - 1; index += 1) {
        const delta = singleAdd(singleSubtract(points[index - 1], singleMultiply(points[index], 2)), points[index + 1]);
        if (f(f(delta.x * delta.x) + f(delta.y * delta.y)) > 0.25) {flat = false; break;}
      }
      const work = points.slice(), left = [], right = [];
      for (let level = 0; level < points.length; level += 1) {
        left.push(work[0]); right.unshift(work[points.length - level - 1]);
        for (let index = 0; index < points.length - level - 1; index += 1) {
          work[index] = singleMultiply(singleAdd(work[index], work[index + 1]), 0.5);
        }
      }
      if (flat) {
        const joined = left.concat(right.slice(1));
        output.push(points[0]);
        for (let index = 1; index < points.length - 1; index += 1) {
          const cursor = index * 2;
          output.push(singleMultiply(singleAdd(singleAdd(joined[cursor - 1], singleMultiply(joined[cursor], 2)), joined[cursor + 1]), 0.25));
        }
      } else {
        if (depth >= 32 || ++subdivisions > 100000 || output.length > 200000) throw new Error("Slider curve is too complex to approximate safely");
        pending.push({points: right, depth: depth + 1}, {points: left, depth: depth + 1});
      }
    }
    output.push(anchors[anchors.length - 1]);
    return output;
  }

  function sampleStableMultiBezier(anchors) {
    const output = [];
    let first = 0;
    for (let index = 0; index < anchors.length; index += 1) {
      // A final duplicate belongs to its curve; only interior red anchors split.
      const split = index < anchors.length - 2 && samePoint(anchors[index], anchors[index + 1]);
      if (!split && index !== anchors.length - 1) continue;
      const part = sampleStableBezier(anchors.slice(first, index + 1));
      if (output.length && samePoint(output[output.length - 1], part[0])) part.shift();
      output.push(...part);
      if (split) index += 1;
      first = index;
    }
    return output;
  }

  function sampleStableArc(anchors) {
    if (anchors.length > 3) return sampleStableMultiBezier(anchors);
    if (anchors.length < 3) return anchors.slice();
    const [a, b, c] = anchors, f = Math.fround;
    const cross = f(f(f(b.y - a.y) * f(c.x - a.x)) - f(f(b.x - a.x) * f(c.y - a.y)));
    if (Math.abs(cross) < 0.001) return anchors.slice();
    const determinant = f(2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y)));
    const a2 = f(a.x * a.x + a.y * a.y), b2 = f(b.x * b.x + b.y * b.y), c2 = f(c.x * c.x + c.y * c.y);
    const center = singlePoint(
      (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / determinant,
      (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / determinant,
    );
    const radius = singleDistance(a, center), start = Math.atan2(a.y - center.y, a.x - center.x);
    let middle = Math.atan2(b.y - center.y, b.x - center.x), end = Math.atan2(c.y - center.y, c.x - center.x);
    const fullTurn = 2 * f(Math.PI);
    while (middle < start) middle += fullTurn;
    while (end < start) end += fullTurn;
    if (middle > end) end -= fullTurn;
    // Legacy arcs use roughly one segment per eight pixels of arc length.
    const count = Math.max(1, Math.trunc(Math.abs((end - start) * radius) / 8));
    if (!Number.isFinite(count) || count > 100000) return sampleStableMultiBezier(anchors);
    const output = [a];
    for (let index = 1; index < count; index += 1) {
      const amount = index / count, angle = end * amount + start * (1 - amount);
      output.push(singlePoint(f(Math.cos(angle) * radius) + center.x, f(Math.sin(angle) * radius) + center.y));
    }
    output.push(c);
    return output;
  }

  function sampleStableCatmull(anchors) {
    const output = [], f = Math.fround;
    for (let index = 0; index < anchors.length - 1; index += 1) {
      const a = anchors[Math.max(0, index - 1)], b = anchors[index], c = anchors[index + 1];
      const d = anchors[index + 2] || singleAdd(c, singleSubtract(c, b));
      const at = amount => {
        const t = f(amount), t2 = f(t * t), t3 = f(t * t2);
        const component = key => {
          const p0 = a[key], p1 = b[key], p2 = c[key], p3 = d[key];
          const quadratic = f(f(f(f(2 * p0) - f(5 * p1)) + f(4 * p2)) - p3);
          const cubic = f(f(f(-p0 + f(3 * p1)) - f(3 * p2)) + p3);
          return f(0.5 * f(f(f(f(2 * p1) + f(f(-p0 + p2) * t)) + f(quadratic * t2)) + f(cubic * t3)));
        };
        return {x: component("x"), y: component("y")};
      };
      for (let step = 0; step <= 50; step += 1) output.push(at(step / 50));
    }
    return output.length ? output : anchors.slice();
  }

  function buildStableSliderPath(object) {
    const anchors = [singlePoint(Number(object.x) || 0, Number(object.y) || 0),
      ...(object.points || []).map(point => singlePoint(Number(point[0]) || 0, Number(point[1]) || 0))];
    let points;
    switch (String(object.curveType || "B").toUpperCase()) {
      case "P": points = sampleStableArc(anchors); break;
      case "C": points = sampleStableCatmull(anchors); break;
      case "L": points = anchors.filter((point, index) => index === anchors.length - 1 || !samePoint(point, anchors[index + 1])); break;
      default: points = sampleStableMultiBezier(anchors); break;
    }
    const lengths = points.slice(1).map((point, index) => singleDistance(points[index], point));
    let length = lengths.reduce((sum, value) => sum + value, 0);
    const target = Math.max(0, Number(object.pixelLength) || 0);
    if (length > 0 && target !== 0) {
      let excess = length - target;
      while (lengths.length) {
        const last = lengths.length - 1, segmentLength = lengths[last];
        if (segmentLength > excess + 0.0001) {
          if (!samePoint(points[last], points[last + 1])) {
            const delta = singleSubtract(points[last + 1], points[last]);
            const square = Math.fround(delta.x * delta.x + delta.y * delta.y);
            const scale = square < 0.00001 ? 1 : Math.fround(1 / Math.fround(Math.sqrt(square)));
            const remaining = Math.fround(segmentLength - Math.fround(excess));
            points[last + 1] = singleAdd(points[last], singleMultiply(singleMultiply(delta, scale), remaining));
          }
          break;
        }
        excess -= segmentLength; lengths.pop(); points.pop();
      }
    }
    const cumulative = [0]; length = 0;
    for (let index = 1; index < points.length; index += 1) {
      length += singleDistance(points[index - 1], points[index]); cumulative.push(length);
    }
    return {points, cumulative, length};
  }

  function pointAlongPath(path, progress) {
    if (!path?.points?.length) return { x: 256, y: 192 };
    if (path.points.length === 1 || path.length <= 0) return { ...path.points[0] };
    const target = clamp(progress, 0, 1) * path.length;
    let low = 1;
    let high = path.cumulative.length - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (path.cumulative[middle] < target) low = middle + 1;
      else high = middle;
    }
    const index = low;
    const segmentStart = path.cumulative[index - 1];
    const segmentLength = Math.max(0.001, path.cumulative[index] - segmentStart);
    return lerpPoint(
      path.points[index - 1],
      path.points[index],
      (target - segmentStart) / segmentLength,
    );
  }

  function endPosition(object) {
    if (object.kind !== "slider" || !object.runtimePath) {
      return { x: object.x, y: object.y };
    }
    return pointAlongPath(object.runtimePath, object.repeats % 2 === 0 ? 0 : 1);
  }

  function computeModernStacks(objects, threshold) {
    for (let index = objects.length - 1; index > 0; index -= 1) {
      let objectI = objects[index];
      if (objectI.stackHeight !== 0 || objectI.kind === "spinner") continue;
      let cursor = index;
      if (objectI.kind === "circle") {
        while (--cursor >= 0) {
          const objectN = objects[cursor];
          if (objectN.kind === "spinner") continue;
          if (Math.trunc(objectI.time) - Math.trunc(objectN.endTime) > threshold) break;
          if (objectN.kind === "slider" && distance(endPosition(objectN), objectI) < STACK_DISTANCE) {
            const offset = objectI.stackHeight - objectN.stackHeight + 1;
            const sliderEnd = endPosition(objectN);
            for (let stacked = cursor + 1; stacked <= index; stacked += 1) {
              if (distance(sliderEnd, objects[stacked]) < STACK_DISTANCE) {
                objects[stacked].stackHeight -= offset;
              }
            }
            break;
          }
          if (distance(objectN, objectI) < STACK_DISTANCE) {
            objectN.stackHeight = objectI.stackHeight + 1;
            objectI = objectN;
          }
        }
      } else if (objectI.kind === "slider") {
        while (--cursor >= 0) {
          const objectN = objects[cursor];
          if (objectN.kind === "spinner") continue;
          if (objectI.time - objectN.time > threshold) break;
          if (distance(endPosition(objectN), objectI) < STACK_DISTANCE) {
            objectN.stackHeight = objectI.stackHeight + 1;
            objectI = objectN;
          }
        }
      }
    }
  }

  function computeLegacyStacks(objects, threshold) {
    for (let index = 0; index < objects.length; index += 1) {
      const current = objects[index];
      if (current.stackHeight !== 0 && current.kind !== "slider") continue;
      let startTime = current.endTime;
      let sliderStack = 0;
      for (let nextIndex = index + 1; nextIndex < objects.length; nextIndex += 1) {
        const next = objects[nextIndex];
        if (next.time - threshold > startTime) break;
        if (distance(next, current) < STACK_DISTANCE) {
          current.stackHeight += 1;
          startTime = next.time;
        } else if (distance(next, current.kind === "slider" && current.runtimePath
          ? pointAlongPath(current.runtimePath, 1) : current) < STACK_DISTANCE) {
          sliderStack += 1;
          next.stackHeight -= sliderStack;
          startTime = next.time;
        }
      }
    }
  }

  function computeStacks(objects, preempt, stackLeniency, formatVersion) {
    const threshold = Math.trunc(preempt) * clamp(Number.isFinite(Number(stackLeniency)) ? Number(stackLeniency) : 0.7, 0, 1);
    for (const object of objects) object.stackHeight = 0;
    if (Number(formatVersion) >= 6) computeModernStacks(objects, threshold);
    else computeLegacyStacks(objects, threshold);
  }

  const timingCache = new WeakMap();
  const DEFAULT_TIMING_STATE = Object.freeze({
    time: -Infinity,
    beatLength: DEFAULT_BEAT_LENGTH,
    adjustedBeatLength: DEFAULT_BEAT_LENGTH,
    bpm: 60,
    meter: 4,
    sliderVelocity: 1,
    generateTicks: true,
    anchorTime: 0,
    redIndex: null,
    greenIndex: null,
    kiai: false,
    effects: 0,
  });

  function effectiveTimingBeatLength(value) {
    const beatLength = Number(value);
    return Number.isFinite(beatLength)
      ? clamp(beatLength, 6, 60000)
      : DEFAULT_BEAT_LENGTH;
  }

  function sliderVelocityFromBeatLength(value) {
    const beatLength = Number(value);
    if (Number.isFinite(beatLength) && beatLength < 0) {
      return clamp(100 / -beatLength, 0.1, 10);
    }
    return 1;
  }

  function precisionAdjustedBeatLength(beatLength, sliderVelocity) {
    const timingBeatLength = effectiveTimingBeatLength(beatLength);
    const velocity = clamp(Number(sliderVelocity) || 1, 0.1, 10);
    const sliderVelocityAsBeatLength = -100 / velocity;
    const bpmMultiplier = clamp(Math.fround(-sliderVelocityAsBeatLength), 10, 1000) / 100;
    return timingBeatLength * bpmMultiplier;
  }

  function resolveTimingStates(timingPoints) {
    if (!Array.isArray(timingPoints)) return [];
    const cached = timingCache.get(timingPoints);
    if (cached) return cached;

    const points = timingPoints.map((point, index) => ({ point, index }))
      .filter(({ point }) => Number.isFinite(Number(point?.time)) && (Number.isFinite(Number(point?.beatLength))
        || !point?.uninherited && (point?.generateTicks === false || Number.isNaN(point?.beatLength))))
      .sort((left, right) => Number(left.point.time) - Number(right.point.time) || left.index - right.index);
    const states = [];
    const firstRed = points.find(({ point }) => Boolean(point.uninherited));
    let beatLength = firstRed ? effectiveTimingBeatLength(firstRed.point.beatLength) : DEFAULT_BEAT_LENGTH;
    let sliderVelocity = 1;
    let generateTicks = true;
    let meter = firstRed ? Math.max(1, Math.trunc(Number(firstRed.point.meter) || 4)) : 4;
    let anchorTime = firstRed ? Number(firstRed.point.time) : 0;
    let redIndex = null;
    let greenIndex = null;
    let index = 0;

    while (index < points.length) {
      const time = Number(points[index].point.time);
      let end = index + 1;
      while (end < points.length && Number(points[end].point.time) === time) end += 1;
      const group = points.slice(index, end);
      const redPoints = group.filter(({ point }) => Boolean(point.uninherited));
      const greenPoints = group.filter(({ point }) => !point.uninherited);

      if (redPoints.length) {
        const selected = redPoints[0];
        beatLength = effectiveTimingBeatLength(selected.point.beatLength);
        meter = Math.max(1, Math.trunc(Number(selected.point.meter) || 4));
        anchorTime = time;
        redIndex = Number.isFinite(Number(selected.point.sourceIndex))
          ? Number(selected.point.sourceIndex)
          : selected.index;
        // A red point creates a default DifficultyControlPoint in lazer.
        sliderVelocity = 1;
        generateTicks = true;
        greenIndex = null;
      }

      if (greenPoints.length) {
        // Green difficulty points always override red difficulty points at an
        // equal timestamp, even if the file lists the green point first.
        const selected = greenPoints[greenPoints.length - 1];
        sliderVelocity = sliderVelocityFromBeatLength(selected.point.beatLength);
        generateTicks = selected.point.generateTicks !== false && !Number.isNaN(selected.point.beatLength);
        greenIndex = Number.isFinite(Number(selected.point.sourceIndex))
          ? Number(selected.point.sourceIndex)
          : selected.index;
      }

      // Effect control points follow the final source line at this timestamp.
      // Keep them with the BPM/SV state; catcher's Kiai expression depends on it.
      const effectPoint = group[group.length - 1].point;
      const effects = Number(effectPoint.effects) || 0;
      const kiai = Boolean(effectPoint.kiai ?? (effects & 1));
      states.push(Object.freeze({
        effects,
        kiai,
        time,
        beatLength,
        adjustedBeatLength: precisionAdjustedBeatLength(beatLength, sliderVelocity),
        bpm: 60000 / beatLength,
        meter,
        sliderVelocity,
        generateTicks,
        anchorTime,
        redIndex,
        greenIndex,
      }));
      index = end;
    }

    const result = Object.freeze(states);
    timingCache.set(timingPoints, result);
    return result;
  }

  function timingStateAt(timingPoints, time) {
    const states = resolveTimingStates(timingPoints);
    const target = Number(time);
    if (!states.length || !Number.isFinite(target)) return DEFAULT_TIMING_STATE;
    if (target < states[0].time) {
      // Timing points fall back to the first red point; difficulty points use
      // default SV until their own first timestamp (ControlPointInfo semantics).
      const first = states[0];
      return Object.freeze({ ...DEFAULT_TIMING_STATE, beatLength: first.beatLength,
        adjustedBeatLength: first.beatLength, bpm: first.bpm, meter: first.meter, anchorTime: first.anchorTime });
    }
    let low = 0;
    let high = states.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (states[middle].time <= target) low = middle + 1;
      else high = middle;
    }
    return states[Math.max(0, low - 1)];
  }

  const stableTimingCache = new WeakMap();
  function stableTimingStates(timingPoints) {
    if (!Array.isArray(timingPoints) || !timingPoints.length) return [];
    const cached = stableTimingCache.get(timingPoints);
    if (cached) return cached;
    const points = timingPoints.map((point, index) => ({point, index}))
      .filter(({point}) => Number.isFinite(Number(point?.time)) && (Number.isFinite(Number(point?.beatLength)) || !point?.uninherited && point?.generateTicks === false))
      .sort((a, b) => Number(a.point.time) - Number(b.point.time) || a.index - b.index);
    const states = [];
    let beatLength = DEFAULT_BEAT_LENGTH;
    for (const {point} of points) {
      const raw = Number(point.beatLength), disabled = point.generateTicks === false || Number.isNaN(point.beatLength);
      if (point.uninherited || states.length === 0) beatLength = raw;
      const ratio = !point.uninherited && raw < 0 && !disabled
        ? Math.fround(Math.fround(clamp(-raw, 10, 1000)) / 100) : 1;
      states.push(Object.freeze({time: Number(point.time), beatLength, ratio,
        sliderVelocity: 1 / ratio, adjustedBeatLength: beatLength * ratio, generateTicks: !disabled}));
    }
    stableTimingCache.set(timingPoints, states);
    return states;
  }

  function stableSliderRuntimeTiming(chart, object) {
    const states = stableTimingStates(chart?.timingPoints), start = Number(object?.time) || 0;
    let low = 0, high = states.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (states[middle].time <= start) low = middle + 1; else high = middle;
    }
    const timing = states[Math.max(0, low - 1)] || {beatLength: DEFAULT_BEAT_LENGTH, adjustedBeatLength: DEFAULT_BEAT_LENGTH, ratio: 1, sliderVelocity: 1, generateTicks: true};
    const multiplier = Number(chart?.difficulty?.sliderMultiplier) || 1.4;
    const tickRate = Number(chart?.difficulty?.sliderTickRate) || 1;
    const scoringDistance = 100 * multiplier / tickRate;
    // Stable multiplies velocity in pixels/second before converting to this
    // viewer's pixels/ms. Its raw red beat length is deliberately unbounded.
    let velocityPerSecond = scoringDistance * tickRate;
    if (timing.adjustedBeatLength >= 0) velocityPerSecond *= 1000 / timing.adjustedBeatLength;
    const velocity = velocityPerSecond / 1000;
    const formatVersion = Number(chart?.formatVersion ?? 14);
    const tickDistance = timing.generateTicks === false ? Infinity : formatVersion < 8 ? scoringDistance : scoringDistance / timing.ratio;
    return Object.freeze({...timing, velocity, multiplier, tickRate, scoringDistance, tickDistance, formatVersion});
  }

  function sliderTiming(chart, object) {
    const pathLength = Math.max(0, Number(object?.runtimePath?.length ?? object?.pixelLength) || 0);
    const spans = Math.max(1, Math.trunc(Number(object?.repeats) || 1));
    const multiplier = clamp(Number(chart?.difficulty?.sliderMultiplier) || 1.4, 0.4, 3.6);
    const tickRate = clamp(Number(chart?.difficulty?.sliderTickRate) || 1, 0.5, 8);
    const timing = timingStateAt(chart?.timingPoints, Number(object?.time) || 0);
    const adjustedBeatLength = precisionAdjustedBeatLength(timing.beatLength, timing.sliderVelocity);
    const velocity = 100 * multiplier / adjustedBeatLength;
    const spanDuration = velocity > 0 ? pathLength / velocity : 0;
    const legacyTickMultiplier = Number(chart?.formatVersion ?? 14) < 8 ? 1 / timing.sliderVelocity : 1;
    const tickDistance = timing.generateTicks === false ? Infinity
      : velocity * timing.beatLength / tickRate * legacyTickMultiplier;
    return Object.freeze({
      ...timing,
      adjustedBeatLength,
      pathLength,
      formatVersion: Number(chart?.formatVersion ?? 14),
      spans,
      multiplier,
      tickRate,
      velocity,
      spanDuration,
      duration: spanDuration * spans,
      tickDistance,
      minimumDistanceFromEnd: velocity * 10,
    });
  }

  function buildSliderTicks(chart, object, runtimeTiming = sliderTiming(chart, object)) {
    if (!object.runtimePath?.length || object.kind !== "slider" || runtimeTiming.generateTicks === false) return [];
    // SliderEventGenerator caps only tick generation length, not duration.
    const length = Math.min(100000, runtimeTiming.pathLength);
    const tickDistance = clamp(runtimeTiming.tickDistance, 0, length);
    if (!(length > 0) || !(tickDistance > 0) || !Number.isFinite(tickDistance)) return [];
    const ticks = [];
    for (let distance = tickDistance; distance <= length && ticks.length < 100000; distance += tickDistance) {
      // Lazer/stable omit ticks within 10 ms of a span end.
      if (distance >= length - runtimeTiming.minimumDistanceFromEnd) break;
      ticks.push(distance / length);
    }
    return ticks;
  }

  function beatSubdivisionTimes(timingPoints, startTime, endTime, divisor = 4) {
    const start = Number(startTime);
    const end = Number(endTime);
    const subdivision = Math.trunc(Number(divisor));
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return [];
    if (!Number.isFinite(subdivision) || subdivision < 1 || subdivision > 64) {
      throw new RangeError("Beat subdivision divisor must be between 1 and 64");
    }

    const states = resolveTimingStates(timingPoints);
    const boundaries = [start];
    for (const state of states) {
      if (state.time > start && state.time <= end) boundaries.push(state.time);
    }
    boundaries.push(end);

    const times = [];
    const epsilon = 1e-7;
    for (let index = 0; index < boundaries.length - 1; index += 1) {
      const segmentStart = boundaries[index];
      const segmentEnd = boundaries[index + 1];
      const state = timingStateAt(timingPoints, segmentStart);
      const step = state.beatLength / subdivision;
      let beatIndex = Math.ceil((segmentStart - state.anchorTime) / step - epsilon);
      let timestamp = state.anchorTime + beatIndex * step;
      if (timestamp < segmentStart - epsilon) {
        beatIndex += 1;
        timestamp = state.anchorTime + beatIndex * step;
      }
      const isLastSegment = index === boundaries.length - 2;
      while (isLastSegment ? timestamp <= segmentEnd + epsilon : timestamp < segmentEnd - epsilon) {
        if (!times.length || timestamp - times[times.length - 1] > epsilon) times.push(timestamp);
        beatIndex += 1;
        timestamp = state.anchorTime + beatIndex * step;
      }
    }
    return times;
  }

  function realTimeDuration(mapDuration, clockRate = 1) {
    const duration = Math.max(0, Number(mapDuration) || 0);
    const rate = Math.max(0.1, Number(clockRate) || 1);
    return duration / rate;
  }

  function sliderTickEvents(object) {
    const ticks = Array.isArray(object?.runtimeTicks) ? object.runtimeTicks : [];
    const spans = Math.max(1, Math.trunc(Number(object?.repeats) || 1));
    const startTime = Number(object?.time) || 0;
    const spanDuration = Number(object?.runtimeTiming?.spanDuration)
      || Math.max(0, (Number(object?.endTime) - startTime) / spans)
      || 0;
    const events = [];
    for (let spanIndex = 0; spanIndex < spans; spanIndex += 1) {
      const orderedTicks = spanIndex % 2 ? ticks.slice().reverse() : ticks;
      for (const pathProgress of orderedTicks) {
        const timeProgress = spanIndex % 2 ? 1 - pathProgress : pathProgress;
        events.push(Object.freeze({
          spanIndex,
          pathProgress,
          time: startTime + (spanIndex + timeProgress) * spanDuration,
        }));
      }
    }
    return events;
  }

  function prepareChart(chart) {
    if (!chart || !Array.isArray(chart.hitObjects)) return chart;
    if (chart.runtimePrepared) return chart;
    const preempt = approachPreempt(chart.difficulty?.ar ?? 5);
    for (const object of chart.hitObjects) {
      if (object.kind !== "slider") continue;
      object.runtimePath = buildSliderPath(object);
      object.runtimeStablePath = buildStableSliderPath(object);
      object.runtimeTiming = sliderTiming(chart, object);
      object.runtimeStableTiming = stableSliderRuntimeTiming(chart, object);
      object.spanDuration = object.runtimeTiming.spanDuration;
      // Keep all object coordinates in absolute map time. DT changes the
      // playback clock rate, not timestamps stored in the beatmap.
      object.endTime = Number(object.time) + object.runtimeTiming.duration;
    }
    if (Number(chart.mode || 0) === 0) {
      computeStacks(chart.hitObjects, preempt, chart.general?.stackLeniency ?? 0.7, chart.formatVersion ?? 14);
    } else {
      for (const object of chart.hitObjects) object.stackHeight = 0;
    }
    let latestEnd = -Infinity;
    chart.runtimeEndIndex = chart.hitObjects.map(object => {
      latestEnd = Math.max(latestEnd, Number(object.endTime) || Number(object.time) || 0);
      object.runtimeMaximumEnd = latestEnd;
      return latestEnd;
    });
    for (const object of chart.hitObjects) {
      if (object.kind === "slider") {
        object.runtimeTicks = buildSliderTicks(chart, object, object.runtimeTiming);
      }
    }
    chart.runtimePrepared = true;
    return chart;
  }

  function applyStackingForMods(chart, mods) {
    if (!chart || Number(chart.mode || 0) !== 0) return;
    const ar = applyDifficultyMods(chart.difficulty, mods).ar;
    if (chart.runtimeStackClient !== "stable" && chart.runtimeStackAr === ar) return;
    computeStacks(chart.hitObjects, approachPreempt(ar), chart.general?.stackLeniency ?? 0.7, chart.formatVersion ?? 14);
    chart.runtimeStackAr = ar;
    chart.runtimeStackClient = "lazer";
  }

  function applyStableStackingForMods(chart, mods) {
    if (!chart || Number(chart.mode || 0) !== 0) return;
    const ar = applyStableDifficultyMods(chart.difficulty, mods).ar;
    if (chart.runtimeStackClient === "stable" && chart.runtimeStableStackAr === ar) return;
    const objects = chart.hitObjects.map(object => ({
      ...object,
      runtimePath: object.runtimeStablePath || object.runtimePath,
      endTime: object.kind === "slider" ? stableSliderTiming(object).endTime : object.endTime,
    }));
    const leniency = Math.fround(Number(chart.general?.stackLeniency ?? 0.7));
    computeStacks(objects, stableApproachPreempt(ar), leniency, chart.formatVersion ?? 14);
    objects.forEach((object, index) => {chart.hitObjects[index].stackHeight = object.stackHeight;});
    chart.runtimeStableStackAr = ar;
    chart.runtimeStackClient = "stable";
  }

  function visibleObjectStartIndex(chart, minimumEndTime) {
    const ends = chart?.runtimeEndIndex || [];
    let low = 0;
    let high = ends.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (ends[middle] < minimumEndTime) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  function transformPoint(point, mods, radius = 32, stackHeight = 0) {
    const scale = radius / 64;
    const offset = stackHeight * scale * -6.4;
    return {
      x: point.x + offset,
      y: (mods?.has("HR") ? PLAYFIELD_HEIGHT - point.y : point.y) + offset,
    };
  }

  function stableTransformPoint(point, mods, radius = 32, stackHeight = 0) {
    const f = Math.fround, offset = f(f(f(stackHeight) * f(radius)) / 10);
    return {
      x: f(f(point.x) - offset),
      y: f((mods?.has("HR") ? f(PLAYFIELD_HEIGHT - f(point.y)) : f(point.y)) - offset),
    };
  }

  function stableObjectPosition(object, mods, radius) {
    return stableTransformPoint({x: Number(object.x) || 0, y: Number(object.y) || 0}, mods, radius, object.stackHeight || 0);
  }

  function stableSquaredDistance(a, b) {
    const f = Math.fround, dx = f(f(a.x) - f(b.x)), dy = f(f(a.y) - f(b.y));
    // Legacy slider comparisons promote products before rounding the sum.
    return f(dx * dx + dy * dy);
  }

  function stableDistance(a, b) {
    const f = Math.fround, dx = f(f(a.x) - f(b.x)), dy = f(f(a.y) - f(b.y));
    return f(Math.sqrt(f(f(dx * dx) + f(dy * dy))));
  }

  function objectPosition(object, mods, radius) {
    return transformPoint(
      { x: Number(object.x) || 0, y: Number(object.y) || 0 },
      mods,
      radius,
      object.stackHeight || 0,
    );
  }

  function sliderPoint(object, progress, mods, radius) {
    return transformPoint(
      pointAlongPath(object.runtimePath, progress),
      mods,
      radius,
      object.stackHeight || 0,
    );
  }

  // Stable advances the ball over a score path whose individual segment
  // boundaries are integer milliseconds. Continuous distance progress is the
  // Lazer model and differs by almost a millisecond at every segment boundary.
  // Stable compatibility reference: danser-go app/beatmap/objects/slider.go,
  // calculateFollowPoints() and PositionAt(). Keep this clock separate from
  // the normal viewer's continuous path and cache it independently of mods.
  const stableScorePaths = new WeakMap();
  function stableScorePath(object) {
    const path = object?.runtimeStablePath || object?.runtimePath;
    if (!path?.points?.length || path.points.length < 2) return null;
    const spans = Math.max(1, Math.trunc(Number(object.repeats) || 1));
    const start = Number(object.time) || 0;
    const velocity = Number(object.runtimeStableTiming?.velocity ?? object.runtimeTiming?.velocity)
      || path.length / Math.max(0.001, Number(object.spanDuration) || (object.endTime - start) / spans);
    if (!(velocity > 0) || !Number.isFinite(velocity)) return null;
    let scorePath = stableScorePaths.get(object);
    if (!scorePath || scorePath.path !== path || scorePath.start !== start
      || scorePath.spans !== spans || scorePath.velocity !== velocity) {
      const points = path.points.map(point => ({ x: Math.fround(point.x), y: Math.fround(point.y) }));
      const segments = [], spanEndTimes = [];
      let clock = start;
      for (let span = 0; span < spans; span += 1) {
        for (let step = 1; step < points.length; step += 1) {
          const index = span % 2 ? points.length - step : step;
          const from = points[span % 2 ? index : index - 1];
          const to = points[span % 2 ? index - 1 : index];
          // Legacy .NET distance rounds the component subtraction and square
          // sum to float32, then rounds its square root to float32.
          const dx = Math.fround(to.x - from.x), dy = Math.fround(to.y - from.y);
          const length = Math.fround(Math.sqrt(Math.fround(dx * dx + dy * dy)));
          const next = clock + length / velocity;
          segments.push({ start: Math.trunc(clock), end: Math.trunc(next), from, to });
          clock = next;
        }
        spanEndTimes.push(Math.trunc(clock));
      }
      const timing = Object.freeze({endTime: Math.trunc(clock), spanEndTimes: Object.freeze(spanEndTimes)});
      scorePath = { path, start, spans, velocity, segments, timing };
      stableScorePaths.set(object, scorePath);
    }
    return scorePath;
  }

  function stableSliderTiming(object) {
    return stableScorePath(object)?.timing || Object.freeze({
      endTime: Math.trunc(Number(object?.endTime) || Number(object?.time) || 0),
      spanEndTimes: Object.freeze([]),
    });
  }

  function stableSliderPoint(object, time, mods, radius, trackingUpdate = false) {
    const scorePath = stableScorePath(object);
    if (!scorePath || scorePath.start === scorePath.timing.endTime) return stableObjectPosition(object, mods, radius);
    const segments = scorePath.segments;
    let low = 0, high = segments.length - 1;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (segments[middle].end < time) low = middle + 1;
      else high = middle;
    }
    const segment = segments[low];
    // Native Normal can run once after EndTime before the parent post phase.
    // Its last ball transform extrapolates; clamping it can recover a missed
    // pending point. Visual calls retain the endpoint during the fade-out.
    const clock = trackingUpdate ? time : clamp(time, segment.start, segment.end);
    const amount = segment.end === segment.start ? 1
      : Math.fround(1 - Math.fround(Math.fround(segment.end - clock)
        / Math.fround(segment.end - segment.start)));
    const point = {
      x: Math.fround(Math.fround(Math.fround(segment.to.x - segment.from.x) * amount) + segment.from.x),
      y: Math.fround(Math.fround(Math.fround(segment.to.y - segment.from.y) * amount) + segment.from.y),
    };
    return stableTransformPoint(point, mods, radius, object.stackHeight || 0);
  }

  function sliderProgress(object, time) {
    if (object.endTime <= object.time) return 0;
    const spans = Math.max(1, Number(object.repeats) || 1);
    const raw = clamp((time - object.time) / (object.endTime - object.time), 0, 1);
    const exact = raw * spans;
    const span = Math.min(spans - 1, Math.floor(exact));
    const local = exact - span;
    return span % 2 ? 1 - local : local;
  }

  function autoplayCursor(objects, time, preempt, mods, radius) {
    if (!objects?.length) return null;
    let low = 0;
    let high = objects.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (Number(objects[middle].time) < time) low = middle + 1;
      else high = middle;
    }

    const upcoming = low;
    // osu!standard hit objects do not overlap during normal play, but imported
    // charts can. Inspect a small local window without rescanning the entire map.
    for (let index = Math.min(upcoming, objects.length - 1); index >= 0; index -= 1) {
      if (index < upcoming - 16 && objects[index].runtimeMaximumEnd === undefined) break;
      if (Number(objects[index].runtimeMaximumEnd) < time) break;
      const object = objects[index];
      if (object.kind === "slider" && time >= object.time && time <= object.endTime) {
        return sliderPoint(object, sliderProgress(object, time), mods, radius);
      }
      if (object.kind === "spinner" && time >= object.time && time <= object.endTime) {
        const angle = (time - object.time) / 1000 * Math.PI * 10 - Math.PI / 2;
        return transformPoint({ x: 256 + Math.cos(angle) * 76, y: 192 + Math.sin(angle) * 76 }, mods, radius, 0);
      }
    }

    if (upcoming >= objects.length) return objectPosition(objects[objects.length - 1], mods, radius);
    const nextObject = objects[upcoming];
    const next = objectPosition(nextObject, mods, radius);
    const previous = upcoming - 1;
    if (previous < 0) return next;
    const previousObject = objects[previous];
    const from = previousObject.kind === "slider"
      ? sliderPoint(previousObject, previousObject.repeats % 2 ? 1 : 0, mods, radius)
      : objectPosition(previousObject, mods, radius);
    const travelWindow = Math.min(240, Math.max(70, preempt * 0.18));
    const amount = clamp((time - (nextObject.time - travelWindow)) / travelWindow, 0, 1);
    const eased = amount * amount * (3 - 2 * amount);
    return lerpPoint(from, next, eased);
  }

  globalThis.OsuLazerRules = Object.freeze({
    PLAYFIELD_WIDTH,
    PLAYFIELD_HEIGHT,
    clamp,
    approachPreempt,
    circleRadius,
    hitWindows,
    stableHitWindows,
    applyDifficultyMods,
    applyStableDifficultyMods,
    stableApproachPreempt,
    stableCircleRadius,
    resolveTimingStates,
    timingStateAt,
    precisionAdjustedBeatLength,
    sliderTiming,
    stableSliderRuntimeTiming,
    sliderTickEvents,
    beatSubdivisionTimes,
    realTimeDuration,
    prepareChart,
    applyStackingForMods,
    applyStableStackingForMods,
    visibleObjectStartIndex,
    pointAlongPath,
    sliderPoint,
    stableSliderPoint,
    stableSliderTiming,
    sliderProgress,
    objectPosition,
    stableObjectPosition,
    stableTransformPoint,
    stableSquaredDistance,
    stableDistance,
    transformPoint,
    autoplayCursor,
  });
})();
