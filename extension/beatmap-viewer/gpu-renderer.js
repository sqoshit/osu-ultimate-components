(function (global) {
  'use strict';

  var FLOATS_PER_VERTEX = 12;
  var BYTES_PER_VERTEX = FLOATS_PER_VERTEX * 4;
  var SPRITE_FLOATS_PER_VERTEX = 8;
  var SPRITE_BYTES_PER_VERTEX = SPRITE_FLOATS_PER_VERTEX * 4;
  var PLAYFIELD_WIDTH = 512;
  var PLAYFIELD_HEIGHT = 384;

  var WEBGPU_SHADER = /* wgsl */ `
struct Globals {
  viewport: vec2<f32>,
  antialias: f32,
  _padding: f32,
};

@group(0) @binding(0) var<uniform> globals: Globals;

struct VertexInput {
  @location(0) position: vec2<f32>,
  @location(1) point_a: vec2<f32>,
  @location(2) point_b: vec2<f32>,
  @location(3) radii: vec2<f32>,
  @location(4) color: vec4<f32>,
};

struct VertexOutput {
  @builtin(position) position: vec4<f32>,
  @location(0) pixel: vec2<f32>,
  @location(1) @interpolate(flat) point_a: vec2<f32>,
  @location(2) @interpolate(flat) point_b: vec2<f32>,
  @location(3) @interpolate(flat) radii: vec2<f32>,
  @location(4) @interpolate(flat) color: vec4<f32>,
};

@vertex
fn vertex_main(input: VertexInput) -> VertexOutput {
  var output: VertexOutput;
  let safe_viewport = max(globals.viewport, vec2<f32>(1.0));
  let clip = vec2<f32>(
    input.position.x / safe_viewport.x * 2.0 - 1.0,
    1.0 - input.position.y / safe_viewport.y * 2.0
  );

  output.position = vec4<f32>(clip, 0.0, 1.0);
  output.pixel = input.position;
  output.point_a = input.point_a;
  output.point_b = input.point_b;
  output.radii = input.radii;
  output.color = input.color;
  return output;
}

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4<f32> {
  let segment = input.point_b - input.point_a;
  let segment_length_squared = dot(segment, segment);
  let projection = dot(input.pixel - input.point_a, segment) /
    max(segment_length_squared, 0.000001);
  let closest = input.point_a + segment * clamp(projection, 0.0, 1.0);
  var distance_to_shape = length(input.pixel - closest);
  // Negative inner radius selects an axis-aligned box. Capsules keep their
  // existing radius/ring encoding and vertex layout.
  if (input.radii.y < 0.0) {
    let center = (input.point_a + input.point_b) * 0.5;
    let half_extent = abs(input.point_b - input.point_a) * 0.5;
    let q = abs(input.pixel - center) - half_extent;
    distance_to_shape = length(max(q, vec2<f32>(0.0))) + min(max(q.x, q.y), 0.0);
  }

  // fwidth keeps the edge close to one physical pixel regardless of zoom.
  let edge_width = max(fwidth(distance_to_shape), 0.75);
  let smooth_outer = 1.0 - smoothstep(
    input.radii.x - edge_width,
    input.radii.x + edge_width,
    distance_to_shape
  );
  let hard_outer = select(0.0, 1.0, distance_to_shape <= input.radii.x);

  let smooth_inner = smoothstep(
    input.radii.y - edge_width,
    input.radii.y + edge_width,
    distance_to_shape
  );
  let hard_inner = select(0.0, 1.0, distance_to_shape >= input.radii.y);

  let aa_mix = clamp(globals.antialias, 0.0, 1.0);
  let outer_coverage = mix(hard_outer, smooth_outer, aa_mix);
  let inner_coverage = mix(hard_inner, smooth_inner, aa_mix);
  let ring_coverage = select(1.0, inner_coverage, input.radii.y > 0.0);
  let coverage = outer_coverage * ring_coverage;
  let alpha = input.color.a * coverage;

  if (alpha <= 0.0) {
    discard;
  }

  return vec4<f32>(input.color.rgb, alpha);
}
`;

  var WEBGL_VERTEX_SHADER = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_point_a;
layout(location = 2) in vec2 a_point_b;
layout(location = 3) in vec2 a_radii;
layout(location = 4) in vec4 a_color;

uniform vec2 u_viewport;

out vec2 v_pixel;
flat out vec2 v_point_a;
flat out vec2 v_point_b;
flat out vec2 v_radii;
flat out vec4 v_color;

void main() {
  vec2 safe_viewport = max(u_viewport, vec2(1.0));
  vec2 clip = vec2(
    a_position.x / safe_viewport.x * 2.0 - 1.0,
    1.0 - a_position.y / safe_viewport.y * 2.0
  );

  gl_Position = vec4(clip, 0.0, 1.0);
  v_pixel = a_position;
  v_point_a = a_point_a;
  v_point_b = a_point_b;
  v_radii = a_radii;
  v_color = a_color;
}
`;

  var WEBGL_FRAGMENT_SHADER = /* glsl */ `#version 300 es
precision highp float;

uniform float u_antialias;
uniform bool u_distance_field;

in vec2 v_pixel;
flat in vec2 v_point_a;
flat in vec2 v_point_b;
flat in vec2 v_radii;
flat in vec4 v_color;

out vec4 out_color;

void main() {
  vec2 segment = v_point_b - v_point_a;
  float segment_length_squared = dot(segment, segment);
  float projection = dot(v_pixel - v_point_a, segment) /
    max(segment_length_squared, 0.000001);
  vec2 closest = v_point_a + segment * clamp(projection, 0.0, 1.0);
  float distance_to_shape = length(v_pixel - closest);
  // The box sentinel shares the existing SDF vertex buffer with capsules.
  if (v_radii.y < 0.0) {
    vec2 center = (v_point_a + v_point_b) * 0.5;
    vec2 half_extent = abs(v_point_b - v_point_a) * 0.5;
    vec2 q = abs(v_pixel - center) - half_extent;
    distance_to_shape = length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0);
  }

  // fwidth keeps the edge close to one physical pixel regardless of zoom.
  float edge_width = max(fwidth(distance_to_shape), 0.75);
  float smooth_outer = 1.0 - smoothstep(
    v_radii.x - edge_width,
    v_radii.x + edge_width,
    distance_to_shape
  );
  float hard_outer = step(distance_to_shape, v_radii.x);
  float smooth_inner = smoothstep(
    v_radii.y - edge_width,
    v_radii.y + edge_width,
    distance_to_shape
  );
  float hard_inner = step(v_radii.y, distance_to_shape);

  float aa_mix = clamp(u_antialias, 0.0, 1.0);
  float outer_coverage = mix(hard_outer, smooth_outer, aa_mix);
  float inner_coverage = mix(hard_inner, smooth_inner, aa_mix);
  float ring_coverage = v_radii.y > 0.0 ? inner_coverage : 1.0;
  float coverage = outer_coverage * ring_coverage;
  float alpha = v_color.a * coverage;
  if (u_distance_field) {
    out_color = vec4(max(0.0, 1.0 - distance_to_shape / v_radii.x), 0.0, 0.0, outer_coverage);
    return;
  }

  if (alpha <= 0.0) {
    discard;
  }

  out_color = vec4(v_color.rgb, alpha);
}
`;

  var WEBGL_SPRITE_VERTEX_SHADER = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_uv;
layout(location = 2) in vec4 a_color;

uniform vec2 u_viewport;

out vec2 v_uv;
out vec4 v_color;

void main() {
  vec2 safe_viewport = max(u_viewport, vec2(1.0));
  vec2 clip = vec2(
    a_position.x / safe_viewport.x * 2.0 - 1.0,
    1.0 - a_position.y / safe_viewport.y * 2.0
  );
  gl_Position = vec4(clip, 0.0, 1.0);
  v_uv = a_uv;
  v_color = a_color;
}
`;

  var WEBGL_SPRITE_FRAGMENT_SHADER = /* glsl */ `#version 300 es
precision highp float;

uniform sampler2D u_texture;
uniform bool u_slider;
uniform vec4 u_slider_border;
uniform vec4 u_slider_track;

in vec2 v_uv;
in vec4 v_color;
out vec4 out_color;

void main() {
  vec4 sampled = texture(u_texture, v_uv);
  if (u_slider) {
    float p = sampled.r;
    vec4 shade;
    if (p <= 0.078125) shade = vec4(0.0, 0.0, 0.0, 0.25 * p / 0.078125);
    else if (p <= 0.1875) shade = u_slider_border;
    else {
      vec3 outer = u_slider_track.rgb / 1.1;
      vec3 inner = min(vec3(1.0), u_slider_track.rgb * 1.125 + vec3(0.25));
      float t = clamp((p - 0.1875) / 0.8125, 0.0, 1.0);
      // LegacyUtils.InterpolateNonLinear interpolates directly in sRGB.
      vec3 rgb = mix(outer, inner, t);
      shade = vec4(rgb, 0.7);
    }
    float alpha = shade.a * sampled.a * v_color.a;
    out_color = vec4(shade.rgb * alpha, alpha);
    return;
  }
  // Skin textures are uploaded premultiplied. Apply opacity to RGB as well.
  vec4 result = vec4(
    sampled.rgb * v_color.rgb * v_color.a,
    sampled.a * v_color.a
  );
  if (result.a <= 0.0) {
    discard;
  }
  out_color = result;
}
`;

  var WEBGPU_SPRITE_SHADER = /* wgsl */ `
struct Globals {
  viewport: vec2<f32>,
  antialias: f32,
  _padding: f32,
};

@group(0) @binding(0) var<uniform> globals: Globals;
@group(1) @binding(0) var skin_sampler: sampler;
@group(1) @binding(1) var skin_texture: texture_2d<f32>;

struct VertexInput {
  @location(0) position: vec2<f32>,
  @location(1) uv: vec2<f32>,
  @location(2) color: vec4<f32>,
};

struct VertexOutput {
  @builtin(position) position: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) color: vec4<f32>,
};

@vertex
fn vertex_main(input: VertexInput) -> VertexOutput {
  var output: VertexOutput;
  let safe_viewport = max(globals.viewport, vec2<f32>(1.0));
  let clip = vec2<f32>(
    input.position.x / safe_viewport.x * 2.0 - 1.0,
    1.0 - input.position.y / safe_viewport.y * 2.0
  );
  output.position = vec4<f32>(clip, 0.0, 1.0);
  output.uv = input.uv;
  output.color = input.color;
  return output;
}

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4<f32> {
  let sampled = textureSample(skin_texture, skin_sampler, input.uv);
  let result = vec4<f32>(
    sampled.rgb * input.color.rgb * input.color.a,
    sampled.a * input.color.a
  );
  if (result.a <= 0.0) {
    discard;
  }
  return result;
}
`;

  function finiteNumber(value, fallback) {
    var number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function positiveNumber(value, fallback) {
    var number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : fallback;
  }

  function errorMessage(error) {
    if (!error) {
      return 'Unknown GPU initialization error';
    }
    if (typeof error === 'string') {
      return error;
    }
    return error.message || String(error);
  }

  function normalizePreference(preference) {
    var normalized = String(preference == null ? 'webgpu' : preference).toLowerCase();
    return normalized === 'webgl' || normalized === 'webgl2' ? 'webgl' : 'webgpu';
  }

  function makeCanvasState(canvas, options) {
    var clientWidth = positiveNumber(canvas.clientWidth, positiveNumber(canvas.width, 1));
    var clientHeight = positiveNumber(canvas.clientHeight, positiveNumber(canvas.height, 1));
    var inferredDpr = canvas.width > 0 ? canvas.width / clientWidth : 0;
    var defaultDpr = positiveNumber(
      inferredDpr,
      positiveNumber(global.devicePixelRatio, 1)
    );

    var state = {
      canvas: canvas,
      cssWidth: clientWidth,
      cssHeight: clientHeight,
      dpr: defaultDpr,
      maxDpr: positiveNumber(options.maxDpr, Infinity),
      destroyed: false
    };

    state.resize = function resize(cssWidth, cssHeight, dpr) {
      if (state.destroyed) {
        return false;
      }

      var width = positiveNumber(cssWidth, state.cssWidth);
      var height = positiveNumber(cssHeight, state.cssHeight);
      var pixelRatio = Math.min(
        positiveNumber(dpr, positiveNumber(global.devicePixelRatio, state.dpr || 1)),
        state.maxDpr
      );
      var backingWidth = Math.max(1, Math.round(width * pixelRatio));
      var backingHeight = Math.max(1, Math.round(height * pixelRatio));

      state.cssWidth = width;
      state.cssHeight = height;
      state.dpr = pixelRatio;

      if (canvas.width !== backingWidth) {
        canvas.width = backingWidth;
      }
      if (canvas.height !== backingHeight) {
        canvas.height = backingHeight;
      }
      if (canvas.style) {
        canvas.style.width = width + 'px';
        canvas.style.height = height + 'px';
      }

      return true;
    };

    return state;
  }

  function normalizedColor(value) {
    var source = Array.isArray(value) || ArrayBuffer.isView(value) ? value : [];
    var red = finiteNumber(source[0], 1);
    var green = finiteNumber(source[1], 1);
    var blue = finiteNumber(source[2], 1);
    var alpha = finiteNumber(source[3], 1);
    var rgbScale = Math.max(red, green, blue) > 1 ? 1 / 255 : 1;
    var alphaScale = alpha > 1 ? 1 / 255 : 1;

    return [
      Math.min(1, Math.max(0, red * rgbScale)),
      Math.min(1, Math.max(0, green * rgbScale)),
      Math.min(1, Math.max(0, blue * rgbScale)),
      Math.min(1, Math.max(0, alpha * alphaScale))
    ];
  }

  function sceneTransform(scene, state) {
    var safeScene = scene && typeof scene === 'object' ? scene : {};
    var view = safeScene.view && typeof safeScene.view === 'object' ? safeScene.view : {};
    var viewportWidth = positiveNumber(view.width, state.cssWidth);
    var viewportHeight = positiveNumber(view.height, state.cssHeight);
    var defaultScale = Math.min(
      viewportWidth / PLAYFIELD_WIDTH,
      viewportHeight / PLAYFIELD_HEIGHT
    );
    var scale = positiveNumber(view.scale, defaultScale);
    var offsetX = finiteNumber(view.x, (viewportWidth - PLAYFIELD_WIDTH * scale) * 0.5);
    var offsetY = finiteNumber(view.y, (viewportHeight - PLAYFIELD_HEIGHT * scale) * 0.5);
    var pixelScaleX = state.canvas.width / viewportWidth;
    var pixelScaleY = state.canvas.height / viewportHeight;
    var radiusScale = scale * (pixelScaleX + pixelScaleY) * 0.5;
    return {
      viewportWidth: viewportWidth,
      viewportHeight: viewportHeight,
      scale: scale,
      offsetX: offsetX,
      offsetY: offsetY,
      pixelScaleX: pixelScaleX,
      pixelScaleY: pixelScaleY,
      radiusScale: radiusScale
    };
  }

  function buildGeometry(scene, state, selectedPrimitives) {
    var safeScene = scene && typeof scene === 'object' ? scene : {};
    var transform = sceneTransform(safeScene, state);
    var scale = transform.scale;
    var offsetX = transform.offsetX;
    var offsetY = transform.offsetY;
    var pixelScaleX = transform.pixelScaleX;
    var pixelScaleY = transform.pixelScaleY;
    var radiusScale = transform.radiusScale;
    var primitives = Array.isArray(selectedPrimitives)
      ? selectedPrimitives
      : (Array.isArray(safeScene.primitives) ? safeScene.primitives : []);
    var drawable = [];
    var i;

    for (i = 0; i < primitives.length; i += 1) {
      var primitive = primitives[i];
      if (!primitive || typeof primitive !== 'object') {
        continue;
      }
      if (primitive.type === 'sprite') {
        continue;
      }

      var isBox = primitive.type === 'box';
      var radius = isBox ? 0 : positiveNumber(primitive.radius, 0) * radiusScale;
      var color = normalizedColor(primitive.color);
      if ((!isBox && !(radius > 0)) || color[3] <= 0) {
        continue;
      }

      var x1 = (finiteNumber(primitive.x1, 0) * scale + offsetX) * pixelScaleX;
      var y1 = (finiteNumber(primitive.y1, 0) * scale + offsetY) * pixelScaleY;
      var x2 = (finiteNumber(primitive.x2, finiteNumber(primitive.x1, 0)) * scale + offsetX) * pixelScaleX;
      var y2 = (finiteNumber(primitive.y2, finiteNumber(primitive.y1, 0)) * scale + offsetY) * pixelScaleY;
      if (isBox && (x1 === x2 || y1 === y2)) continue;
      var innerRadius = isBox ? -1 : Math.min(
        radius,
        Math.max(0, finiteNumber(primitive.innerRadius, 0) * radiusScale)
      );
      var padding = radius + (safeScene.antialias === false ? 1 : 2);

      drawable.push({
        left: Math.min(x1, x2) - padding,
        top: Math.min(y1, y2) - padding,
        right: Math.max(x1, x2) + padding,
        bottom: Math.max(y1, y2) + padding,
        x1: x1,
        y1: y1,
        x2: x2,
        y2: y2,
        radius: radius,
        innerRadius: innerRadius,
        color: color
      });
    }

    var vertices = new Float32Array(drawable.length * 6 * FLOATS_PER_VERTEX);
    var cursor = 0;

    function writeVertex(x, y, item) {
      vertices[cursor] = x;
      vertices[cursor + 1] = y;
      vertices[cursor + 2] = item.x1;
      vertices[cursor + 3] = item.y1;
      vertices[cursor + 4] = item.x2;
      vertices[cursor + 5] = item.y2;
      vertices[cursor + 6] = item.radius;
      vertices[cursor + 7] = item.innerRadius;
      vertices[cursor + 8] = item.color[0];
      vertices[cursor + 9] = item.color[1];
      vertices[cursor + 10] = item.color[2];
      vertices[cursor + 11] = item.color[3];
      cursor += FLOATS_PER_VERTEX;
    }

    for (i = 0; i < drawable.length; i += 1) {
      var item = drawable[i];

      // Two clockwise triangles. Their submission order follows scene.primitives.
      writeVertex(item.left, item.top, item);
      writeVertex(item.left, item.bottom, item);
      writeVertex(item.right, item.top, item);
      writeVertex(item.right, item.top, item);
      writeVertex(item.left, item.bottom, item);
      writeVertex(item.right, item.bottom, item);
    }

    return {
      vertices: vertices,
      antialias: safeScene.antialias === false ? 0 : 1
    };
  }

  function growFrameBuffer(buffer, length) {
    if (buffer.length >= length) return buffer;
    var capacity = Math.max(1024, buffer.length);
    while (capacity < length) capacity *= 2;
    return new Float32Array(capacity);
  }

  function resolveSpriteImage(scene, primitive) {
    var image = primitive.image;
    if (typeof image === 'string') {
      var images = scene && scene.images;
      image = images && typeof images === 'object' ? images[image] : null;
    }
    return image || null;
  }

  function imageDimensions(image) {
    if (!image) {
      return null;
    }
    var width = positiveNumber(image.naturalWidth, positiveNumber(image.videoWidth, image.width));
    var height = positiveNumber(image.naturalHeight, positiveNumber(image.videoHeight, image.height));
    if (!(width > 0) || !(height > 0)) {
      return null;
    }
    if (typeof image.complete === 'boolean' && !image.complete && !image.videoWidth) {
      return null;
    }
    return { width: width, height: height };
  }

  function buildSpriteGeometry(scene, state, primitive) {
    var image = resolveSpriteImage(scene, primitive);
    var dimensions = imageDimensions(image);
    if (!dimensions) {
      return null;
    }

    var transform = sceneTransform(scene, state);
    var assetScale = positiveNumber(primitive.assetScale, 1);
    var width = positiveNumber(primitive.width, dimensions.width / assetScale);
    var height = positiveNumber(primitive.height, dimensions.height / assetScale);
    var anchorX = finiteNumber(primitive.anchorX, 0.5);
    var anchorY = finiteNumber(primitive.anchorY, 0.5);
    var rotation = finiteNumber(primitive.rotation, 0);
    var cosine = Math.cos(rotation);
    var sine = Math.sin(rotation);
    var centerX = finiteNumber(primitive.x, finiteNumber(primitive.x1, 0));
    var centerY = finiteNumber(primitive.y, finiteNumber(primitive.y1, 0));
    var color = normalizedColor(primitive.color);
    color[3] *= Math.min(1, Math.max(0, finiteNumber(primitive.opacity, 1)));
    if (color[3] <= 0) {
      return null;
    }

    var local = [
      [-anchorX * width, -anchorY * height],
      [-anchorX * width, (1 - anchorY) * height],
      [(1 - anchorX) * width, -anchorY * height],
      [(1 - anchorX) * width, (1 - anchorY) * height]
    ];
    var positions = local.map(function (point) {
      var logicalX = centerX + point[0] * cosine - point[1] * sine;
      var logicalY = centerY + point[0] * sine + point[1] * cosine;
      return [
        (logicalX * transform.scale + transform.offsetX) * transform.pixelScaleX,
        (logicalY * transform.scale + transform.offsetY) * transform.pixelScaleY
      ];
    });

    var u0 = finiteNumber(primitive.u0, 0);
    var v0 = finiteNumber(primitive.v0, 0);
    var u1 = finiteNumber(primitive.u1, 1);
    var v1 = finiteNumber(primitive.v1, 1);
    if (primitive.flipX) {
      var swapU = u0;
      u0 = u1;
      u1 = swapU;
    }
    if (primitive.flipY) {
      var swapV = v0;
      v0 = v1;
      v1 = swapV;
    }
    var uv = [[u0, v0], [u0, v1], [u1, v0], [u1, v1]];
    var indices = [0, 1, 2, 2, 1, 3];
    var vertices = new Float32Array(6 * SPRITE_FLOATS_PER_VERTEX);
    var cursor = 0;
    for (var i = 0; i < indices.length; i += 1) {
      var index = indices[i];
      vertices[cursor] = positions[index][0];
      vertices[cursor + 1] = positions[index][1];
      vertices[cursor + 2] = uv[index][0];
      vertices[cursor + 3] = uv[index][1];
      vertices[cursor + 4] = color[0];
      vertices[cursor + 5] = color[1];
      vertices[cursor + 6] = color[2];
      vertices[cursor + 7] = color[3];
      cursor += SPRITE_FLOATS_PER_VERTEX;
    }

    return { image: image, vertices: vertices, additive: Boolean(primitive.additive) };
  }

  function buildSliderSprite(command, state, flipY) {
      var p = command.path, t = sceneTransform(command.scene,state), canvas = state.canvas;
      var xs = p.points.map(function(p){return p.x;}), ys = p.points.map(function(p){return p.y;});
      var left = Math.min.apply(Math,xs)-p.radius-2/t.scale, top = Math.min.apply(Math,ys)-p.radius-2/t.scale;
      var right = Math.max.apply(Math,xs)+p.radius+2/t.scale, bottom = Math.max.apply(Math,ys)+p.radius+2/t.scale;
      return buildSpriteGeometry(command.scene,state,{type:'sprite',image:{width:canvas.width,height:canvas.height},
        x:left,y:top,width:right-left,height:bottom-top,anchorX:0,anchorY:0,color:[1,1,1,1],opacity:p.opacity,
        u0:(left*t.scale+t.offsetX)/t.viewportWidth,u1:(right*t.scale+t.offsetX)/t.viewportWidth,
        v0:flipY ? 1-(top*t.scale+t.offsetY)/t.viewportHeight : (top*t.scale+t.offsetY)/t.viewportHeight,
        v1:flipY ? 1-(bottom*t.scale+t.offsetY)/t.viewportHeight : (bottom*t.scale+t.offsetY)/t.viewportHeight});
    }

  function buildCommands(scene, state) {
    var safeScene = scene && typeof scene === 'object' ? scene : {};
    var primitives = Array.isArray(safeScene.primitives) ? safeScene.primitives : [];
    var commands = [];
    var sdfRun = [];

    function flushSdf() {
      if (sdfRun.length === 0) {
        return;
      }
      var geometry = buildGeometry(safeScene, state, sdfRun);
      if (geometry.vertices.length > 0) {
        commands.push({ kind: 'sdf', geometry: geometry });
      }
      sdfRun = [];
    }

    for (var i = 0; i < primitives.length; i += 1) {
      var primitive = primitives[i];
      if (primitive && primitive.type === 'slider-path') {
        flushSdf();
        var parts = [];
        for (var k = 1; k < primitive.points.length; k++) {
          var a = primitive.points[k - 1], b = primitive.points[k];
          parts.push({ x1:a.x, y1:a.y, x2:b.x, y2:b.y, radius:primitive.radius, color:[1,1,1,1] });
        }
        commands.push({kind:'slider', geometry:buildGeometry(safeScene,state,parts),
          path:primitive, scene:safeScene});
      } else if (primitive && primitive.type === 'sprite') {
        flushSdf();
        var sprite = buildSpriteGeometry(safeScene, state, primitive);
        if (sprite) {
          commands.push({ kind: 'sprite', sprite: sprite });
        }
      } else {
        sdfRun.push(primitive);
      }
    }
    flushSdf();

    return {
      commands: commands,
      antialias: safeScene.antialias === false ? 0 : 1
    };
  }

  function compileWebGLShader(gl, type, source) {
    var shader = gl.createShader(type);
    if (!shader) {
      throw new Error('WebGL2 could not allocate a shader');
    }

    gl.shaderSource(shader, source);
    gl.compileShader(shader);

    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      var log = gl.getShaderInfoLog(shader) || 'Unknown shader compilation error';
      gl.deleteShader(shader);
      throw new Error(log);
    }

    return shader;
  }

  function createWebGLResources(gl) {
    var vertexShader = compileWebGLShader(gl, gl.VERTEX_SHADER, WEBGL_VERTEX_SHADER);
    var fragmentShader;
    var program;

    try {
      fragmentShader = compileWebGLShader(gl, gl.FRAGMENT_SHADER, WEBGL_FRAGMENT_SHADER);
      program = gl.createProgram();
      if (!program) {
        throw new Error('WebGL2 could not allocate a program');
      }

      gl.attachShader(program, vertexShader);
      gl.attachShader(program, fragmentShader);
      gl.linkProgram(program);

      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(program) || 'Unknown WebGL2 link error');
      }
    } catch (error) {
      if (program) {
        gl.deleteProgram(program);
      }
      throw error;
    } finally {
      gl.deleteShader(vertexShader);
      if (fragmentShader) {
        gl.deleteShader(fragmentShader);
      }
    }

    var vao = gl.createVertexArray();
    var buffer = gl.createBuffer();
    if (!vao || !buffer) {
      if (vao) {
        gl.deleteVertexArray(vao);
      }
      if (buffer) {
        gl.deleteBuffer(buffer);
      }
      gl.deleteProgram(program);
      throw new Error('WebGL2 could not allocate geometry resources');
    }

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);

    var attributes = [
      { index: 0, size: 2, offset: 0 },
      { index: 1, size: 2, offset: 8 },
      { index: 2, size: 2, offset: 16 },
      { index: 3, size: 2, offset: 24 },
      { index: 4, size: 4, offset: 32 }
    ];

    for (var i = 0; i < attributes.length; i += 1) {
      var attribute = attributes[i];
      gl.enableVertexAttribArray(attribute.index);
      gl.vertexAttribPointer(
        attribute.index,
        attribute.size,
        gl.FLOAT,
        false,
        BYTES_PER_VERTEX,
        attribute.offset
      );
    }

    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    var spriteVertexShader = compileWebGLShader(gl, gl.VERTEX_SHADER, WEBGL_SPRITE_VERTEX_SHADER);
    var spriteFragmentShader;
    var spriteProgram;
    try {
      spriteFragmentShader = compileWebGLShader(gl, gl.FRAGMENT_SHADER, WEBGL_SPRITE_FRAGMENT_SHADER);
      spriteProgram = gl.createProgram();
      if (!spriteProgram) {
        throw new Error('WebGL2 could not allocate a sprite program');
      }
      gl.attachShader(spriteProgram, spriteVertexShader);
      gl.attachShader(spriteProgram, spriteFragmentShader);
      gl.linkProgram(spriteProgram);
      if (!gl.getProgramParameter(spriteProgram, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(spriteProgram) || 'Unknown WebGL2 sprite link error');
      }
    } finally {
      gl.deleteShader(spriteVertexShader);
      if (spriteFragmentShader) {
        gl.deleteShader(spriteFragmentShader);
      }
    }

    var spriteVao = gl.createVertexArray();
    var spriteBuffer = gl.createBuffer();
    if (!spriteVao || !spriteBuffer) {
      throw new Error('WebGL2 could not allocate sprite geometry resources');
    }
    gl.bindVertexArray(spriteVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, SPRITE_BYTES_PER_VERTEX, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, SPRITE_BYTES_PER_VERTEX, 8);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, SPRITE_BYTES_PER_VERTEX, 16);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    return {
      program: program,
      vao: vao,
      buffer: buffer,
      viewportLocation: gl.getUniformLocation(program, 'u_viewport'),
      antialiasLocation: gl.getUniformLocation(program, 'u_antialias'),
      spriteProgram: spriteProgram,
      spriteVao: spriteVao,
      spriteBuffer: spriteBuffer,
      spriteViewportLocation: gl.getUniformLocation(spriteProgram, 'u_viewport'),
      spriteTextureLocation: gl.getUniformLocation(spriteProgram, 'u_texture'),
      distanceFieldLocation: gl.getUniformLocation(program, 'u_distance_field'),
      sliderLocation: gl.getUniformLocation(spriteProgram, 'u_slider'),
      sliderBorderLocation: gl.getUniformLocation(spriteProgram, 'u_slider_border'),
      sliderTrackLocation: gl.getUniformLocation(spriteProgram, 'u_slider_track')
    };
  }

  function deleteWebGLResources(gl, resources) {
    if (!resources) {
      return;
    }
    if (resources.buffer) {
      gl.deleteBuffer(resources.buffer);
    }
    if (resources.vao) {
      gl.deleteVertexArray(resources.vao);
    }
    if (resources.program) {
      gl.deleteProgram(resources.program);
    }
    if (resources.spriteBuffer) {
      gl.deleteBuffer(resources.spriteBuffer);
    }
    if (resources.spriteVao) {
      gl.deleteVertexArray(resources.spriteVao);
    }
    if (resources.spriteProgram) {
      gl.deleteProgram(resources.spriteProgram);
    }
  }

  function createWebGLRenderer(canvas, state, options) {
    var contextOptions = {
      alpha: true,
      antialias: options.antialias !== false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: options.preserveDrawingBuffer === true,
      powerPreference: options.powerPreference || 'high-performance'
    };
    var gl = canvas.getContext('webgl2', contextOptions);
    if (!gl) {
      throw new Error('WebGL2 is unavailable');
    }

    var resources = createWebGLResources(gl);
    var contextLost = false;
    var textureCache = new WeakMap();
    var textures = new Set();
    var activeImages = null;
    var sdfUpload = new Float32Array(0), spriteUpload = new Float32Array(0);
    var sdfStorageBytes = 0, spriteStorageBytes = 0;

    var distanceTexture = null, distanceFramebuffer = null, distanceWidth = 0, distanceHeight = 0;
    function ensureDistanceTarget() {
      if (distanceTexture && distanceWidth === canvas.width && distanceHeight === canvas.height) return;
      if (distanceTexture) gl.deleteTexture(distanceTexture);
      if (distanceFramebuffer) gl.deleteFramebuffer(distanceFramebuffer);
      distanceWidth = canvas.width; distanceHeight = canvas.height;
      distanceTexture = gl.createTexture(); distanceFramebuffer = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, distanceTexture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,canvas.width,canvas.height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, distanceFramebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,distanceTexture,0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Slider distance target unavailable');
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    function textureFor(image) {
      var cached = textureCache.get(image);
      if (cached) {
        return cached;
      }
      var texture = gl.createTexture();
      if (!texture) {
        return null;
      }
      try {
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          image
        );
        gl.bindTexture(gl.TEXTURE_2D, null);
      } catch (error) {
        gl.deleteTexture(texture);
        return null;
      }
      textureCache.set(image, texture);
      textures.add(texture);
      return texture;
    }

    function onContextLost(event) {
      contextLost = true;
      if (event && typeof event.preventDefault === 'function') {
        event.preventDefault();
      }
      if (typeof options.onContextLost === 'function') {
        options.onContextLost(event);
      }
    }

    function onContextRestored() {
      if (state.destroyed) {
        return;
      }
      try {
        resources = createWebGLResources(gl);
        textureCache = new WeakMap();
        textures = new Set();
        // Context loss invalidates framebuffer/texture handles as well as programs.
        distanceTexture = null; distanceFramebuffer = null; distanceWidth = 0; distanceHeight = 0;
        activeImages = null;
        sdfStorageBytes = spriteStorageBytes = 0;
        contextLost = false;
        if (typeof options.onContextRestored === 'function') {
          options.onContextRestored();
        }
      } catch (error) {
        contextLost = true;
        if (typeof options.onContextLost === 'function') {
          options.onContextLost(error);
        }
      }
    }

    if (typeof canvas.addEventListener === 'function') {
      canvas.addEventListener('webglcontextlost', onContextLost, false);
      canvas.addEventListener('webglcontextrestored', onContextRestored, false);
    }

    return {
      resize: state.resize,

      render: function render(scene) {
        if (state.destroyed || contextLost || (gl.isContextLost && gl.isContextLost())) {
          return false;
        }

        if (scene.images !== activeImages) {
          textures.forEach(function(texture) { gl.deleteTexture(texture); });
          textures.clear(); textureCache = new WeakMap(); activeImages = scene.images;
        }
        var frame = buildCommands(scene, state);

        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
        gl.enable(gl.BLEND);
        gl.blendEquationSeparate(gl.FUNC_ADD, gl.FUNC_ADD);
        gl.blendFuncSeparate(
          gl.SRC_ALPHA,
          gl.ONE_MINUS_SRC_ALPHA,
          gl.ONE,
          gl.ONE_MINUS_SRC_ALPHA
        );
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);

        if (frame.commands.length === 0) {
          return true;
        }

        // Upload ordered geometry once per frame, not once for every fruit/layer.
        // Repeated bufferData calls orphan driver buffers at high refresh rates.
        var sdfCount = 0, spriteCount = 0;
        frame.commands.forEach(function(command) {
          if (command.kind === 'sdf' || command.kind === 'slider') {
            command.firstVertex = sdfCount / FLOATS_PER_VERTEX;
            sdfCount += command.geometry.vertices.length;
            if (command.kind === 'slider') {
              command.sprite = buildSliderSprite(command,state,true);
              command.compositeVertex = spriteCount / SPRITE_FLOATS_PER_VERTEX;
              spriteCount += command.sprite.vertices.length;
            }
          } else {
            command.firstVertex = spriteCount / SPRITE_FLOATS_PER_VERTEX;
            spriteCount += command.sprite.vertices.length;
          }
        });
        sdfUpload = growFrameBuffer(sdfUpload, sdfCount);
        spriteUpload = growFrameBuffer(spriteUpload, spriteCount);
        var sdfVertices = sdfUpload, spriteVertices = spriteUpload;
        var sdfOffset = 0, spriteOffset = 0;
        frame.commands.forEach(function(command) {
          if (command.kind === 'sdf' || command.kind === 'slider') {
            sdfVertices.set(command.geometry.vertices,sdfOffset); sdfOffset += command.geometry.vertices.length;
          }
          if (command.kind === 'sprite' || command.kind === 'slider') {
            spriteVertices.set(command.sprite.vertices,spriteOffset); spriteOffset += command.sprite.vertices.length;
          }
        });
        if (sdfCount) {
          gl.bindBuffer(gl.ARRAY_BUFFER,resources.buffer);
          if (sdfStorageBytes < sdfUpload.byteLength) { sdfStorageBytes = sdfUpload.byteLength; gl.bufferData(gl.ARRAY_BUFFER,sdfStorageBytes,gl.DYNAMIC_DRAW); }
          gl.bufferSubData(gl.ARRAY_BUFFER,0,sdfVertices.subarray(0,sdfCount));
        }
        if (spriteCount) {
          gl.bindBuffer(gl.ARRAY_BUFFER,resources.spriteBuffer);
          if (spriteStorageBytes < spriteUpload.byteLength) { spriteStorageBytes = spriteUpload.byteLength; gl.bufferData(gl.ARRAY_BUFFER,spriteStorageBytes,gl.DYNAMIC_DRAW); }
          gl.bufferSubData(gl.ARRAY_BUFFER,0,spriteVertices.subarray(0,spriteCount));
        }

        for (var i = 0; i < frame.commands.length; i += 1) {
          var command = frame.commands[i];
          if (command.kind === 'slider') {
            ensureDistanceTarget();
            gl.bindFramebuffer(gl.FRAMEBUFFER,distanceFramebuffer);
            gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT);
            gl.blendEquationSeparate(gl.MAX,gl.MAX);
            gl.blendFuncSeparate(gl.ONE,gl.ONE,gl.ONE,gl.ONE);
            gl.useProgram(resources.program);
            gl.uniform2f(resources.viewportLocation,canvas.width,canvas.height);
            gl.uniform1f(resources.antialiasLocation,frame.antialias);
            gl.uniform1i(resources.distanceFieldLocation,1);
            gl.bindVertexArray(resources.vao);gl.bindBuffer(gl.ARRAY_BUFFER,resources.buffer);
            gl.drawArrays(gl.TRIANGLES,command.firstVertex,command.geometry.vertices.length/FLOATS_PER_VERTEX);
            gl.uniform1i(resources.distanceFieldLocation,0);
            gl.bindFramebuffer(gl.FRAMEBUFFER,null);
            gl.blendEquationSeparate(gl.FUNC_ADD,gl.FUNC_ADD);
            gl.blendFuncSeparate(gl.ONE,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
            gl.useProgram(resources.spriteProgram);
            gl.uniform2f(resources.spriteViewportLocation,canvas.width,canvas.height);
            gl.uniform1i(resources.spriteTextureLocation,0);gl.uniform1i(resources.sliderLocation,1);
            gl.uniform4fv(resources.sliderBorderLocation,normalizedColor(command.path.border));
            gl.uniform4fv(resources.sliderTrackLocation,normalizedColor(command.path.track));
            gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,distanceTexture);
            gl.bindVertexArray(resources.spriteVao);gl.bindBuffer(gl.ARRAY_BUFFER,resources.spriteBuffer);
            gl.drawArrays(gl.TRIANGLES,command.compositeVertex,6);gl.uniform1i(resources.sliderLocation,0);
          } else if (command.kind === 'sdf') {
            var geometry = command.geometry;
            gl.blendFuncSeparate(
              gl.SRC_ALPHA,
              gl.ONE_MINUS_SRC_ALPHA,
              gl.ONE,
              gl.ONE_MINUS_SRC_ALPHA
            );
            gl.useProgram(resources.program);
            gl.uniform2f(resources.viewportLocation, canvas.width, canvas.height);
            gl.uniform1f(resources.antialiasLocation, geometry.antialias);
            gl.bindVertexArray(resources.vao);
            gl.bindBuffer(gl.ARRAY_BUFFER, resources.buffer);
            gl.drawArrays(gl.TRIANGLES, command.firstVertex, geometry.vertices.length / FLOATS_PER_VERTEX);
          } else {
            var texture = textureFor(command.sprite.image);
            if (!texture) {
              continue;
            }
            gl.blendFuncSeparate(
              gl.ONE,
              command.sprite.additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA,
              gl.ONE,
              gl.ONE_MINUS_SRC_ALPHA
            );
            gl.useProgram(resources.spriteProgram);
            gl.uniform2f(resources.spriteViewportLocation, canvas.width, canvas.height);
            gl.uniform1i(resources.spriteTextureLocation, 0);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.bindVertexArray(resources.spriteVao);
            gl.bindBuffer(gl.ARRAY_BUFFER, resources.spriteBuffer);
            gl.drawArrays(gl.TRIANGLES, command.firstVertex, 6);
          }
        }
        gl.bindVertexArray(null);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        gl.bindTexture(gl.TEXTURE_2D, null);

        return true;
      },

      destroy: function destroy() {
        if (state.destroyed) {
          return;
        }
        state.destroyed = true;
        if (typeof canvas.removeEventListener === 'function') {
          canvas.removeEventListener('webglcontextlost', onContextLost, false);
          canvas.removeEventListener('webglcontextrestored', onContextRestored, false);
        }
        if (!contextLost) {
          textures.forEach(function (texture) {
            gl.deleteTexture(texture);
          });
          textures.clear();
          if (distanceTexture) gl.deleteTexture(distanceTexture);
        if (distanceFramebuffer) gl.deleteFramebuffer(distanceFramebuffer);
        distanceTexture = null; distanceFramebuffer = null;
        deleteWebGLResources(gl, resources);
        }
        resources = null;
        sdfUpload = spriteUpload = null;
      }
    };
  }

  async function createWebGPURenderer(canvas, state, options) {
    if (!global.navigator || !global.navigator.gpu) {
      throw new Error('WebGPU is unavailable');
    }

    // Let the browser select its adapter; Windows ignores powerPreference.
    var adapterOptions = {};
    if (typeof options.forceFallbackAdapter === 'boolean') {
      adapterOptions.forceFallbackAdapter = options.forceFallbackAdapter;
    }

    var adapter = await global.navigator.gpu.requestAdapter(adapterOptions);
    if (!adapter) {
      throw new Error('WebGPU could not acquire an adapter');
    }

    var device = await adapter.requestDevice(options.deviceDescriptor || {});
    var shaderModule = device.createShaderModule({
      label: 'VIP osu capsule SDF shader',
      code: WEBGPU_SHADER
    });
    var spriteShaderModule = device.createShaderModule({
      label: 'VIP osu skin sprite shader',
      code: WEBGPU_SPRITE_SHADER
    });

    if (typeof shaderModule.getCompilationInfo === 'function') {
      var shaderInfos = await Promise.all([
        shaderModule.getCompilationInfo(),
        spriteShaderModule.getCompilationInfo()
      ]);
      var shaderErrors = [];
      shaderInfos.forEach(function (compilationInfo) {
        shaderErrors = shaderErrors.concat(compilationInfo.messages.filter(function (message) {
          return message.type === 'error';
        }));
      });
      if (shaderErrors.length > 0) {
        throw new Error(shaderErrors.map(function (message) {
          return message.message;
        }).join('\n'));
      }
    }

    var format = global.navigator.gpu.getPreferredCanvasFormat();
    var pipelineDescriptor = {
      label: 'VIP osu capsule pipeline',
      layout: 'auto',
      vertex: {
        module: shaderModule,
        entryPoint: 'vertex_main',
        buffers: [{
          arrayStride: BYTES_PER_VERTEX,
          stepMode: 'vertex',
          attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x2' },
            { shaderLocation: 1, offset: 8, format: 'float32x2' },
            { shaderLocation: 2, offset: 16, format: 'float32x2' },
            { shaderLocation: 3, offset: 24, format: 'float32x2' },
            { shaderLocation: 4, offset: 32, format: 'float32x4' }
          ]
        }]
      },
      fragment: {
        module: shaderModule,
        entryPoint: 'fragment_main',
        targets: [{
          format: format,
          blend: {
            color: {
              operation: 'add',
              srcFactor: 'src-alpha',
              dstFactor: 'one-minus-src-alpha'
            },
            alpha: {
              operation: 'add',
              srcFactor: 'one',
              dstFactor: 'one-minus-src-alpha'
            }
          }
        }]
      },
      primitive: {
        topology: 'triangle-list',
        cullMode: 'none'
      }
    };

    // Auto-generated bind-group layouts are exclusive to their pipeline and
    // cannot be reused to build the additive pipeline. Both sprite pipelines
    // use one explicit layout so the same globals/texture groups are valid.
    var shaderStages = global.GPUShaderStage || { VERTEX: 1, FRAGMENT: 2 };
    var spriteGlobalsLayout = device.createBindGroupLayout({
      label: 'VIP osu shared sprite globals layout',
      entries: [{ binding: 0, visibility: shaderStages.VERTEX | shaderStages.FRAGMENT, buffer: { type: 'uniform' } }]
    });
    var spriteTextureLayout = device.createBindGroupLayout({
      label: 'VIP osu shared sprite texture layout',
      entries: [
        { binding: 0, visibility: shaderStages.FRAGMENT, sampler: { type: 'filtering' } },
        { binding: 1, visibility: shaderStages.FRAGMENT, texture: { sampleType: 'float', viewDimension: '2d' } }
      ]
    });
    var spritePipelineLayout = device.createPipelineLayout({
      label: 'VIP osu shared sprite pipeline layout',
      bindGroupLayouts: [spriteGlobalsLayout, spriteTextureLayout]
    });

    var pipeline;
    var spritePipeline;
    if (typeof device.createRenderPipelineAsync === 'function') {
      var pipelines = await Promise.all([
        device.createRenderPipelineAsync(pipelineDescriptor),
        device.createRenderPipelineAsync({
          label: 'VIP osu skin sprite pipeline',
          layout: spritePipelineLayout,
          vertex: {
            module: spriteShaderModule,
            entryPoint: 'vertex_main',
            buffers: [{
              arrayStride: SPRITE_BYTES_PER_VERTEX,
              stepMode: 'vertex',
              attributes: [
                { shaderLocation: 0, offset: 0, format: 'float32x2' },
                { shaderLocation: 1, offset: 8, format: 'float32x2' },
                { shaderLocation: 2, offset: 16, format: 'float32x4' }
              ]
            }]
          },
          fragment: {
            module: spriteShaderModule,
            entryPoint: 'fragment_main',
            targets: [{
              format: format,
              blend: {
                color: {
                  operation: 'add',
                  srcFactor: 'one',
                  dstFactor: 'one-minus-src-alpha'
                },
                alpha: {
                  operation: 'add',
                  srcFactor: 'one',
                  dstFactor: 'one-minus-src-alpha'
                }
              }
            }]
          },
          primitive: { topology: 'triangle-list', cullMode: 'none' }
        })
      ]);
      pipeline = pipelines[0];
      spritePipeline = pipelines[1];
    } else {
      device.pushErrorScope('validation');
      pipeline = device.createRenderPipeline(pipelineDescriptor);
      spritePipeline = device.createRenderPipeline({
        label: 'VIP osu skin sprite pipeline',
          layout: spritePipelineLayout,
        vertex: {
          module: spriteShaderModule,
          entryPoint: 'vertex_main',
          buffers: [{
            arrayStride: SPRITE_BYTES_PER_VERTEX,
            stepMode: 'vertex',
            attributes: [
              { shaderLocation: 0, offset: 0, format: 'float32x2' },
              { shaderLocation: 1, offset: 8, format: 'float32x2' },
              { shaderLocation: 2, offset: 16, format: 'float32x4' }
            ]
          }]
        },
        fragment: {
          module: spriteShaderModule,
          entryPoint: 'fragment_main',
          targets: [{
            format: format,
            blend: {
              color: { operation: 'add', srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
              alpha: { operation: 'add', srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }
            }
          }]
        },
        primitive: { topology: 'triangle-list', cullMode: 'none' }
      });
      var validationError = await device.popErrorScope();
      if (validationError) {
        throw validationError;
      }
    }

    var usage = global.GPUBufferUsage || {
      COPY_DST: 0x0008,
      VERTEX: 0x0020,
      UNIFORM: 0x0040
    };
    var uniformBuffer = device.createBuffer({
      label: 'VIP osu renderer globals',
      size: 16,
      usage: usage.UNIFORM | usage.COPY_DST
    });
    var bindGroup = device.createBindGroup({
      label: 'VIP osu renderer globals bind group',
      layout: pipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: uniformBuffer } }]
    });
    var spriteGlobalsBindGroup = device.createBindGroup({
      label: 'VIP osu sprite globals bind group',
      layout: spritePipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: uniformBuffer } }]
    });
    var spriteSampler = device.createSampler({
      label: 'VIP osu skin sampler',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear'
    });

    var distanceModule = device.createShaderModule({code:WEBGPU_SHADER.replace('return vec4<f32>(input.color.rgb, alpha);','return vec4<f32>(max(0.0, 1.0 - distance_to_shape / input.radii.x), 0.0, 0.0, outer_coverage);')});
    var distanceDesc = Object.assign({},pipelineDescriptor,{label:'Legacy slider union field',
      vertex:Object.assign({},pipelineDescriptor.vertex,{module:distanceModule}),
      fragment:{module:distanceModule,entryPoint:'fragment_main',targets:[{format:'rgba8unorm',blend:{color:{operation:'max',srcFactor:'one',dstFactor:'one'},alpha:{operation:'max',srcFactor:'one',dstFactor:'one'}}}]}});
    var shadeCode = WEBGPU_SPRITE_SHADER.replace('@group(1) @binding(0)',
      'struct SliderColours { border:vec4<f32>, track:vec4<f32> };\n@group(2) @binding(0) var<uniform> slider:SliderColours;\n@group(1) @binding(0)')
      .replace(/let result = vec4<f32>\([\s\S]*?\);/,         'let p = sampled.r; var shade:vec4<f32>; if (p <= 0.078125) {shade=vec4<f32>(0.0,0.0,0.0,0.25*p/0.078125);} else if (p<=0.1875) {shade=slider.border;} else {let outer=slider.track.rgb/1.1;let inner=min(vec3<f32>(1.0),slider.track.rgb*1.125+vec3<f32>(0.25));let t=clamp((p-0.1875)/0.8125,0.0,1.0);let rgb=mix(outer,inner,t);shade=vec4<f32>(rgb,0.7);}let opacity=shade.a*sampled.a*input.color.a;let result=vec4<f32>(shade.rgb*opacity,opacity);');
    var shadeModule=device.createShaderModule({code:shadeCode});
    var shadeDesc={label:'Legacy slider radial gradient',layout:'auto',vertex:{module:shadeModule,entryPoint:'vertex_main',buffers:[{arrayStride:SPRITE_BYTES_PER_VERTEX,attributes:[{shaderLocation:0,offset:0,format:'float32x2'},{shaderLocation:1,offset:8,format:'float32x2'},{shaderLocation:2,offset:16,format:'float32x4'}]}]},fragment:{module:shadeModule,entryPoint:'fragment_main',targets:[{format:format,blend:{color:{operation:'add',srcFactor:'one',dstFactor:'one-minus-src-alpha'},alpha:{operation:'add',srcFactor:'one',dstFactor:'one-minus-src-alpha'}}}]},primitive:{topology:'triangle-list'}};
    var createPipe = d => device.createRenderPipelineAsync ? device.createRenderPipelineAsync(d) : Promise.resolve(device.createRenderPipeline(d));
    var distancePipeline=await createPipe(distanceDesc),shadePipeline=await createPipe(shadeDesc);
    var additiveSpritePipeline = await createPipe({label:'Legacy additive skin layer',
      layout:spritePipelineLayout,
      vertex:{module:spriteShaderModule,entryPoint:'vertex_main',buffers:shadeDesc.vertex.buffers},
      fragment:{module:spriteShaderModule,entryPoint:'fragment_main',targets:[{format:format,blend:{color:{operation:'add',srcFactor:'one',dstFactor:'one'},alpha:{operation:'add',srcFactor:'one',dstFactor:'one-minus-src-alpha'}}}]},
      primitive:{topology:'triangle-list'}});
    var distanceGlobals=device.createBindGroup({layout:distancePipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:uniformBuffer}}]});
    var shadeGlobals=device.createBindGroup({layout:shadePipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:uniformBuffer}}]});
    var distanceTarget=null,distanceTargetSize='',distanceSampleGroup=null;
    var sliderColourCache=new Map();
    function ensureSliderTarget(){
      var key=canvas.width+'x'+canvas.height;if(distanceTarget&&key===distanceTargetSize)return;
      if(distanceTarget)distanceTarget.destroy();distanceTargetSize=key;
      distanceTarget=device.createTexture({size:[canvas.width,canvas.height],format:'rgba8unorm',usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
      distanceSampleGroup=device.createBindGroup({layout:shadePipeline.getBindGroupLayout(1),entries:[{binding:0,resource:device.createSampler({magFilter:'nearest',minFilter:'nearest'})},{binding:1,resource:distanceTarget.createView()}]});
    }
    function sliderColours(path){
      var values=normalizedColor(path.border).concat(normalizedColor(path.track)),key=values.join(',');
      if(sliderColourCache.has(key))return sliderColourCache.get(key).group;
      var buffer=device.createBuffer({size:32,usage:usage.UNIFORM|usage.COPY_DST});device.queue.writeBuffer(buffer,0,new Float32Array(values));
      var group=device.createBindGroup({layout:shadePipeline.getBindGroupLayout(2),entries:[{binding:0,resource:{buffer:buffer}}]});sliderColourCache.set(key,{buffer,group});return group;
    }

    // The target context is acquired only after adapter, shaders and pipeline have
    // succeeded. If any of those fail, the same canvas can still fall back to WebGL2.
    var context = canvas.getContext('webgpu');
    if (!context) {
      throw new Error('Canvas WebGPU context is unavailable');
    }

    context.configure({
      device: device,
      format: format,
      alphaMode: 'premultiplied'
    });

    var vertexBuffer = null;
    var vertexBufferSize = 0;
    var spriteVertexBuffer = null;
    var spriteVertexBufferSize = 0;
    var spriteTextureCache = new WeakMap();
    var spriteTextures = new Set();
    var activeSpriteImages = null;
    var deviceLost = false;

    function ensureVertexBuffer(byteLength) {
      if (byteLength <= vertexBufferSize && vertexBuffer) {
        return;
      }

      var nextSize = 4096;
      while (nextSize < byteLength) {
        nextSize *= 2;
      }

      var nextBuffer = device.createBuffer({
        label: 'VIP osu capsule vertices',
        size: nextSize,
        usage: usage.VERTEX | usage.COPY_DST
      });
      if (vertexBuffer) {
        vertexBuffer.destroy();
      }
      vertexBuffer = nextBuffer;
      vertexBufferSize = nextSize;
    }

    function ensureSpriteVertexBuffer(byteLength) {
      if (byteLength <= spriteVertexBufferSize && spriteVertexBuffer) {
        return;
      }
      var nextSize = 1024;
      while (nextSize < byteLength) {
        nextSize *= 2;
      }
      var nextBuffer = device.createBuffer({
        label: 'VIP osu sprite vertices',
        size: nextSize,
        usage: usage.VERTEX | usage.COPY_DST
      });
      if (spriteVertexBuffer) {
        spriteVertexBuffer.destroy();
      }
      spriteVertexBuffer = nextBuffer;
      spriteVertexBufferSize = nextSize;
    }

    var textureUsage = global.GPUTextureUsage || {
      COPY_DST: 0x02,
      TEXTURE_BINDING: 0x04,
      RENDER_ATTACHMENT: 0x10
    };

    function spriteTextureFor(image) {
      var cached = spriteTextureCache.get(image);
      if (cached) {
        return cached;
      }
      var dimensions = imageDimensions(image);
      if (!dimensions) {
        return null;
      }
      var texture = null;
      try {
        texture = device.createTexture({
          label: 'VIP osu skin texture',
          size: [Math.round(dimensions.width), Math.round(dimensions.height), 1],
          format: 'rgba8unorm',
          usage: textureUsage.TEXTURE_BINDING | textureUsage.COPY_DST
            | textureUsage.RENDER_ATTACHMENT
        });
        device.queue.copyExternalImageToTexture(
          { source: image },
          { texture: texture, premultipliedAlpha: true },
          [Math.round(dimensions.width), Math.round(dimensions.height)]
        );
        var resource = {
          texture: texture,
          bindGroup: device.createBindGroup({
            label: 'VIP osu skin texture bind group',
            layout: spritePipeline.getBindGroupLayout(1),
            entries: [
              { binding: 0, resource: spriteSampler },
              { binding: 1, resource: texture.createView() }
            ]
          })
        };
        spriteTextureCache.set(image, resource);
        spriteTextures.add(texture);
        return resource;
      } catch (error) {
        if (texture) {
          texture.destroy();
        }
        return null;
      }
    }

    device.lost.then(function (info) {
      deviceLost = true;
      if (!state.destroyed && typeof options.onDeviceLost === 'function') {
        try {
          options.onDeviceLost(info);
        } catch (error) {
          // A consumer callback must not turn device loss into an unhandled rejection.
        }
      }
    }).catch(function (error) {
      deviceLost = true;
      if (!state.destroyed && typeof options.onDeviceLost === 'function') {
        try {
          options.onDeviceLost(error);
        } catch (callbackError) {
          // A consumer callback must not turn device loss into an unhandled rejection.
        }
      }
    });

    var sdfUpload = new Float32Array(0), spriteUpload = new Float32Array(0), globals = new Float32Array(4);
    return {
      resize: state.resize,

      render: function render(scene) {
        if (state.destroyed || deviceLost) {
          return false;
        }

        try {
          if (scene.images !== activeSpriteImages) {
            spriteTextures.forEach(function(texture) { texture.destroy(); });
            spriteTextures.clear(); spriteTextureCache = new WeakMap(); activeSpriteImages = scene.images;
          }
          var frame = buildCommands(scene, state);
          globals[0] = canvas.width; globals[1] = canvas.height; globals[2] = frame.antialias;
          device.queue.writeBuffer(uniformBuffer, 0, globals);

          // Pack every ordered command before opening the pass. Reusing and
          // rewriting one buffer between encoded draws would make all draws see
          // the final upload when the command buffer executes.
          var sdfFloatCount = 0;
          var spriteFloatCount = 0;
          frame.commands.forEach(function (command) {
            if (command.kind === 'sdf' || command.kind === 'slider') {
              command.firstVertex = sdfFloatCount / FLOATS_PER_VERTEX;
              sdfFloatCount += command.geometry.vertices.length;
              if(command.kind === 'slider'){command.sprite=buildSliderSprite(command,state,false);command.compositeVertex=spriteFloatCount/SPRITE_FLOATS_PER_VERTEX;spriteFloatCount+=command.sprite.vertices.length;command.colours=sliderColours(command.path);}
            } else {
              command.firstVertex = spriteFloatCount / SPRITE_FLOATS_PER_VERTEX;
              spriteFloatCount += command.sprite.vertices.length;
            }
          });
          if (sdfFloatCount > 0) {
            sdfUpload = growFrameBuffer(sdfUpload, sdfFloatCount);
            var sdfVertices = sdfUpload.subarray(0,sdfFloatCount);
            var sdfOffset = 0;
            frame.commands.forEach(function (command) {
              if (command.kind === 'sdf' || command.kind === 'slider') {
                sdfVertices.set(command.geometry.vertices, sdfOffset);
                sdfOffset += command.geometry.vertices.length;
              }
            });
            ensureVertexBuffer(sdfVertices.byteLength);
            device.queue.writeBuffer(vertexBuffer, 0, sdfVertices);
          }
          if (spriteFloatCount > 0) {
            spriteUpload = growFrameBuffer(spriteUpload, spriteFloatCount);
            var spriteVertices = spriteUpload.subarray(0,spriteFloatCount);
            var spriteOffset = 0;
            frame.commands.forEach(function (command) {
              if (command.kind === 'sprite' || command.kind === 'slider') {
                spriteVertices.set(command.sprite.vertices, spriteOffset);
                spriteOffset += command.sprite.vertices.length;
              }
            });
            ensureSpriteVertexBuffer(spriteVertices.byteLength);
            device.queue.writeBuffer(spriteVertexBuffer, 0, spriteVertices);
          }

          // External image copies must be queued before the render pass that
          // samples them. Keep the resolved resource on its ordered command.
          frame.commands.forEach(function (command) {
            if (command.kind === 'sprite') {
              command.textureResource = spriteTextureFor(command.sprite.image);
            }
          });

          var encoder = device.createCommandEncoder({ label: 'VIP osu frame encoder' });
          var targetView=context.getCurrentTexture().createView();
          var pass = encoder.beginRenderPass({
            label: 'VIP osu transparent pass',
            colorAttachments: [{
              view: targetView,
              clearValue: { r: 0, g: 0, b: 0, a: 0 },
              loadOp: 'clear',
              storeOp: 'store'
            }]
          });

          for (var i = 0; i < frame.commands.length; i += 1) {
            var command = frame.commands[i];
            if(command.kind === 'slider') {
              pass.end();ensureSliderTarget();
              var distancePass=encoder.beginRenderPass({colorAttachments:[{view:distanceTarget.createView(),clearValue:{r:0,g:0,b:0,a:0},loadOp:'clear',storeOp:'store'}]});
              distancePass.setPipeline(distancePipeline);distancePass.setBindGroup(0,distanceGlobals);distancePass.setVertexBuffer(0,vertexBuffer);
              distancePass.draw(command.geometry.vertices.length/FLOATS_PER_VERTEX,1,command.firstVertex,0);distancePass.end();
              pass=encoder.beginRenderPass({colorAttachments:[{view:targetView,loadOp:'load',storeOp:'store'}]});
              pass.setPipeline(shadePipeline);pass.setBindGroup(0,shadeGlobals);pass.setBindGroup(1,distanceSampleGroup);pass.setBindGroup(2,command.colours);pass.setVertexBuffer(0,spriteVertexBuffer);pass.draw(6,1,command.compositeVertex,0);
            } else if (command.kind === 'sdf') {
              var geometry = command.geometry;
              pass.setPipeline(pipeline);
              pass.setBindGroup(0, bindGroup);
              pass.setVertexBuffer(0, vertexBuffer);
              pass.draw(
                geometry.vertices.length / FLOATS_PER_VERTEX,
                1,
                command.firstVertex,
                0
              );
            } else {
              var textureResource = command.textureResource;
              if (!textureResource) {
                continue;
              }
              pass.setPipeline(command.sprite.additive ? additiveSpritePipeline : spritePipeline);
              pass.setBindGroup(0, spriteGlobalsBindGroup);
              pass.setBindGroup(1, textureResource.bindGroup);
              pass.setVertexBuffer(0, spriteVertexBuffer);
              pass.draw(6, 1, command.firstVertex, 0);
            }
          }
          pass.end();
          device.queue.submit([encoder.finish()]);
          return true;
        } catch (error) {
          if (typeof options.onRenderError === 'function') {
            options.onRenderError(error);
          }
          return false;
        }
      },

      destroy: function destroy() {
        if (state.destroyed) {
          return;
        }
        state.destroyed = true;
        sdfUpload = spriteUpload = globals = null;
        if (vertexBuffer) {
          vertexBuffer.destroy();
          vertexBuffer = null;
        }
        if (spriteVertexBuffer) {
          spriteVertexBuffer.destroy();
          spriteVertexBuffer = null;
        }
        spriteTextures.forEach(function (texture) {
          texture.destroy();
        });
        spriteTextures.clear();
        if(distanceTarget)distanceTarget.destroy();
        sliderColourCache.forEach(entry=>entry.buffer.destroy());sliderColourCache.clear();
        uniformBuffer.destroy();
        try {
          context.unconfigure();
        } catch (error) {
          // Some early WebGPU implementations do not expose unconfigure().
        }
        if (typeof device.destroy === 'function') {
          device.destroy();
        }
      }
    };
  }

  function support() {
    var webgpu = !!(global.navigator && global.navigator.gpu);
    var webgl = false;

    try {
      var probeCanvas = global.document && global.document.createElement
        ? global.document.createElement('canvas')
        : null;
      webgl = !!(probeCanvas && probeCanvas.getContext('webgl2'));
    } catch (error) {
      webgl = false;
    }

    return { webgpu: webgpu, webgl: webgl };
  }

  async function createRenderer(canvas, preference, options) {
    if (!canvas || typeof canvas.getContext !== 'function') {
      throw new TypeError('VipGpu.createRenderer requires a canvas element');
    }

    var settings = options && typeof options === 'object' ? options : {};
    var requested = normalizePreference(preference);
    var state = makeCanvasState(canvas, settings);
    var renderer;
    var fallbackReason = null;

    if (requested === 'webgpu') {
      try {
        renderer = await createWebGPURenderer(canvas, state, settings);
      } catch (webgpuError) {
        fallbackReason = errorMessage(webgpuError);
        try {
          renderer = createWebGLRenderer(canvas, state, settings);
        } catch (webglError) {
          throw new Error(
            'No GPU renderer could be initialized. WebGPU: ' + fallbackReason +
            '; WebGL2: ' + errorMessage(webglError)
          );
        }
      }
    } else {
      renderer = createWebGLRenderer(canvas, state, settings);
    }

    renderer.backend = requested === 'webgpu' && fallbackReason === null
      ? 'webgpu'
      : 'webgl';
    renderer.requested = requested;
    renderer.fallbackReason = fallbackReason;
    return renderer;
  }

  /*
   * Public scene contract:
   *
   *   scene.primitives = [
   *     // Existing SDF capsule/circle/ring primitive (type omitted).
   *     { x1, y1, x2, y2, radius, innerRadius, color },
   *
   *     // Flat rectangle; point pairs are opposite corners.
   *     { type: 'box', x1, y1, x2, y2, color },
   *
   *     // Texture sprite, composited at this exact position in the array.
   *     { type: 'sprite', image, x, y, width, height,
   *       anchorX: .5, anchorY: .5, rotation: 0, opacity: 1, color: [1,1,1,1] }
   *   ];
   *
   * `image` can be an HTMLImageElement, ImageBitmap, canvas or video. It may
   * alternatively be a string key into scene.images. `assetScale: 2` makes an
   * @2x texture use half its pixel dimensions when width/height are omitted.
   * UV cropping and mirroring are available through u0/v0/u1/v1 and flipX/Y.
   * The caller owns decoding/lifetime of image sources; both backends cache GPU
   * textures until renderer.destroy(). Mixed SDF/sprite submission order is
   * preserved by contiguous SDF batches and ordered sprite draw commands.
   */
  global.VipGpu = {
    createRenderer: createRenderer,
    support: support
  };
})(window);


