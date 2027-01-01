/**
 * 背景和玻璃共用同一個「液體」函式，所以玻璃能真的折射背後的波紋，
 * 不需要 iOS Safari 不支援的 backdrop-filter: url()。
 */
export const VERTEX = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;

const COMMON = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 uView, uOrigin, uSize;
uniform float uScale, uT, uLight;
uniform vec3 uBg, uA, uB, uC, uHot, uBase, uLine;
uniform vec4 uRip[8];   // x, y, 經過秒數, 強度
uniform vec2 uLamp;     // 光源，跟著手指走

float silk(vec2 q){
  float t = uT * .16;
  for (int i = 1; i < 5; i++) {
    float f = float(i);
    q.x += .4 / f * sin(f * 1.4 * q.y + t + f * 1.3);
    q.y += .34 / f * cos(f * 1.3 * q.x - t * .8 + f);
  }
  return .5 + .5 * sin(q.x * 2.3 + q.y * 1.5);
}
float orb(vec2 p, vec2 c, float r){ vec2 d = (p - c) / r; return exp(-dot(d, d)); }

/** 深色系：壓住文字後方的最高亮度，不管流到哪裡，白字都看得清楚 */
vec3 hush(vec3 c, float top){ float l = dot(c, vec3(.25, .65, .1)) / top; l *= l; return c / sqrt(sqrt(1. + l * l)); }

vec3 fluid(vec2 p, float calm){
  float v = silk(p / 200.);
  vec2 sway = 26. * vec2(sin(uT * .13 + p.y * .008), cos(uT * .11 + p.x * .009));
  vec2 s = p + sway;
  float a = orb(s, vec2(50., 70.), 230.), b = orb(s, vec2(uView.x - 20., uView.y * .54), 210.), c = orb(s, vec2(uView.x * .36, uView.y - 30.), 230.);
  float crest = smoothstep(.86, 1., v);
  // 水面的細波紋，讓玻璃有東西可以折射
  float thread = pow(.5 + .5 * sin(v * 19. + uT * .35), 10.) * (1. - calm);
  if (uLight > .5) {
    vec3 col = mix(uBg, uA, .78 * a + .16 * v);
    col = mix(col, uB, .85 * b);
    col = mix(col, uC, .8 * c);
    col = mix(col, uHot, .17 * pow(1. - v, 3.) * (1. - calm));
    return mix(col, vec3(1.), min(1., .6 * crest * (1. - calm * .6) + .42 * thread));
  }
  vec3 col = uBg + uA * .5 * a + uB * .27 * b + uC * .34 * c;
  col *= mix(.62, 1.22, v);
  col += mix(uHot, uA, .5) * (.1 * pow(v, 4.) + .1 * crest * (1. - calm) + .1 * thread * (.35 + a + b + c));
  return hush(col, .4);
}

/** 手指造成的波：回傳位移方向與高度 */
vec3 wave(vec2 p){
  vec3 w = vec3(0.);
  for (int i = 0; i < 8; i++) {
    vec4 r = uRip[i];
    if (r.w <= 0.) continue;
    vec2 d = p - r.xy; float len = length(d) + .001;
    float x = len - r.z * 290.;
    float h = cos(x * .1) * exp(-x * x / 2200.) * exp(-r.z * 1.5) * r.w;
    w += vec3(d / len * h, h);
  }
  return w;
}
vec2 here(){ return vec2(gl_FragCoord.x, uSize.y * uScale - gl_FragCoord.y) / uScale; }
`;

export const BACKDROP = COMMON + `
void main(){
  vec2 p = here() + uOrigin;
  vec3 w = wave(p);
  vec3 col = fluid(p + w.xy * 24., 0.);
  col += (uLight > .5 ? vec3(.16) : mix(uHot, vec3(1.), .4) * .3) * w.z;
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 200.; // 避免漸層出現色帶
  o = vec4(col, 1.);
}`;

export const BOARD = COMMON + `
uniform vec2 uPad, uGrid;
uniform vec4 uCell[16];   // 完成、已連線、快到期、變暗
uniform float uPress[16];
uniform float uLineOn[10];
uniform vec4 uSeg[10];

float box(vec2 l, vec2 b, float r){ vec2 q = abs(l) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }

float beam(vec2 p, float width){
  float s = 0.;
  for (int i = 0; i < 10; i++) {
    if (uLineOn[i] <= 0.) continue;
    vec2 a = uSeg[i].xy, d = uSeg[i].zw - a; float len = length(d); d /= len;
    float k = clamp(dot(p - a, d), 0., len * uLineOn[i]);
    float dist = length(p - a - d * k);
    s = max(s, (exp(-dist * dist / (width * width)) + .3 * exp(-dist / (width * 2.6))) * (.84 + .16 * sin(k * .035 - uT * 1.6)));
  }
  return min(s, 1.);
}

void main(){
  vec2 b = here() - uPad, p = b + uPad + uOrigin;
  vec2 pitch = uGrid / 4.;
  ivec2 id = ivec2(clamp(floor(b / pitch), 0., 3.));
  int i = id.y * 4 + id.x;
  vec4 st = uCell[i];
  vec2 l = b - (vec2(id) + .5) * pitch;
  vec2 half_ = (pitch * .5 - 3.) * (1. - .06 * uPress[i]);
  float sd = box(l, half_, 19.);
  vec3 w = wave(p);
  vec2 toLamp = uLamp - p;

  // 玻璃外：陰影、連線的光、已連線格子的光暈
  float show = mix(1., .22, st.w);
  float sh = 0., glow = 0.;
  ivec2 first = ivec2(floor(b / pitch - .5));
  for (int k = 0; k < 4; k++) { // 附近四格一起算，陰影才不會在格線斷掉
    ivec2 c = clamp(first + ivec2(k & 1, k >> 1), 0, 3);
    vec4 t = uCell[c.y * 4 + c.x];
    vec2 m = b - (vec2(c) + .5) * pitch, hb = pitch * .5 - 3.;
    float on = mix(1., .22, t.w);
    sh = max(sh, exp(-max(box(m - vec2(0., 7.), hb - 2., 19.), 0.) / 7.) * on);
    glow = max(glow, exp(-max(box(m, hb, 19.), 0.) / 6.) * t.y * on);
  }
  sh *= uLight > .5 ? .3 : .6;
  glow *= uLight > .5 ? .42 : .34;
  vec4 outside = vec4((uLight > .5 ? vec3(.72, .38, .5) : vec3(0.)) * sh, sh);
  outside = outside * (1. - glow) + vec4(uHot * glow, glow);
  float ray = beam(b + w.xy * 8., 3.6);
  outside = outside * (1. - ray) + vec4(uLine * ray, ray);
  float fade = smoothstep(0., 8., min(min(b.x + uPad.x, uGrid.x + uPad.x - b.x), min(b.y + uPad.y, uGrid.y + uPad.y - b.y)));
  outside *= fade;
  if (sd > 1.) { o = outside; return; }

  // 玻璃內：邊緣像鏡片一樣彎折背景，紅藍稍微分開
  vec2 q = abs(l) - half_ + 19.;
  vec2 n = (q.x > 0. && q.y > 0. ? normalize(q) : q.x > q.y ? vec2(1., 0.) : vec2(0., 1.)) * sign(l);
  float e = smoothstep(-17., 0., sd); e *= e;
  vec2 bend = -n * e * 62. + w.xy * 60.;
  vec2 at = p - l * .22 + bend;
  float calm = .4 * (1. - e);
  vec3 back = fluid(at, calm);
  if (e > .03) { back.r = fluid(at + bend * .3, calm).r; back.b = fluid(at - bend * .3, calm).b; }

  float diag = dot(l / half_, vec2(.25)) + .5;
  float sheen = mix(1., .18, smoothstep(0., .55, diag)) + .35 * smoothstep(.6, 1., diag);
  vec3 col = uLight > .5 ? mix(back, vec3(1.), .1 + .26 * sheen) : back * .88 + .03 + .07 * sheen;

  // 完成：同一片玻璃染成強調色，底下的流動仍看得見
  float flow = dot(back - uBg, vec3(.333)) + (back.r - back.b) * e * .3;
  float k = mix(.66, .3, smoothstep(0., .6, diag)) + .16 * smoothstep(.6, 1., diag);
  k *= mix(uLight > .5 ? .62 : .58, 1., st.y); // 只完成：顏色沉一點；已連線：最亮
  vec3 tint = mix(uBase, uHot, k) + (uLight > .5 ? flow * .6 : (flow - .1) * .55);
  col = mix(col, tint, st.x * .95);

  // 連線的光從玻璃底下穿過整格；經過文字時轉弱
  float words = exp(-pow(l.x / 34., 2.) - pow(l.y / 26., 2.));
  float ink = beam(b + bend * .25, 5.5) * (1. - .32 * words);
  col = mix(col, uLight > .5 ? mix(uLine, vec3(1.), .3) : mix(uHot, vec3(1.), .6), ink * (uLight > .5 ? .6 : .78));

  // 光澤：迎光的邊亮，背光的邊有穿透的餘光
  float facing = dot(n, toLamp / (length(toLamp) + 40.));
  float near = exp(-length(toLamp) / 420.);
  float rim = exp(-pow((sd + 1.1) / 1.05, 2.));
  float inner = exp(sd / 4.5);
  float lit = pow(max(facing, 0.), 2.) * (.55 + .75 * near) + pow(max(-facing, 0.), 3.) * .34;
  float pool = exp(-dot(toLamp, toLamp) / 9000.);
  float gloss = smoothstep(.62, 0., length((l - vec2(-.3, -1.02) * half_) / (half_ * vec2(1.7, 1.1)))); // 左上方的弧形反光
  float glint = pow(max(dot(n, normalize(vec2(.62, .78))), 0.), 6.) * inner; // 光穿過玻璃，聚在右下角
  vec3 shine = uLight > .5 ? vec3(1.) : mix(vec3(1.), uHot, .14);
  if (uLight > .5) {
    col = mix(col, uLine, rim * (.26 + .2 * max(-facing, 0.)) + inner * .07);
    col = mix(col, shine, clamp(rim * lit * 1.1 + inner * lit * .6 + pool * .25 + gloss * .4 + glint * .7 + w.z * (.16 + .5 * e), 0., 1.));
  } else {
    col = mix(hush(col + shine * gloss * .16, .4), col + shine * gloss * .16, smoothstep(-13., -3., sd));
    col += shine * (rim * (.12 + lit * mix(.42, .7, st.y)) + inner * lit * .34 + pool * .07 + glint * .2 + max(w.z, 0.) * (.12 + .45 * e));
    col *= 1. - .2 * inner * max(n.y, 0.) * (1. - lit);
  }
  col = mix(col, uHot, rim * st.z * .55);
  col = mix(col, uLine, rim * st.y * (.3 + .36 * max(abs(facing), .2)));

  float cover = smoothstep(.7, -.7, sd) * show;
  vec3 c = clamp(col, 0., 1.);
  o = outside * (1. - cover) + vec4(c * cover, cover);
}`;
