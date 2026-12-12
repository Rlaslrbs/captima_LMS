// 캡티마로고 기능의 글자 장면 본체. 탐조등 화면(logo-scene.js)이 mountScene()으로 붙여 쓴다 (다른 화면에도 붙일 수 있게 따로 둔다)
// 로고·탐조등·계절 연출을 모두 촘촘한 글자만으로 그린다 (바탕 칸 없이). 글자는 과목의 개념 태그 이름을 이어 쓴 것이다.
// 손가락·마우스로 만질 수 있다: 휙 휘저으면 그 바람에 잎이 날아가고 로고 글자가 흩어졌다 돌아오며, 탐조등이 손을 따라온다.
// 계절·날씨·행사는 SCENES에 장면을 하나씩 더하고 pick()에서 고른다. 가을: 단풍잎이 흩날린다. 크리스마스: 고요한 밤 도시 · 눈 · 초록 로고에 쌓인 눈 · 트리 · 전구 · 산타 썰매, 누르면 선물이 떨어진다 (탐조등 없음).
const root = document.documentElement;
const still = matchMedia("(prefers-reduced-motion: reduce)");
const LOGO_Y = .56, LOGO_SRC = "/img/captima-bg.webp";   // glass.css body::after와 같게
const C = 6, FONT = "600 6px Pretendard,system-ui,sans-serif";   // 한글이 정사각형이라 칸도 정사각형
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, k) => a + (b - a) * k;
const rgb = (c, m) => `rgb(${Math.min(255, c[0] * m) | 0},${Math.min(255, c[1] * m) | 0},${Math.min(255, c[2] * m) | 0})`;
const hash = n => { const s = Math.sin(n * 12.9898 + 4.1414) * 43758.5453; return s - Math.floor(s); };

// 글자로 쓸 개념 태그 이름들 (서버가 못 주면 로고 이름으로)
let WORDS = ["CAPTIMA"], asked = false;
function loadWords() {
  if (asked) return;
  asked = true;
  fetch("/api/concept-words").then(r => r.ok ? r.json() : null).then(d => { if (d && d.words && d.words.length) WORDS = d.words; }).catch(() => {});
}
// 낱말을 섞어 한 줄로 이은 글 (띄어쓰기 대신 가운뎃점)
function stream(n) {
  const w = WORDS.slice().sort(() => Math.random() - .5);
  let s = "";
  for (let i = 0; s.length < n; i++) s += w[i % w.length].replace(/\s+/g, "") + "·";
  return s;
}

// 로고: 어두운 금 → 빛 받은 금
const GOLD = [[92, 58, 18], [142, 92, 26], [196, 134, 38], [236, 176, 60], [255, 212, 104], [255, 240, 178]];
// 탐조등: 아래 여섯 군데에서 올라와 서로 다른 박자로 흔들린다 (x 위치, 두 끝 각도, 한 번 흔들리는 시간, 켜지는 순서)
const RAYS = [[.08, -30, 2, 7, 0], [.24, 20, -14, 5.4, 2], [.4, -12, 18, 8.2, 4], [.6, 14, -18, 6.6, 5], [.76, -18, 20, 5, 3], [.92, 30, -4, 7.6, 1]];
const RAY_FG = ["", "rgba(255,236,206,.2)", "rgba(255,240,214,.4)", "rgba(255,246,228,.72)"];
const STAR = ".·,:+*";

// 단풍잎 본 (# 잎, + 잎맥). 이 본을 잎 크기만큼 늘려 그 안을 글자로 채운다
const MAPLE = [".....#.....", ".....#.....", "..#.#+#.#..", "..##+++##..", "#.###+###.#", "####+++####", ".####+####.", "..###+###..", ".###.+.###.", ".....+.....", ".....+....."];
// 단풍 색: 주황 · 호박색 · 노랑 · 갈색 (빨강은 쓰지 않는다)
const FALL = [[238, 124, 30], [246, 162, 40], [250, 198, 62], [188, 96, 34]];

const autumn = {
  name: "autumn",
  make(W, H) {
    const n = clamp(Math.round(W * H / 42000), 12, 36), out = [];
    for (let i = 0; i < n; i++) out.push(this.leaf(W, H, true));
    return out.sort((a, b) => a.d - b.d);   // 작은(먼) 잎부터 그려 큰 잎이 앞에 온다
  },
  leaf(W, H, anywhere, old) {
    const l = old || { d: Math.random() ** 1.5, px: 0, py: 0 };   // d: 0 멀다 … 1 가깝다
    const d = l.d, c = FALL[Math.random() * FALL.length | 0];
    l.word = stream(40);                          // 잎마다 개념 이름 몇 개를 싣고 다닌다
    l.s = 3 + d * 5.5;                            // 본의 한 점이 화면에서 차지하는 크기(px)
    l.fall = 24 + d * 44; l.drift = .55 + d * .6;
    l.rot = Math.random() * 6.28; l.spin = (Math.random() - .5) * 1.8;
    l.flip = Math.random() * 6.28; l.flipV = 1.2 + Math.random() * 2.2;
    l.sway = Math.random() * 6.28; l.swayV = .8 + Math.random() * 1.2;
    // 색: [뒷면, 앞면] × [어둡게, 보통, 밝게] + 잎맥
    l.cols = [.42, .56, .7, .72, .9, 1.12].map(m => rgb(c, m * (.62 + d * .38))); l.vein = rgb(c, .4 * (.62 + d * .38));
    if (anywhere) { l.x = Math.random() * W; l.y = Math.random() * H; }
    else if (Math.random() < .6) { l.x = Math.random() * W * 1.1 - W * .1; l.y = -70; }   // 위에서
    else { l.x = -70; l.y = Math.random() * H * .8; }                                      // 바람 불어오는 왼쪽에서
    return l;
  },
  step(L, dt, t, W, H) {
    const gust = 34 + 26 * Math.sin(t * .31) + 18 * Math.sin(t * .83 + 1.7);   // 바람이 세졌다 약해졌다
    const cx = W / 2, cy = H * LOGO_Y, R = Math.min(W, H) * .34;
    for (const l of L) {
      l.sway += l.swayV * dt; l.rot += l.spin * dt; l.flip += l.flipV * dt;
      const damp = 1 - Math.min(1, dt * 1.3); l.px *= damp; l.py *= damp;   // 손바람은 천천히 잦아든다
      l.spin = clamp(l.spin, -9, 9) * (1 - dt * .3);
      // 로고 가까이에서는 바람이 로고를 감아 돈다 (소용돌이)
      const dx = l.x - cx, dy = l.y - cy, k = Math.exp(-(dx * dx + dy * dy) / (R * R)) * 58 / R;
      l.x += (gust * l.drift + Math.sin(l.sway) * 22 - dy * k + l.px) * dt;
      l.y += (l.fall + Math.cos(l.sway * 1.3) * 12 + dx * k + l.py) * dt;
      if (l.y > H + 70 || l.x > W + 70 || l.x < -160 || l.y < -160) { l.px = l.py = 0; this.leaf(W, H, false, l); }
    }
  },
  // 손이 (vx, vy) 빠르기로 (x, y)를 지나갔다: 가까운 잎이 그 바람을 타고 날아간다
  swipe(L, x, y, vx, vy) {
    for (const l of L) {
      const e = Math.hypot(l.x - x, l.y - y);
      if (e > 190) continue;
      const k = (1 - e / 190) * (1.15 - l.d * .45);   // 작은 잎이 더 가볍다
      l.px = clamp(l.px + vx * k * .6, -1700, 1700); l.py = clamp(l.py + vy * k * .6, -1700, 1700);
      l.spin += (Math.random() - .5) * 8 * k; l.flipV = 3 + Math.random() * 4;
    }
  },
  // 누른 자리에서 바람이 터져 잎이 사방으로 날린다
  burst(L, x, y) {
    for (const l of L) {
      const ex = l.x - x, ey = l.y - y, e = Math.hypot(ex, ey) || 1;
      if (e < 320) { const k = (1 - e / 320) * 620; l.px += ex / e * k; l.py += ey / e * k; l.spin += (Math.random() - .5) * 10; }
    }
  },
  // 잎 본을 돌리고 뒤집어 화면 글자 줄에 맞춰 찍는다. 뒤집힐 때 폭이 좁아지고 어두워진다
  draw(g, L) {
    for (const l of L) {
      const ca = Math.cos(l.rot), sa = Math.sin(l.rot), f = Math.cos(l.flip), w = Math.max(.16, Math.abs(f)), face = f < 0 ? 0 : 3;
      const ext = 5.5 * l.s * 1.42, c0 = Math.floor((l.x - ext) / C), c1 = Math.ceil((l.x + ext) / C), r0 = Math.floor((l.y - ext) / C), r1 = Math.ceil((l.y + ext) / C);
      let n = 0;
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const qx = c * C + C / 2 - l.x, qy = r * C + C / 2 - l.y;
        const u = Math.floor((qx * ca + qy * sa) / (l.s * w) + 5.5), v = Math.floor((qy * ca - qx * sa) / l.s + 5.5);
        if (u < 0 || v < 0 || u > 10 || v > 10) continue;
        const p = MAPLE[v][u];
        if (p === ".") continue;
        g.fillStyle = p === "+" ? l.vein : l.cols[face + (hash(u * 7 + v * 13) * 3 | 0)];
        g.fillText(l.word[n++ % l.word.length], c * C + C / 2, r * C + C / 2);   // 줄을 따라 낱말이 이어진다
      }
    }
  }
};

// ───────── 크리스마스: 눈이 내리고, 로고 위와 땅에 눈이 쌓이고, 몇 초마다 산타 썰매가 하늘을 지나간다 ─────────
// 눈송이 본 (큰 눈송이만. 작은 눈은 글자 한 자)
const FLAKE = ["...#...", ".#.#.#.", "..###..", "#######", "..###..", ".#.#.#.", "...#..."];
const SNOW = [[238, 245, 255], [208, 226, 250], [176, 200, 236]];
const BULB = [[255, 72, 72], [86, 222, 112], [255, 206, 72], [96, 164, 255]];
// 산타 썰매와 루돌프 (오른쪽을 본다). r 빨강 · w 하양 · s 얼굴 · e 눈 · b 사슴 · d 뿔·다리 · n 빨간 코 · g 금빛 썰매·줄
const SLEIGH = [
  "......w.............",
  ".....rr.............",
  "....rrrr............",
  "...wwwwww...........",
  "...sseess...........",
  "...wwwwww...........",
  "..rrwwwwrr..........",
  "g.rrrrrrrrr......gg.",
  "rrrrrrrrrrrrrrrrrrg.",
  ".rrrrrrrrrrrrrrrrr..",
  "..g...g.....g...g...",
  "gggggggggggggggggggg"];
const DEER = [
  "........d..d..",
  ".........dd...",
  "........bbb...",
  "........bbbbN.",
  "b.bbbbbbbb....",
  ".bbbbbbbbb....",
  "..bbbbbbb.....",
  "..d.d..d.d....",
  ".d...d..d..d.."];
const SANTA = (() => {
  const g = Array.from({ length: 12 }, () => Array(52).fill("."));
  const put = (sp, x, y, nose) => sp.forEach((row, v) => [...row].forEach((ch, u) => { if (ch !== ".") g[y + v][x + u] = ch === "N" ? nose : ch; }));
  for (const x of [19, 20, 21, 32, 33, 34, 35, 36, 37]) g[6][x] = "g";   // 썰매와 사슴을 잇는 줄
  put(SLEIGH, 0, 0); put(DEER, 22, 1, "b"); put(DEER, 38, 1, "n");      // 맨 앞이 코가 빨간 루돌프
  return g.map(r => r.join(""));
})();
const SANTA_COL = { r: [224, 48, 48], w: [246, 246, 250], s: [255, 208, 176], e: [60, 40, 40], b: [168, 108, 58], d: [120, 76, 38], g: [242, 192, 72] };

// 선물 상자 본: o 리본 매듭 · r 리본 · b 상자
const GIFT = [".o...o.", "..ooo..", "bbbrbbb", "bbbrbbb", "rrrrrrr", "bbbrbbb", "bbbrbbb"];
const BOX = [[220, 52, 52], [48, 128, 226], [156, 78, 206], [36, 158, 96], [242, 184, 48]];
const RIB = [[255, 222, 110], [248, 248, 252], [230, 60, 60]];
// 로고: 트리처럼 짙은 초록 → 밝은 초록
const PINE = [[16, 52, 28], [24, 84, 42], [34, 122, 58], [52, 160, 80], [92, 200, 112], [168, 234, 178]];
let snowText = "CAPTIMA";   // 작은 눈 한 자 한 자를 고르는 글 (make에서 채운다)
const xmas = {
  name: "xmas", rays: false, palette: PINE, hint: "화면을 누르면 선물이 떨어져요 · 버튼을 다시 누르면 돌아가요",
  make(W, H, { parts, cols, rows, dpr }) {
    const L = { W, H, ss: W >= 900 ? 2 : 1, t: 0, flakes: [], big: [], cap: [], lights: [], sparks: [], gifts: [], wins: [], santa: { at: 2.5, on: false }, ho: null };
    snowText = stream(3000);
    for (let n = clamp(Math.round(W * H / 5000), 80, 320); n--;) L.flakes.push(this.flake(W, H, true));
    for (let n = clamp(Math.round(W * H / 90000), 5, 14); n--;) L.big.push(this.bigFlake(W, H, true));
    L.big.sort((a, b) => a.d - b.d);
    // 로고 위에 쌓인 눈: 로고 글자 중 위가 비고 옆 글자와 이어진 자리에 1~2칸. 기둥 꼭대기에는 2~4칸
    const solid = new Uint8Array(cols * rows), top = new Int32Array(cols).fill(rows), used = new Set();
    for (const p of parts) if (p.lv >= 1) { solid[p.j] = 1; const c = p.j % cols, r = p.j / cols | 0; if (r < top[c]) top[c] = r; }
    const word = stream(4000);
    for (let j = cols; j < cols * rows; j++) {
      const c = j % cols, r = j / cols | 0;
      if (!solid[j] || solid[j - cols] || c === 0 || c === cols - 1 || (!solid[j - 1] && !solid[j + 1])) continue;
      const k = r === top[c] ? clamp(Math.round(2.6 + Math.sin(c * .23) + hash(c) * .8), 2, 4) : 1 + (hash(j) < .4 ? 1 : 0);
      for (let q = 1; q <= k && r - q >= 0 && !solid[j - q * cols] && !used.has(j - q * cols); q++) {
        used.add(j - q * cols);
        L.cap.push({ x: c * C + C / 2, y: (r - q) * C + C / 2, ch: word[L.cap.length % word.length], col: rgb(SNOW[q === 1 ? 1 : 0], q === 1 ? .95 : 1.1), at: 1.8 + q * .45 + hash(j) * .9, gone: 0 });
      }
    }
    // 움직이지 않는 것(땅에 쌓인 눈 · 트리 · 전구 줄)은 한 번만 그려 둔다
    const st = document.createElement("canvas"); st.width = W * dpr; st.height = H * dpr;
    const sg = st.getContext("2d");
    sg.setTransform(dpr, 0, 0, dpr, 0, 0); sg.font = FONT; sg.textAlign = "center"; sg.textBaseline = "middle";
    const text = stream(cols * 12), ground = [];
    let n = 0;
    for (let c = 0; c < cols; c++) {
      const h = clamp(Math.round(3.4 + 1.5 * Math.sin(c * .11 + 1.3) + .9 * Math.sin(c * .037 + .4)), 2, 6);
      ground.push(rows - h);
      for (let r = rows - h; r < rows; r++) { sg.fillStyle = rgb(SNOW[r === rows - h ? 0 : 1 + (hash(c * 31 + r) * 2 | 0)], r === rows - h ? 1 : .8); sg.fillText(text[n++ % text.length], c * C + C / 2, r * C + C / 2); }
    }
    // 트리 두 그루: 양쪽 아래 구석, 3단 잎 · 줄기 · 장식 전구 · 꼭대기 별
    const hr = Math.round(clamp(Math.min(H * .3, W * .3) / C, 12, 48)), trunk = Math.max(2, hr * .12 | 0), crown = hr - trunk, tier = crown / 3;
    const half = i => 1 + (i - Math.min(2, i / tier | 0) * tier) * .7 + Math.min(2, i / tier | 0) * tier * .3;
    const hw = Math.ceil(half(crown - 1)) + 2;
    L.stars = [];
    for (const side of [0, 1]) {
      const cx = Math.round((side ? W - Math.max((hw + 1) * C, W * .09) : Math.max((hw + 1) * C, W * .09)) / C);
      const base = ground[clamp(cx, 0, cols - 1)];
      for (let i = 0; i < hr; i++) {
        const r = base - hr + i, w = i < crown ? half(i) : 1;
        for (let c = Math.round(cx - w); c <= Math.round(cx + w); c++) {
          const x = c * C + C / 2, y = r * C + C / 2, h = hash(c * 17 + r * 29 + side);
          if (i < crown && h < .1 && i > 1) { L.lights.push({ x, y, col: BULB[h * 40 | 0], p: h * 60 }); continue; }
          sg.fillStyle = i < crown ? rgb([44, 150, 72], .62 + h * .5 - (Math.abs(c - cx) / (w + 1)) * .22) : rgb([120, 76, 38], .9);
          sg.fillText(text[n++ % text.length], x, y);
        }
      }
      L.stars.push({ x: cx * C + C / 2, y: (base - hr - 1) * C + C / 2 });
    }
    // 화면 위쪽 전구 줄: 늘어진 줄 몇 개, 네 칸마다 전구
    const swags = Math.max(2, Math.round(W / 420)), span = W / swags, sag = Math.min(H * .06, 48);
    sg.fillStyle = rgb([46, 112, 64], 1);
    for (let s = 0; s < swags; s++) for (let x = C / 2, k = 0; x < span; x += C, k++) {
      const u = x / span, y = C * 1.5 + sag * 4 * u * (1 - u);
      sg.fillText("~", s * span + x, y);
      if (k % 4 === 2) L.lights.push({ x: s * span + x, y: y + C, col: BULB[(k >> 2) % 4], p: k * .9 });
    }
    L.static = st; L.ground = ground;
    // 뒷배경: 고요한 밤의 도시 그림자. 지붕에 눈, 군데군데 불 켜진 창, 다섯 채마다 뾰족탑 교회 · 초승달
    const bk = document.createElement("canvas"); bk.width = W * dpr; bk.height = H * dpr;
    const bg = bk.getContext("2d");
    bg.setTransform(dpr, 0, 0, dpr, 0, 0); bg.font = FONT; bg.textAlign = "center"; bg.textBaseline = "middle";
    const put = (c, r, col) => { bg.fillStyle = col; bg.fillText(text[n++ % text.length], c * C + C / 2, r * C + C / 2); };
    const WARM = [255, 206, 120];
    for (let c = 0, b = 0; c < cols; b++) {
      const church = b % 5 === 3, w = church ? 9 : 6 + (hash(b * 3.1) * 11 | 0);
      const top = ground[clamp(c, 0, cols - 1)] - Math.round((church ? .17 : .06 + hash(b * 7.7) * .2) * H / C);
      for (let cc = c; cc < c + w && cc < cols; cc++) for (let r = top; r < rows; r++) {
        const h = hash(cc * 13 + r * 7), win = cc > c && cc < c + w - 1 && (cc - c) % 3 === 1 && (r - top) % 3 === 2;
        if (r === top) put(cc, r, rgb(SNOW[1], .8));                                       // 지붕에 쌓인 눈
        else if (win && h < .05) L.wins.push({ x: cc * C + C / 2, y: r * C + C / 2, ch: text[n++ % text.length], p: h * 400 });   // 켜졌다 꺼졌다 하는 창
        else put(cc, r, win && h < .4 ? rgb(WARM, .7 + h) : rgb([34, 44, 74], .75 + h * .45));
      }
      if (church) {                                                                          // 뾰족탑과 십자가
        const mc = c + 4;
        for (let k = 1; k <= 8; k++) for (let cc = Math.round(mc - (8 - k) * .5); cc <= Math.round(mc + (8 - k) * .5); cc++) put(cc, top - k, rgb([34, 44, 74], .9));
        for (const [dc, dr] of [[0, 9], [0, 10], [0, 11], [-1, 10], [1, 10]]) put(mc + dc, top - dr, rgb(WARM, 1));
        put(mc, top + 3, rgb(WARM, 1.1));
      }
      c += w + (hash(b * 5.3) * 3 | 0);
    }
    const mr = clamp(Math.round(Math.min(W, H) * .05 / C), 4, 9), mx = Math.round(W * .8 / C), my = Math.round(Math.max(H * .2, C * 16) / C);
    for (let r = -mr; r <= mr; r++) for (let c = -mr; c <= mr; c++)
      if (c * c + r * r <= mr * mr && (c - mr * .5) ** 2 + (r + mr * .25) ** 2 > (mr * .8) ** 2) put(mx + c, my + r, rgb([255, 238, 188], .85 + hash(c * 9 + r) * .25));
    L.back = bk;
    return L;
  },
  flake(W, H, anywhere, old) {
    const f = old || { d: Math.random(), px: 0, py: 0 };
    f.ch = Math.random() < .45 ? "*·+˙"[Math.random() * 4 | 0] : snowText[Math.random() * snowText.length | 0];   // 반쯤은 개념 이름 글자 한 자
    f.v = 18 + f.d * 42; f.sw = Math.random() * 6.28; f.swV = .6 + Math.random();
    f.x = Math.random() * W; f.y = anywhere ? Math.random() * H : -10;
    return f;
  },
  bigFlake(W, H, anywhere, old) {
    const f = old || { d: Math.random() ** 1.4, px: 0, py: 0 };
    f.s = C * (.9 + f.d * .9); f.v = 22 + f.d * 34; f.rot = Math.random() * 6.28; f.spin = (Math.random() - .5) * .8;
    f.sw = Math.random() * 6.28; f.word = stream(30); f.col = rgb(SNOW[f.d > .6 ? 0 : 1], .62 + f.d * .38);
    f.x = Math.random() * W; f.y = anywhere ? Math.random() * H : -60;
    return f;
  },
  step(L, dt, t, W, H) {
    L.t = t;
    const wind = 10 * Math.sin(t * .23) + 6 * Math.sin(t * .71 + 2);
    const move = (f, sway) => {
      const damp = 1 - Math.min(1, dt * 1.3); f.px *= damp; f.py *= damp;
      f.sw += dt; f.x += (wind * (.5 + f.d) + Math.sin(f.sw * (f.swV || 1)) * sway + f.px) * dt; f.y += (f.v + f.py) * dt;
      return f.y > H + 70 || f.y < -200 || f.x < -200 || f.x > W + 200;
    };
    L.flakes = L.flakes.filter(f => !move(f, 14) || (!f.loose && this.flake(W, H, false, Object.assign(f, { px: 0, py: 0 }))));
    for (const f of L.big) { f.rot += f.spin * dt; if (move(f, 18)) { f.px = f.py = 0; this.bigFlake(W, H, false, f); } }
    // 산타: 6~11초마다 왼쪽이나 오른쪽에서 나타나 하늘 위쪽을 가로지른다
    const s = L.santa, SW = SANTA[0].length * C * L.ss, top = C * 4 + Math.min(H * .06, 48);   // 산타는 넓은 화면에서 두 배로, 전구 줄 아래로
    if (!s.on && t >= s.at) {
      Object.assign(s, { on: true, dir: Math.random() < .5 ? 1 : -1, y0: Math.max(top, H * (.1 + Math.random() * .14)), v: (W + SW) / (5 + Math.random() * 1.5), word: stream(700) });
      s.x = s.dir > 0 ? -SW : W;
    }
    if (s.on) {
      s.x += s.dir * s.v * dt; s.y = Math.max(top, s.y0 + Math.sin(t * 2.6) * 7 - (s.dir > 0 ? s.x + SW : W - s.x) * .03);   // 살짝 오르며 출렁인다
      const tail = s.dir > 0 ? s.x : s.x + SW;
      for (let k = 2; k--;) L.sparks.push({ x: tail + (Math.random() - .5) * 10, y: s.y + 9 * C * L.ss + (Math.random() - .5) * 14, vx: -s.dir * 20, vy: 12 + Math.random() * 20, life: 1, ch: "*+·"[Math.random() * 3 | 0] });
      if (s.x > W + 10 || s.x < -SW - 10) { s.on = false; s.at = t + 6 + Math.random() * 5; }
    }
    for (const p of L.sparks) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt / 1.6; }
    L.sparks = L.sparks.filter(p => p.life > 0);
    if (L.ho && t > L.ho.until) L.ho = null;
    // 선물: 떨어져 눈 위(또는 먼저 떨어진 선물 위)에 통통 튀고 쌓인다
    for (const p of L.gifts) {
      if (p.rest) continue;
      const w = 7 * p.gs * C;
      p.vy += 1500 * dt; p.vx *= 1 - dt * .8; p.x = clamp(p.x + p.vx * dt, 0, W - w); p.y += p.vy * dt;
      let floor = L.ground[clamp(Math.round((p.x + w / 2) / C), 0, L.ground.length - 1)] * C + C;
      for (const q of L.gifts) if (q !== p && q.rest && q.x < p.x + w * .8 && q.x + 7 * q.gs * C > p.x + w * .2) floor = Math.min(floor, q.y);
      if (p.y + w > floor) { p.y = floor - w; if (p.vy > 320) { p.vy *= -.32; p.vx *= .6; } else { p.vy = 0; p.rest = true; } }
    }
  },
  // 휘저으면 눈이 날리고, 로고 위의 눈이 털려 떨어졌다가 몇 초 뒤 다시 쌓인다
  swipe(L, x, y, vx, vy) {
    for (const f of [...L.flakes, ...L.big]) {
      const e = Math.hypot(f.x - x, f.y - y);
      if (e < 170) { const k = (1 - e / 170) * (1.2 - f.d * .4) * .6; f.px = clamp(f.px + vx * k, -1600, 1600); f.py = clamp(f.py + vy * k, -1600, 1600); }
    }
    this.knock(L, x, y, 100, (dx, dy, k) => [vx * .35 * k + dx * 2, vy * .35 * k + dy * 2]);
  },
  // 누르면 그 자리에서 선물 상자가 톡 튀어 올랐다가 떨어진다 (40개가 넘으면 오래된 것부터 사라진다)
  click(L, x, y) {
    const gs = L.ss + (Math.random() < .4 ? 1 : 0), w = 7 * gs * C, box = BOX[Math.random() * BOX.length | 0];
    let rib = RIB[Math.random() * RIB.length | 0];
    if (rib === RIB[2] && box === BOX[0]) rib = RIB[0];
    L.gifts.push({ x: x - w / 2, y: y - w / 2, vx: (Math.random() - .5) * 160, vy: -280, gs, rest: false, word: stream(300),
      col: { b: rgb(box, 1), d: rgb(box, .68), r: rgb(rib, 1), o: rgb(rib, 1.12) } });
    if (L.gifts.length > 40) { L.gifts.shift(); for (const q of L.gifts) q.rest = false; }   // 밑에 있던 것이 사라지면 다시 내려앉는다
    const s = L.santa;
    if (s.on && x > s.x && x < s.x + SANTA[0].length * C * L.ss && y > s.y - 20 && y < s.y + 14 * C * L.ss) L.ho = { x, y: s.y - 14, until: L.t + 1.6 };   // 산타를 누르면
  },
  knock(L, x, y, R, push) {
    let made = 0;
    for (const p of L.cap) {
      if (p.gone > L.t || L.t < p.at) continue;
      const dx = p.x - x, dy = p.y - y, e = Math.hypot(dx, dy) || 1;
      if (e > R) continue;
      p.gone = L.t + 3 + Math.random() * 4;
      if (made++ < 160) { const [px, py] = push(dx, dy, 1 - e / R, e); L.flakes.push({ d: .7, x: p.x, y: p.y, ch: p.ch, v: 40, sw: 0, swV: 1, px, py, loose: true }); }
    }
  },
  back(g, L) {
    g.drawImage(L.back, 0, 0, L.W, L.H);
    for (const w of L.wins) { g.fillStyle = Math.sin(L.t * .35 + w.p) > .2 ? rgb([255, 206, 120], 1) : rgb([34, 44, 74], .9); g.fillText(w.ch, w.x, w.y); }
  },
  draw(g, L) {
    const t = L.t;
    g.drawImage(L.static, 0, 0, L.W, L.H);
    // 전구: 저마다 다른 박자로 켜졌다 꺼진다
    for (const b of L.lights) { g.fillStyle = rgb(b.col, Math.sin(t * 2.4 + b.p) > -.3 ? 1.08 : .38); g.fillText("●", b.x, b.y); }
    g.font = "700 15px Pretendard,system-ui,sans-serif";
    for (const s of L.stars) { g.fillStyle = rgb([255, 214, 90], .85 + .25 * Math.sin(t * 3)); g.fillText("★", s.x, s.y); }
    g.font = FONT;
    // 로고 위에 쌓인 눈 (조금씩 쌓인다)
    g.font = "800 6.5px Pretendard,system-ui,sans-serif";
    for (const p of L.cap) if (t >= p.at && t >= p.gone) { g.fillStyle = p.col; g.fillText(p.ch, p.x, p.y); }
    g.font = FONT;
    // 작은 눈: 먼 눈일수록 어둡다
    for (const f of L.flakes) { g.fillStyle = rgb(SNOW[0], .38 + f.d * .62); g.fillText(f.ch, f.x, f.y); }
    // 큰 눈송이: 본을 돌려 글자 줄에 맞춰 찍는다
    for (const f of L.big) {
      const ca = Math.cos(f.rot), sa = Math.sin(f.rot), ext = 3.5 * f.s * 1.42;
      const c0 = Math.floor((f.x - ext) / C), c1 = Math.ceil((f.x + ext) / C), r0 = Math.floor((f.y - ext) / C), r1 = Math.ceil((f.y + ext) / C);
      let n = 0;
      g.fillStyle = f.col;
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const qx = c * C + C / 2 - f.x, qy = r * C + C / 2 - f.y;
        const u = Math.floor((qx * ca + qy * sa) / f.s + 3.5), v = Math.floor((qy * ca - qx * sa) / f.s + 3.5);
        if (u < 0 || v < 0 || u > 6 || v > 6 || FLAKE[v][u] === ".") continue;
        g.fillText(f.word[n++ % f.word.length], c * C + C / 2, r * C + C / 2);
      }
    }
    // 선물 상자 (아래 두 줄은 조금 어둡게)
    for (const p of L.gifts) {
      let n = 0;
      for (let v = 0; v < 7; v++) for (let u = 0; u < 7; u++) {
        const ch = GIFT[v][u];
        if (ch === ".") continue;
        g.fillStyle = ch === "b" && v >= 5 ? p.col.d : p.col[ch];
        for (let a = 0; a < p.gs; a++) for (let b = 0; b < p.gs; b++) g.fillText(p.word[n++ % p.word.length], p.x + (u * p.gs + a) * C + C / 2, p.y + (v * p.gs + b) * C + C / 2);
      }
    }
    // 산타 썰매 뒤로 떨어지는 금빛 가루
    for (const p of L.sparks) { g.fillStyle = `rgba(255,214,110,${p.life.toFixed(2)})`; g.fillText(p.ch, p.x, p.y); }
    const s = L.santa;
    if (s.on) {
      let n = 0;
      const PW = SANTA[0].length;
      for (let v = 0; v < SANTA.length; v++) for (let u = 0; u < PW; u++) {
        const ch = SANTA[v][u];
        if (ch === ".") continue;
        g.fillStyle = ch === "n" ? rgb([255, 60, 60], Math.sin(t * 7) > 0 ? 1.2 : .6) : rgb(SANTA_COL[ch], 1);
        const x0 = s.x + (s.dir > 0 ? u : PW - 1 - u) * L.ss * C, y0 = s.y + v * L.ss * C;
        for (let a = 0; a < L.ss; a++) for (let b = 0; b < L.ss; b++) g.fillText(s.word[n++ % s.word.length], x0 + a * C + C / 2, y0 + b * C + C / 2);
      }
    }
    if (L.ho) {
      g.font = "800 18px Pretendard,system-ui,sans-serif"; g.fillStyle = `rgba(255,236,200,${clamp((L.ho.until - t) / .5, 0, 1).toFixed(2)})`;
      g.fillText("HO HO HO!", L.ho.x, L.ho.y - (1.6 - (L.ho.until - t)) * 20); g.font = FONT;
    }
  }
};

const SCENES = { autumn, xmas };
// 오늘에 맞는 장면: 11/20 ~ 1/6 크리스마스, 9 ~ 11월 가을. 봄·여름과 다른 행사는 장면을 만들면 여기에 조건을 더한다
function pick() {
  const d = new Date(), m = d.getMonth() + 1, day = d.getDate();
  if ((m === 11 && day >= 20) || m === 12 || (m === 1 && day <= 6)) return SCENES.xmas;
  return m >= 9 && m <= 11 ? SCENES.autumn : null;
}

/** host 안에 글자 장면 캔버스를 붙이고 { start, stop, destroy }를 돌려준다.
 *  opts: before(이 요소 앞에 붙인다), burst(누르면 바람), ready(로고 그림을 읽었을 때 부른다),
 *        logo(로고 글자만: 빛기둥·별·계절 연출 없음, 만지기는 된다. 움직이는 글자가 없으면 다시 그리지 않는다),
 *        color("image"면 금색 대신 로고 그림의 원래 색, "ink"면 흰 바탕에 쓰는 검은 글자), dim(로고 진하기 0~1), auto(그림을 읽자마자 시작),
 *        onScene(오늘 장면을 고른 뒤 부른다: 안내 문구 바꾸기 등) */
export function mountScene(host, opts = {}) {
  loadWords();
  const cv = document.createElement("canvas");
  cv.className = "spot-scene";
  opts.before ? opts.before.before(cv) : host.append(cv);
  const g = cv.getContext("2d");
  const img = new Image();
  let ready = false;
  // 로고 그림을 읽을 수 있을 때만 쓴다 (못 읽으면 부른 쪽이 원래 모습 그대로 둔다)
  img.onload = () => { ready = true; if (opts.ready) opts.ready(); if (opts.auto) start(); };
  img.src = LOGO_SRC;

  let W = 0, H = 0, dpr = 1, cols = 0, rows = 0, dust = "", lit = null, parts = [], stars = [];
  let scene = null, items = [], raf = 0, last = 0, acc = 0, t = 0, on = false, dirty = false;
  const ptr = { x: 0, y: 0, at: 0, aim: 0 };

  function size() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight; cols = Math.ceil(W / C); rows = Math.ceil(H / C);
    cv.width = W * dpr; cv.height = H * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.font = FONT; g.textAlign = "center"; g.textBaseline = "middle";
    lit = new Uint8Array(cols * rows);
    // 빛이 닿아야 보이는 먼지 글자: 개념 이름이 줄줄이 적혀 있고, 군데군데 비어 있다
    const text = stream(cols * rows);
    let d = "";
    for (let j = 0; j < cols * rows; j++) d += hash(j * 1.37) < .42 ? text[j] : " ";
    dust = d;
    // 빛이 없어도 늘 보이는 먼 점들 (밤하늘)
    stars = [];
    for (let n = Math.round(cols * rows / 90); n--;) stars.push({ x: (Math.random() * cols | 0) * C + C / 2, y: (Math.random() * rows | 0) * C + C / 2, ch: STAR[Math.random() * STAR.length | 0], a: .12 + Math.random() ** 3 * .5, v: .4 + Math.random() * 1.6, p: Math.random() * 6.28 });
    // 로고 그림을 글자 줄 수만큼 줄여 읽어, 밝은 자리마다 글자를 하나씩 이어 적는다
    const o = document.createElement("canvas"); o.width = cols; o.height = rows;
    const og = o.getContext("2d", { willReadFrequently: true });
    const lw = Math.min(W * .8, 780) * 1.12, lh = lw * img.naturalHeight / img.naturalWidth;
    og.drawImage(img, (W / 2 - lw / 2) / C, (H * LOGO_Y - lh / 2) / C, lw / C, lh / C);
    const px = og.getImageData(0, 0, cols, rows).data;
    const val = i => Math.max(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]) * px[i * 4 + 3] / 255;
    let top = 1;
    for (let i = 0; i < cols * rows; i++) top = Math.max(top, val(i));
    parts = [];
    for (let i = 0; i < cols * rows; i++) {
      const k = val(i) / top;
      if (k < .1) continue;
      // 원래 색: 그 자리 그림 색을 가장 밝은 곳이 제 밝기가 되게 펴서 쓴다 (글자마다 조금씩 밝기를 달리해 결이 생긴다)
      // 검은 글자(ink): 그림이 밝은 자리일수록 진한 먹색. 흰 바탕에서 원래 색 로고를 뒤집은 모습
      const cols3 = opts.color === "image" ? [.85, 1, 1.15].map(m => rgb([px[i * 4], px[i * 4 + 1], px[i * 4 + 2]], m * px[i * 4 + 3] / top))
        : opts.color === "ink" ? [.85, 1, 1.15].map(m => `rgba(17,17,20,${Math.min(1, k * m).toFixed(2)})`) : null;
      parts.push({ j: i, hx: i % cols * C + C / 2, hy: (i / cols | 0) * C + C / 2, ox: 0, oy: 0, vx: 0, vy: 0,
        lv: k > .75 ? 3 : k > .5 ? 2 : k > .28 ? 1 : 0, ch: text[parts.length], tone: Math.random() * 3 | 0, ord: Math.random(), cols3 });
    }
  }

  // 글자 자리마다 탐조등 빛의 세기(0~3). 손이 있으면 빛기둥이 손 쪽을 향한다
  function light() {
    lit.fill(0);
    const hw = clamp(W * .055, 40, 80), far = H * 1.5, oy = H * 1.04;
    for (const [bx, a1, a2, d, i] of RAYS) {
      const born = .7 + i * .14;
      if (t < born) continue;
      const ox = bx * W;
      let a = lerp(a1, a2, .5 - .5 * Math.cos(Math.PI * (t - .7) / d)) * Math.PI / 180;
      if (ptr.aim > .01) a = lerp(a, clamp(Math.atan2(ptr.x - ox, oy - ptr.y), -1.15, 1.15), ptr.aim * .9);
      const dx = Math.sin(a), dy = -Math.cos(a), gain = Math.min(1, (t - born) / .4);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const vx = c * C + C / 2 - ox, vy = r * C + C / 2 - oy;
        const along = vx * dx + vy * dy;
        if (along <= 0) continue;
        const half = 3 + hw * along / far, perp = Math.abs(vx * dy - vy * dx);
        if (perp >= half) continue;
        const z = along / (H * .6), k = (z < 1 ? lerp(.5, .16, z) : Math.max(0, lerp(.16, 0, z - 1))) * (1 - perp / half) * gain;
        const n = k > .22 ? 3 : k > .1 ? 2 : k > .03 ? 1 : 0, j = r * cols + c;
        if (n) lit[j] = Math.min(3, lit[j] + n);
      }
    }
  }

  // 로고 글자: 밀려났다가 제자리로 튕겨 돌아온다. 아직 움직이는 글자 수를 돌려준다
  function logoStep(dt) {
    const damp = 1 - Math.min(1, dt * 4.2);
    let moving = 0;
    for (const p of parts) {
      if (!p.ox && !p.oy && !p.vx && !p.vy) continue;
      moving++;
      p.vx = (p.vx - p.ox * 34 * dt) * damp; p.vy = (p.vy - p.oy * 34 * dt) * damp;
      p.ox += p.vx * dt; p.oy += p.vy * dt;
      if (Math.abs(p.ox) + Math.abs(p.oy) + Math.abs(p.vx) + Math.abs(p.vy) < .05) p.ox = p.oy = p.vx = p.vy = 0;
    }
    if (!opts.logo) for (let n = Math.min(20, parts.length); n--;) parts[Math.random() * parts.length | 0].tone = Math.random() * 3 | 0;   // 반짝임
    return moving;
  }
  // 손이 지나간 바람: 잎은 멀리 날아가고, 로고 글자는 조금 흩어진다
  function swipe(x, y, vx, vy) {
    for (const p of parts) {
      const ex = p.hx + p.ox - x, ey = p.hy + p.oy - y, e2 = ex * ex + ey * ey;
      if (e2 < 10000) { const k = (1 - Math.sqrt(e2) / 100) * .32; p.vx += vx * k + ex * k * 3; p.vy += vy * k + ey * k * 3; }
    }
    if (scene && scene.swipe) scene.swipe(items, x, y, vx, vy);
  }
  function burst(x, y) {
    if (scene && scene.click) return scene.click(items, x, y);   // 장면이 누르기를 따로 쓴다 (크리스마스: 선물)
    for (const p of parts) {
      const ex = p.hx - x, ey = p.hy - y, e = Math.hypot(ex, ey) || 1;
      if (e < 260) { const k = (1 - e / 260) * 520; p.vx += ex / e * k; p.vy += ey / e * k; }
    }
    if (scene && scene.burst) scene.burst(items, x, y);
  }

  const shade = pal => pal.map(c => [.78, 1, 1.22].map(m => rgb(c, m)));
  const GOLD_FG = shade(GOLD);
  let FG = GOLD_FG;   // 로고 색 (장면이 palette로 바꿀 수 있다)
  function paint() {
    g.clearRect(0, 0, W, H);
    if (!opts.logo) paintSky();
    if (scene && scene.back) scene.back(g, items);
    // 로고: 글자가 하나씩 켜지며 나타나고, 빛이 지나가는 글자는 더 밝다
    const shown = clamp((t - .45) / 1.3, 0, 1);
    g.globalAlpha = opts.dim == null ? 1 : opts.dim;
    for (const p of parts) {
      if (p.ord > shown) continue;
      g.fillStyle = p.cols3 ? p.cols3[p.tone] : FG[Math.min(5, p.lv + Math.min(2, lit[p.j]) + (p.lv ? 1 : 0))][p.tone];
      g.fillText(p.ch, p.hx + p.ox, p.hy + p.oy);
    }
    g.globalAlpha = 1;
    if (scene) scene.draw(g, items);
  }
  // 로고 뒤: 별 · 탐조등 빛기둥 (로고만 그릴 때는 없다. rays: false인 장면도 빛기둥이 없다)
  function paintSky() {
    const rays = !(scene && scene.rays === false);
    if (rays) light();
    // 먼 점들: 저마다 다른 박자로 깜빡인다
    for (const s of stars) { g.fillStyle = `rgba(255,238,214,${(s.a * (.65 + .35 * Math.sin(t * s.v + s.p))).toFixed(2)})`; g.fillText(s.ch, s.x, s.y); }
    // 빛기둥: 빛이 닿은 먼지 글자만 보인다
    if (rays) for (let n = 1; n <= 3; n++) {
      g.fillStyle = RAY_FG[n];
      for (let j = 0; j < lit.length; j++) if (lit[j] === n && dust[j] !== " ") g.fillText(dust[j], j % cols * C + C / 2, (j / cols | 0) * C + C / 2);
    }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(.1, (now - last) / 1000); last = now; acc += dt;
    if (acc < 1 / 30 || document.hidden) return;
    t += acc;
    ptr.aim += ((performance.now() - ptr.at < 2500 ? 1 : 0) - ptr.aim) * Math.min(1, acc * 3);   // 손을 떼고 조금 지나면 탐조등이 원래대로
    const moving = logoStep(acc);
    if (scene) scene.step(items, acc, t, W, H);
    acc = 0;
    if (opts.logo && !moving && t > 2 && !dirty) return;                  // 로고만: 다 나타났고 움직이는 글자가 없으면 그대로 둔다
    dirty = false;
    paint();
  }
  function start() {
    on = true;
    if (raf || !ready) return;
    scene = opts.logo ? null : pick(); FG = scene && scene.palette ? shade(scene.palette) : GOLD_FG;
    if (!opts.logo) { root.dataset.scene = scene ? scene.name : ""; if (opts.onScene) opts.onScene(scene); }
    size(); items = scene ? scene.make(W, H, { parts, cols, rows, dpr }) : [];
    ptr.at = 0; ptr.aim = 0;
    if (still.matches) { t = 9; if (scene) scene.step(items, 0, t, W, H); paint(); return; }   // 움직임 줄이기: 다 켜진 한 장만
    t = 0; acc = 0; last = performance.now(); raf = requestAnimationFrame(frame);
  }
  function stop() {
    on = false;
    setTimeout(() => { if (!on) { cancelAnimationFrame(raf); raf = 0; items = []; parts = []; g.clearRect(0, 0, W, H); } }, 700);   // 판이 사라진 뒤에 멈추고 지운다
  }
  const onResize = () => { if (on && raf) { size(); items = scene ? scene.make(W, H, { parts, cols, rows, dpr }) : []; dirty = true; } };
  addEventListener("resize", onResize);

  // 만지기: 누르지 않아도, 휙 휘저으면 그 빠르기만큼 바람이 인다. 위에 다른 화면이 있어도 끊기지 않게 창 전체에서 듣는다
  const onMove = e => {
    if (!raf) return;
    const now = performance.now(), dt = (now - ptr.at) / 1000;
    if (dt > 0 && dt < .12) {
      const vx = clamp((e.clientX - ptr.x) / dt, -2600, 2600), vy = clamp((e.clientY - ptr.y) / dt, -2600, 2600);
      if (vx * vx + vy * vy > 150 * 150) swipe(e.clientX, e.clientY, vx, vy);
    }
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.at = now;
  };
  addEventListener("pointermove", onMove, { passive: true });
  // 단추·입력칸을 누른 것은 바람으로 치지 않는다
  if (opts.burst) host.addEventListener("pointerdown", e => { if (raf && !(e.target.closest && e.target.closest("input, textarea, button, summary, label, a, select"))) burst(e.clientX, e.clientY); });

  return {
    start, stop,
    destroy() { on = false; cancelAnimationFrame(raf); raf = 0; removeEventListener("resize", onResize); removeEventListener("pointermove", onMove); cv.remove(); }
  };
}
