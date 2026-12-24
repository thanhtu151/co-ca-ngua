// Shader của sân 3D Bắn Bi: đất nắng xiên, bi thuỷ tinh có dải màu xoắn bên trong, bóng nắng xuyên qua bi.

const SUN = 'const vec3 SUN = vec3(-0.5916, 0.6669, -0.4530);\n'

/** Trời, hàng cây và nắng, dùng để soi lên mặt bi */
const SKY = `
vec3 sky(vec3 d) {
  float h = d.y;
  vec3 c = mix(vec3(0.86, 0.78, 0.62), vec3(0.30, 0.52, 0.86), smoothstep(0.02, 0.75, h));
  float trees = smoothstep(0.30 + 0.09 * sin(atan(d.z, d.x) * 7.0) + 0.05 * sin(atan(d.z, d.x) * 17.0), 0.12, h);
  c = mix(c, vec3(0.13, 0.19, 0.07), trees * 0.85);
  c += vec3(1.0, 0.86, 0.60) * pow(max(dot(d, SUN), 0.0), 24.0) * 0.9;
  return c;
}
`
/** Màu đất tại một điểm trên sân (toạ độ sân), đã tính nắng */
const DIRT = `
uniform sampler2D uTile;
uniform sampler2D uField;
uniform float uSpan;
vec3 dirt(vec2 p, vec3 base, float rough) {
  vec4 f = texture2D(uField, (p - vec2(50.0, 54.0)) / uSpan + 0.5);
  vec4 a = texture2D(uTile, p / 17.0);
  vec4 b = texture2D(uTile, vec2(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8) / 43.0 + 0.31);
  vec2 n = (f.rg - 0.502) * 2.2 + (a.rg - 0.502) * 2.3 + (b.rg - 0.502) * 1.2;
  vec3 N = normalize(vec3(base.x - n.x * rough, base.y, base.z - n.y * rough));
  float tone = clamp(f.a * 0.45 + a.a * 0.95 + b.a * 0.45 - 0.45, 0.0, 1.0);
  vec3 col = mix(vec3(0.155, 0.074, 0.030), vec3(0.72, 0.47, 0.255), tone);
  float ao = clamp(0.45 + f.b * 0.55 + (a.b - 0.5) * 0.7, 0.25, 1.15);
  // bóng lá cây lốm đốm phía xa
  float leaf = texture2D(uTile, p / 260.0 + vec2(0.13, 0.4)).b + texture2D(uTile, p / 90.0).b * 0.45;
  float shade = mix(1.0, 0.42, smoothstep(0.76, 0.86, leaf) * smoothstep(75.0, 20.0, p.y + (50.0 - abs(p.x - 50.0)) * 0.4));
  float sun = max(dot(N, SUN), 0.0) * shade;
  return col * (vec3(2.75, 2.25, 1.62) * sun + vec3(0.36, 0.42, 0.54) * ao * (0.6 + 0.4 * N.y));
}
`
const OUT = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`

export const groundVert = `
varying vec3 vW;
varying vec3 vN;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`
export const groundFrag = `
${SUN}${DIRT}
varying vec3 vW;
varying vec3 vN;
uniform vec3 uHoles[3];
uniform float uHoleR;
uniform float uPit;
void main() {
  vec2 p = vW.xz + vec2(50.0, 54.0);
  if (uPit < 0.5) for (int i = 0; i < 3; i++) if (uHoles[i].z > 0.5 && distance(p, uHoles[i].xy) < uHoleR) discard;
  vec3 col;
  vec2 q = max(abs(p - vec2(50.0, 54.0)) - vec2(50.0, 54.0), 0.0);
  float outside = length(q);
  if (uPit > 0.5) {
    vec3 n = normalize(-vN);
    float deep = clamp(-vW.y / 4.2, 0.0, 1.0);
    // nắng xiên chỉ rọi tới thành lỗ phía đối diện
    col = dirt(p, n, 0.5) * mix(0.75, 0.16, smoothstep(0.0, 0.8, deep));
  } else {
    col = dirt(p, vec3(0.0, 1.0, 0.0), 1.0);
    if (outside > 0.0) {
      vec4 a = texture2D(uTile, p / 23.0);
      vec4 b = texture2D(uTile, p / 7.0);
      vec3 grass = mix(vec3(0.06, 0.12, 0.02), vec3(0.32, 0.44, 0.09), clamp(a.b * 0.7 + b.b * 0.7 - 0.25, 0.0, 1.0));
      col = mix(col * 0.8, grass * 1.5, smoothstep(1.0, 9.0, outside + (a.b - 0.5) * 9.0));
      col = mix(col, vec3(0.62, 0.60, 0.40), smoothstep(40.0, 190.0, outside) * 0.65);
    }
  }
  gl_FragColor = vec4(col, 1.0);
${OUT}
}`

export const marbleVert = `
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`
/** uLook: 0 bi thường, 1 mắt mèo, 2 bi sắt, 3 bi cái */
export const marbleFrag = `
${SUN}${SKY}${DIRT}
varying vec3 vW;
uniform vec3 uAt;
uniform float uR;
uniform mat3 uTurn;
uniform vec3 uA;
uniform vec3 uB;
uniform float uLook;
uniform float uDeep;
vec3 around(vec3 from, vec3 d) {
  if (d.y < -0.02) {
    vec2 p = from.xz + d.xz * min(from.y / -d.y, 60.0) + vec2(50.0, 54.0);
    return dirt(p, vec3(0.0, 1.0, 0.0), 1.0);
  }
  return sky(d);
}
// dải màu ở điểm p trong viên bi bán kính 1: rgb là màu, a là độ đặc
vec4 ribbon(vec3 p) {
  float r = length(p.xz);
  float ends = smoothstep(0.90, 0.72, length(p));
  float ang = atan(p.z, p.x);
  if (uLook > 0.5 && uLook < 1.5) {
    // mắt mèo: một khe đậm giữa lõi vàng
    float slit = smoothstep(0.17, 0.09, abs(p.x)) * smoothstep(0.62, 0.45, abs(p.z)) * ends;
    float core = smoothstep(0.66, 0.40, length(p * vec3(1.0, 0.8, 1.0)));
    return vec4(mix(uA, uB, slit), max(slit, core * 0.55));
  }
  float vanes = uLook > 2.5 ? 2.0 : 3.0;
  float w = ang * vanes * 0.5 + p.y * (uLook > 2.5 ? 2.6 : 3.4);
  float sheet = abs(sin(w)) * r;
  float body = smoothstep(uLook > 2.5 ? 0.15 : 0.12, 0.05, sheet) * (uLook > 2.5 ? smoothstep(0.66, 0.56, r + 0.12 * sin(p.y * 5.0)) : smoothstep(0.74, 0.62, r)) * ends;
  float side = step(0.0, sin(w * 1.0 + 1.5708));
  float edge = smoothstep(0.30, 0.50, r);
  vec3 c = uLook > 2.5 ? mix(uA, vec3(0.95, 0.93, 0.88), side * 0.92) : mix(uA, uB, side * edge);
  return vec4(c, body);
}
void main() {
  vec3 I = normalize(vW - cameraPosition);
  vec3 N = normalize(vW - uAt);
  vec3 R = reflect(I, N);
  float facing = max(dot(-I, N), 0.0);
  float F = 0.04 + 0.96 * pow(1.0 - facing, 5.0);
  vec3 col;
  if (uLook > 1.5 && uLook < 2.5) {
    vec3 seen = around(vW, R);
    float ao = 0.45 + 0.55 * smoothstep(-1.0, 0.1, N.y);
    col = seen * vec3(0.72, 0.76, 0.82) * ao + vec3(0.03);
  } else {
    vec3 T = refract(I, N, 0.6667);
    float L = -2.0 * dot(N, T);
    vec3 acc = vec3(0.0);
    float left = 1.0;
    for (int i = 0; i < 20; i++) {
      vec3 p = N + T * L * (float(i) + 0.5) / 20.0;
      vec4 s = ribbon(uTurn * p);
      float a = 1.0 - pow(1.0 - min(s.a, 0.98), L * 2.4);
      float lit = 0.55 + 0.75 * max(dot(normalize(p + vec3(0.001)), SUN), 0.0) + 0.35 * max(dot(p, -SUN), 0.0);
      acc += left * a * s.rgb * lit * 1.35;
      left *= 1.0 - a;
      if (left < 0.03) break;
    }
    vec3 E = N + T * L;
    vec3 O = refract(T, -E, 1.5);
    if (dot(O, O) < 0.1) O = reflect(T, -E);
    vec3 tint = uLook > 2.5 ? mix(vec3(1.0), uA, 0.22) : mix(vec3(0.97, 1.0, 0.99), uA, 0.10);
    vec3 bg = around(uAt + E * uR, O) * tint;
    // nắng gom lại ở phía bên kia viên bi
    bg += tint * vec3(1.0, 0.85, 0.6) * pow(max(dot(E, -SUN), 0.0), 5.0) * 0.55;
    col = acc + bg * left;
    col = mix(col, sky(R) * (R.y < 0.0 ? 0.45 : 1.0), F * 0.9);
    col *= 0.82 + 0.18 * smoothstep(0.0, 0.45, facing);
  }
  col += vec3(1.0, 0.95, 0.85) * (smoothstep(0.985, 0.996, dot(R, SUN)) * 5.0 + pow(max(dot(R, SUN), 0.0), 60.0) * 0.55);
  col *= 1.0 - uDeep * 0.55;
  gl_FragColor = vec4(col, 1.0);
${OUT}
}`

export const shadowVert = `
varying vec2 vP;
void main() {
  vP = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`
/** Bóng đổ có đốm nắng màu ở giữa, vì nắng xuyên qua thuỷ tinh. Ô vuông -1.4..1.4, trục x dọc theo hướng nắng */
export const shadowFrag = `
varying vec2 vP;
uniform vec3 uTint;
uniform float uGlow;
uniform float uSoft;
void main() {
  float d = length(vP);
  float dark = smoothstep(1.0 + uSoft, 0.62 - uSoft, d);
  float core = exp(-dot(vP - vec2(0.12, 0.0), (vP - vec2(0.12, 0.0)) * vec2(2.2, 7.0)) * 1.6) * uGlow;
  float fade = 1.0 / (1.0 + uSoft * 2.5);
  gl_FragColor = vec4(uTint * core * 0.85 * fade, dark * 0.66 * fade * (1.0 - core * 0.55));
}`
