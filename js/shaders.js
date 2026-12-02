/* ============================================================
   LIVIN SHIT — the true top-down shader pass (WebGL).
   Samples the 2D scene every frame and applies real fragment
   shading: biome colour science, day-night ambient light, god
   rays, heat shimmer, snow sparkle, radiation pulse, bloom,
   film grain, chromatic aberration. Strength & features follow
   the 4-level shader intensity setting.
   ============================================================ */
window.LS = window.LS || {};
(function () {
  'use strict';
  const LS = window.LS;

  const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main(){
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

  const FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform float uTime;
uniform float uStrength;
uniform float uBiome;      // 0 forest 1 desert 2 tundra 3 nuclear
uniform float uDay;        // 0 midnight .. 1 noon
uniform vec2  uRes;
uniform vec2  uSun;
uniform float uShimmer;
uniform float uSparkle;
uniform float uRays;
uniform float uBloom;
uniform float uGrain;
uniform float uAberr;
uniform float uPulse;
uniform float uVign;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

void main(){
  vec2 uv = vUv;
  // --- heat shimmer (desert feel)
  if (uShimmer > 0.5) {
    float w = uStrength * 0.0022 * (1.0 - uDay * 0.45);
    uv.x += sin(uv.y * 110.0 + uTime * 2.3) * w;
    uv.y += sin(uv.x * 84.0 - uTime * 1.7) * w * 0.6;
  }
  vec2 cuv = uv - 0.5;
  vec3 col;
  // --- chromatic aberration
  if (uAberr > 0.5) {
    float ab = 0.0030 * uStrength * (0.35 + dot(cuv, cuv) * 2.2);
    col.r = texture2D(uTex, uv + cuv * ab).r;
    col.g = texture2D(uTex, uv).g;
    col.b = texture2D(uTex, uv - cuv * ab).b;
  } else {
    col = texture2D(uTex, uv).rgb;
  }

  // --- bloom (cheap bright-pass with 4 taps)
  if (uBloom > 0.5) {
    vec2 px = 3.0 / uRes;
    vec3 b = vec3(0.0);
    b += max(texture2D(uTex, uv + vec2(px.x, px.y)).rgb - 0.72, 0.0);
    b += max(texture2D(uTex, uv + vec2(-px.x, px.y)).rgb - 0.72, 0.0);
    b += max(texture2D(uTex, uv + vec2(px.x, -px.y)).rgb - 0.72, 0.0);
    b += max(texture2D(uTex, uv + vec2(-px.x, -px.y)).rgb - 0.72, 0.0);
    col += b * 0.55 * uStrength;
  }

  // --- day/night ambient — depth of night follows the shader level
  vec3 night = vec3(0.40, 0.47, 0.74) * (0.55 + 0.45 * uStrength);
  vec3 noon  = vec3(1.05, 1.01, 0.94);
  col *= mix(night, noon, clamp(uDay, 0.0, 1.0));

  // --- biome colour science
  if (uBiome < 0.5) {
    // forest: wet greens, deep cool shadows
    col = pow(col, vec3(1.02, 0.985, 1.05));
    col *= vec3(1.05, 1.02, 0.93);
    col.b += (0.5 - length(cuv)) * 0.02;
  } else if (uBiome < 1.5) {
    // desert: hot, bleached, warm lift
    col = pow(col, vec3(0.97, 1.0, 1.1));
    col *= vec3(1.12, 1.02, 0.84);
    col += vec3(0.05, 0.032, 0.0) * uStrength * (1.0 - length(cuv) * 0.8);
  } else if (uBiome < 2.5) {
    // tundra: cold, blue shadow lift, silver highlights
    col = pow(col, vec3(1.03, 1.0, 0.94));
    col *= vec3(0.90, 0.99, 1.14);
    float lum = dot(col, vec3(0.333));
    col += vec3(0.03) * smoothstep(0.62, 0.95, lum) * uStrength;
  } else {
    // nuclear: sickly grade + breathing green pulse
    col = pow(col, vec3(1.06, 0.96, 1.06));
    col *= vec3(0.88, 1.09, 0.88);
    float pulse = 0.5 + 0.5 * sin(uTime * 1.4);
    col += vec3(0.012, 0.052, 0.012) * pulse * uStrength * uPulse;
    float gdom = clamp(col.g - max(col.r, col.b), 0.0, 0.4);
    col += vec3(0.10, 0.30, 0.05) * gdom * uStrength * uPulse;
  }

  // --- god rays from the sun
  if (uRays > 0.5) {
    vec2 d = uv - uSun;
    float r = length(d * vec2(uRes.x / uRes.y, 1.0));
    float ang = atan(d.y, d.x);
    float shafts = pow(max(0.0, 1.0 - r * 1.5), 2.0) * (0.55 + 0.45 * sin(ang * 7.0 + uTime * 0.35));
    col += vec3(1.0, 0.92, 0.72) * shafts * 0.16 * uStrength * uDay;
  }

  // --- snow sparkle (tundra glints)
  if (uSparkle > 0.5) {
    vec2 cell = floor(uv * uRes / 2.5);
    float tw = hash(cell + floor(uTime * 6.0));
    float lum = dot(col, vec3(0.333));
    col += vec3(0.9) * step(0.994, tw) * smoothstep(0.5, 0.9, lum) * 0.7;
  }

  // --- film grain
  if (uGrain > 0.5) {
    col += (hash(uv * uRes + uTime * 61.7) - 0.5) * 0.055 * uStrength;
  }

  // --- vignette
  float v = smoothstep(0.92, 0.30, length(cuv));
  col *= mix(1.0 - 0.34 * uVign * uStrength, 1.0, v);

  gl_FragColor = vec4(col, 1.0);
}`;

  const Shader = {
    gl: null,
    ok: false,
    canvas: null,
    prog: null,
    tex: null,
    loc: {},
    resScale: 1,

    init(canvas) {
      this.canvas = canvas;
      try {
        const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false })
          || canvas.getContext('experimental-webgl', { alpha: false });
        if (!gl) throw new Error('no webgl');
        this.gl = gl;
        const prog = this.buildProgram(VERT, FRAG);
        if (!prog) throw new Error('program failed');
        this.prog = prog;
        gl.useProgram(prog);
        // fullscreen quad
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const aPos = gl.getAttribLocation(prog, 'aPos');
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
        // texture
        this.tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, this.tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        // uniforms
        const names = ['uTex','uTime','uStrength','uBiome','uDay','uRes','uSun','uShimmer','uSparkle','uRays','uBloom','uGrain','uAberr','uPulse','uVign'];
        for (const n of names) this.loc[n] = gl.getUniformLocation(prog, n);
        this.ok = true;
      } catch (e) {
        this.ok = false;
      }
      return this.ok;
    },

    buildProgram(vsSrc, fsSrc) {
      const gl = this.gl;
      const mk = (type, src) => {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
          throw new Error(gl.getShaderInfoLog(sh) || 'compile failed');
        }
        return sh;
      };
      const prog = gl.createProgram();
      gl.attachShader(prog, mk(gl.VERTEX_SHADER, vsSrc));
      gl.attachShader(prog, mk(gl.FRAGMENT_SHADER, fsSrc));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(prog) || 'link failed');
      }
      return prog;
    },

    resize(w, h, scale) {
      if (!this.ok) return;
      this.resScale = scale || 1;
      this.canvas.width = Math.max(2, Math.round(w * this.resScale));
      this.canvas.height = Math.max(2, Math.round(h * this.resScale));
    },

    render(sceneCanvas, opts) {
      const gl = this.gl;
      if (!this.ok) return false;
      try {
        gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        gl.bindTexture(gl.TEXTURE_2D, this.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sceneCanvas);
        const L = this.loc;
        gl.uniform1i(L.uTex, 0);
        gl.uniform1f(L.uTime, opts.time);
        gl.uniform1f(L.uStrength, opts.strength);
        gl.uniform1f(L.uBiome, opts.biome);
        gl.uniform1f(L.uDay, opts.day);
        gl.uniform2f(L.uRes, sceneCanvas.width, sceneCanvas.height);
        gl.uniform2f(L.uSun, opts.sun[0], opts.sun[1]);
        gl.uniform1f(L.uShimmer, opts.flags.shimmer ? 1 : 0);
        gl.uniform1f(L.uSparkle, opts.flags.sparkle ? 1 : 0);
        gl.uniform1f(L.uRays, opts.flags.rays ? 1 : 0);
        gl.uniform1f(L.uBloom, opts.flags.bloom ? 1 : 0);
        gl.uniform1f(L.uGrain, opts.flags.grain ? 1 : 0);
        gl.uniform1f(L.uAberr, opts.flags.aberr ? 1 : 0);
        gl.uniform1f(L.uPulse, opts.flags.pulse ? 1 : 0);
        gl.uniform1f(L.uVign, 1);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        return true;
      } catch (e) {
        this.ok = false;
        return false;
      }
    },
  };

  LS.shaders = Shader;
})();
