"use client";

import { ShaderCanvas } from "./shader-canvas";

// Stagger two keystrokes per beat and let each fade across the next pair.
const fragment = /* glsl */ `
  precision highp float;
  uniform vec2 u_resolution, u_seed;
  uniform float u_time, u_scale;

  float pulse(float age) {
    return smoothstep(0.0, 0.14, age) * (1.0 - smoothstep(0.72, 3.2, age));
  }

  void main() {
    vec2 grid = gl_FragCoord.xy / u_resolution.y * u_scale + 0.5;
    vec2 cell = floor(grid);
    float noise = fract(sin(dot(cell + u_seed, vec2(41.3, 73.7))) * 2438.1);
    vec2 p = abs(fract(grid) - 0.5);
    vec2 corner = max(p - 0.30, 0.0);
    float edge = length(corner) - 0.11;
    float pixel = u_scale / u_resolution.y;
    float outline = 1.0 - smoothstep(0.0, pixel * 1.35, abs(edge));
    float fill = 1.0 - smoothstep(-pixel, pixel, edge);
    vec2 count = max(vec2(1.0), floor(u_resolution / u_resolution.y * u_scale) - 1.0);
    float light = 0.0;
    for (int i = 0; i < 5; i++) {
      float beat = floor(u_time) - float(i);
      vec4 random = fract(sin(beat * vec4(13.71, 37.19, 51.27, 29.03) + u_seed.xyxy + 7.3) * 4375.3);
      vec2 pressed = 1.0 + floor(random.xy * count);
      vec2 next = 1.0 + floor(random.zw * count);
      if (all(equal(pressed, next))) next = 1.0 + mod(next, count);
      float age = u_time - beat - fract(random.z * 11.37) * 0.32;
      float lag = 0.15 + fract(random.x * 19.7) * 0.4;
      if (all(equal(cell, pressed))) light = max(light, pulse(age));
      if (all(equal(cell, next))) light = max(light, pulse(age - lag) * 0.9);
    }
    float value = outline * (0.12 + noise * 0.16 + light * 0.65) + fill * (noise * 0.06 + light * 0.74);
    gl_FragColor = vec4(vec3(value), 1.0);
  }
`;

export function Squares({ seed, className, scale = 9, speed = 10 / 3 }: {
  seed?: number; className?: string; scale?: number; speed?: number;
}) {
  return <ShaderCanvas fragment={fragment} uniforms={{ u_scale: scale }} speed={speed} seed={seed} className={className} data-kind="squares" />;
}
