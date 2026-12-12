/* iOS 27 리퀴드 글라스의 움직이는 부분 (liquid.css와 함께, spotlight.js 뒤에 와야 한다)
   - 위쪽 바: 고른 칸 렌즈를 칸 사이로 미끄러뜨린다 (--lq-x · --lq-w)
   - 스크롤 가장자리: 글이 바 밑으로 지나가면 html.lq-scrolled → 화면 위 띠가 흐려진다
   - 빛: 마우스 · 손가락이 닿은 자리(--mx · --my)에서 유리 테두리가 더 밝게 빛난다
   - 굴절: Chrome 계열에서, 유리 크기에 맞춘 렌즈 지도(SVG)로 가장자리 띠에서 뒤가 휘게 한다 (--lq-lens).
     글자가 유리 가장자리에 닿는 순간부터 안으로 끌려 들듯 늘어나며 휘고, 가운데는 그대로 비친다 */
const root = document.documentElement;
const GLASS = ".top,.fx-bar,.toast,.nudge,.spot-btn,.pm,.dialog,.bsheet,.onb-header,.onb-tile";

/* ---- 스크롤 가장자리 띠 (위 · 아래) ---- */
for (const s of ["t", "b"]) {
  const d = document.createElement("div"); d.className = "lq-edge " + s; d.setAttribute("aria-hidden", "true");
  document.body.prepend(d);
}
const onScroll = () => root.classList.toggle("lq-scrolled", scrollY > 2);
addEventListener("scroll", onScroll, { passive: true }); onScroll();

/* ---- 위쪽 바의 렌즈: 고른 칸이 바뀌면 들려서 미끄러지고(lq-moving), 내려앉으며 튄다 ---- */
const nav = document.querySelector(".nav");
if (nav) {
  let t = 0;
  const place = () => {
    const a = nav.querySelector('a[aria-current="page"]');
    nav.classList.toggle("lq-none", !a);
    if (!a || !a.offsetWidth) return;
    const x = a.offsetLeft + "px", w = a.offsetWidth + "px", was = nav.style.getPropertyValue("--lq-x");
    if (was === x && nav.style.getPropertyValue("--lq-w") === w) return;
    nav.style.setProperty("--lq-x", x); nav.style.setProperty("--lq-w", w);
    if (!nav.classList.contains("lq-on")) {   // 처음 자리는 움직이지 않고 바로 놓는다
      nav.classList.add("lq-on");
      requestAnimationFrame(() => requestAnimationFrame(() => nav.classList.add("lq-anim")));
    } else if (was !== x) {
      nav.classList.add("lq-moving"); clearTimeout(t);
      t = setTimeout(() => nav.classList.remove("lq-moving"), 240);
    }
  };
  new MutationObserver(place).observe(nav, { subtree: true, attributes: true, attributeFilter: ["aria-current"] });
  new ResizeObserver(place).observe(nav);
  document.fonts?.ready.then(place);
  place();
}

/* ---- 빛: 닿은 자리를 유리에 알려 준다 (한 프레임에 한 번만) ---- */
let lit = null, px = 0, py = 0, raf = 0;
const light = () => {
  raf = 0; if (!lit) return;
  const r = lit.getBoundingClientRect();
  lit.style.setProperty("--mx", Math.round(px - r.left) + "px"); lit.style.setProperty("--my", Math.round(py - r.top) + "px");
};
const track = e => {
  const g = e.target.closest?.(GLASS); if (!g) return;
  lit = g; px = e.clientX; py = e.clientY; if (!raf) raf = requestAnimationFrame(light);
};
document.addEventListener("pointermove", track, { passive: true });
document.addEventListener("pointerdown", track, { passive: true });
document.addEventListener("touchstart", () => { }, { passive: true });   // iOS Safari가 누르는 동안(:active) 단추를 부풀리게

/* ---- 굴절 렌즈: backdrop-filter에 SVG 필터를 거는 것은 Chrome 계열만 된다.
   뒤가 움직일 때마다 다시 계산하지만 바 두세 개의 가장자리 띠뿐이라 가벼워서 폰에서도, 문제를 넘기는 동안에도 켜 둔다 ---- */
const chromium = !!navigator.userAgentData?.brands?.some(b => b.brand === "Chromium");
if (chromium) {
  const NS = "http://www.w3.org/2000/svg";
  const clear = matchMedia("(prefers-reduced-transparency: reduce)");
  const defs = document.createElementNS(NS, "svg");
  defs.setAttribute("class", "lg-defs"); defs.setAttribute("width", "0"); defs.setAttribute("height", "0"); defs.setAttribute("aria-hidden", "true");
  document.body.append(defs);
  const lenses = new Map();   // 유리 → { id, f(필터), img(렌즈 지도), map(지도 → 휘는 정도), key(크기) }
  let n = 0;

  // 렌즈 지도: 위에서 내려다본 유리판. 가운데(평평한 곳)는 그대로 두고, 둥근 가장자리 띠(b)에서만 휜다.
  // 띠 맨 바깥 줄은 제자리를 비춰 유리 밖 글자와 끊기지 않고(닿는 순간부터 보인다), 그 안쪽은 가장자리 쪽 뒤를 끌어와 늘여 보여 준다
  // → 유리에 닿은 글자가 안으로 빨려 들듯 늘어나며 휘고, 띠 안쪽 끝에서 다시 제자리로 돌아온다 (접히거나 사라지는 곳이 없다).
  // 끌어오는 양: 띠 안 깊이 u(바깥 0 ~ 안쪽 1)에서 b·K·u·(1−u)². 맨 바깥에서 1/(1−K)배(10배)로 늘고, u = 1/3에서 가장 멀리(b·4K/27) 끌어온다.
  // 빨강 = 가로, 초록 = 세로로 얼마나 끌어올지
  const band = r => Math.max(6, Math.min(r * .65, 20));
  const K = .9, FAR = 4 * K / 27;
  const lensMap = (w, h, r) => {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d"), im = g.createImageData(w, h), D = im.data;
    const b = band(r), hw = w / 2, hh = h / 2;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const qx0 = x + .5 - hw, qy0 = y + .5 - hh;
      const qx = Math.abs(qx0) - (hw - r), qy = Math.abs(qy0) - (hh - r);
      const sd = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;   // 가장자리까지 거리 (안쪽은 음수)
      let dx = 0, dy = 0;
      if (sd < 0 && sd > -b) {
        let nx = 0, ny = 0;   // 바깥(가장자리) 쪽
        if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy); nx = qx / l * Math.sign(qx0); ny = qy / l * Math.sign(qy0); }
        else if (qx > qy) nx = Math.sign(qx0); else ny = Math.sign(qy0);
        const u = -sd / b, m = u * (1 - u) * (1 - u) * K / FAR;   // 0 ~ 1
        dx = nx * m; dy = ny * m;
      }
      const i = (y * w + x) * 4;
      D[i] = 128 + dx * 127; D[i + 1] = 128 + dy * 127; D[i + 2] = 128; D[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    return c.toDataURL();
  };
  const update = el => {
    const L = lenses.get(el); if (!L) return;
    const w = el.offsetWidth, h = el.offsetHeight;
    if (clear.matches || !w || !h) { el.style.removeProperty("--lq-lens"); return; }
    const r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2), key = `${w}x${h}r${r}`;
    if (L.key !== key) {
      L.key = key;
      L.img.setAttribute("href", lensMap(w, h, r)); L.img.setAttribute("width", w); L.img.setAttribute("height", h);
      L.map.setAttribute("scale", (2 * FAR * band(r)).toFixed(2));   // 지도 값 1 = 가장 멀리 끌어오는 거리(b·4K/27)
    }
    el.style.setProperty("--lq-lens", `url(#${L.id})`);
  };
  const ro = new ResizeObserver(es => es.forEach(e => update(e.target)));
  const watch = el => {
    if (!el || lenses.has(el)) return;
    const id = "lq-lens-" + n++, f = document.createElementNS(NS, "filter");
    f.id = id; f.setAttribute("x", "0"); f.setAttribute("y", "0"); f.setAttribute("width", "100%"); f.setAttribute("height", "100%"); f.setAttribute("color-interpolation-filters", "sRGB");
    // 지도 그림이 아직 안 읽힌 첫 순간에도 뒤가 통째로 밀리지 않게, 지도 밑에 "안 휨"(회색 128)을 깔아 둔다
    f.innerHTML = `<feFlood flood-color="rgb(128,128,128)" result="n"/><feImage x="0" y="0" preserveAspectRatio="none" result="i"/><feComposite in="i" in2="n" operator="over" result="m"/>`
      + `<feDisplacementMap in="SourceGraphic" in2="m" xChannelSelector="R" yChannelSelector="G"/>`;
    defs.append(f);
    lenses.set(el, { id, f, img: f.children[1], map: f.lastElementChild, key: "" });
    ro.observe(el);
  };
  const unwatch = el => { const L = lenses.get(el); if (!L) return; ro.unobserve(el); L.f.remove(); lenses.delete(el); };
  // 떠 있는 바 · 버튼만: 위쪽 바, 탐조등 버튼, 문제 화면의 아래 이동 바(focus.js가 body에 붙였다 뗀다), 첫 방문 소개 화면의 위쪽 바(소개 화면째 붙었다 떨어진다)
  const LENS = ".top,.spot-btn,.fx-bar,.onb-header";
  const each = (el, f) => { if (el.nodeType !== 1) return; if (el.matches(LENS)) f(el); el.querySelectorAll(LENS).forEach(f); };
  document.querySelectorAll(LENS).forEach(watch);
  new MutationObserver(ms => ms.forEach(m => {
    m.addedNodes.forEach(el => each(el, watch));
    m.removedNodes.forEach(el => each(el, unwatch));
  })).observe(document.body, { childList: true });
  clear.addEventListener("change", () => lenses.forEach((L, el) => update(el)));
}
