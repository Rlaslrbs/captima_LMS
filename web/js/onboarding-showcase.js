/**
 * 문제노트 - 처음 오는 사람을 위한 소개 화면 (스크롤)
 * 과목 소개(실제 문제 예시) → 복습 → 학습 리포트 → 기기 이어 풀기 → 시작(동의)
 * 뒤 배경의 글자 격자는 마우스를 누른 채 움직일 때만 물방울처럼 번진다.
 */

import { S, api, createDevice, adoptDevice, hasDevice } from "./store.js";
import { toast, LS, esc } from "./util.js";   // LS는 util.js에 있다 (store.js는 내보내지 않음)
import { loadBackupFile } from "./backup.js";
import { mountScene } from "./logo-scene-core.js";   // 탐조등 화면과 같은 CAPTIMA 로고 글자 (로고만, 만질 수 있게)

// ─────────────────────────────────────────────────────────────
// 1. 배경 글자 격자 (움직이지 않는다. 화면 크기가 바뀔 때만 다시 그린다)
// ─────────────────────────────────────────────────────────────
const BG = "#000";
const BASE_TEXT = "rgba(150, 150, 160, 0.17)";
const SCRAMBLE_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!@#$%^&*()_+-=[]{}|;:,.<>?/~`λπ∑∫√∞≠≤≥";
const TOKENS = [
  "det A", "rank", "H0", "p-value", "t(n-1)", "SWOT", "MIS", "TPS", "EOQ", "SS", "σ²", "μ", "n-1",
  "정의", "적용", "구별", "조건", "오답", "별표", "해결", "D-day", "개념", "단원", "기출", "해설",
  "선형독립", "신뢰구간", "핵심 역량", "정보시스템", "자연선택", "재고", "가설검정"
];

class GlyphGrid {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.fontSize = 10;
    this.cellW = 8.5;
    this.cellH = 15;
    this.draw = this.draw.bind(this);
    this.draw();
    window.addEventListener("resize", this.draw);
  }

  draw() {
    const w = window.innerWidth, h = window.innerHeight, ctx = this.ctx;
    this.canvas.width = w * this.dpr;
    this.canvas.height = h * this.dpr;
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.font = `${this.fontSize}px ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace`;
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = BASE_TEXT;
    // 낱말(TOKENS)을 차례로 풀어 쓰고, 사이사이에 아무 글자를 섞는다
    let tokenIdx = 0, currToken = TOKENS[0], tokenCharIdx = 0;
    const cols = Math.ceil(w / this.cellW) + 2, rows = Math.ceil(h / this.cellH) + 2;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        let ch = " ";
        if (Math.random() < 0.65) {
          if (tokenCharIdx < currToken.length) ch = currToken[tokenCharIdx++];
          else { tokenCharIdx = 0; tokenIdx = (tokenIdx + 1) % TOKENS.length; currToken = TOKENS[tokenIdx]; }
        } else {
          ch = SCRAMBLE_CHARS[Math.floor(Math.random() * SCRAMBLE_CHARS.length)];
        }
        if (ch !== " ") ctx.fillText(ch, c * this.cellW, r * this.cellH + this.fontSize);
      }
    }
    ctx.restore();
  }

  destroy() { window.removeEventListener("resize", this.draw); }
}

// ─────────────────────────────────────────────────────────────
// 2. 과목 소개: 과목마다 실제 문제 하나 (data/import의 문제 그대로)
// ─────────────────────────────────────────────────────────────
const SAMPLES = [
  { short: "응용통계", name: "응용통계학", kind: "ox", ans: false,
    q: "If we construct 100 intervals, exactly 95 of them will contain μ.",
    why: "\"약\" 95개예요. 몇 개가 포함될지도 확률적으로 변해요." },
  { short: "생경론", name: "생산경영론", kind: "mc", ans: 2,
    q: "다음 중 핵심 역량(core competency)을 설명한 것은?",
    opts: ["조직 외부의 사건과 추세를 감시해 위협과 기회를 찾는 활동", "강점·약점·기회·위협을 내부와 외부로 나누어 정리하는 분석", "조직에 경쟁 우위를 주는 특별한 속성이나 능력", "조직이 이르려는 구체적인 성과 수준"],
    why: "핵심 역량 = 조직에 경쟁 우위를 주는 특별한 속성이나 능력(조직 내부의 것). 환경 탐색은 외부의 사건·추세를 감시하는 활동이고, SWOT 분석이 그 일반적인 방법이에요." },
  { short: "진인본", name: "진화와 인간 본성", kind: "ox", ans: false,
    q: "애벌레가 나비로 변태하는 것은 생물학적 진화의 한 예이다.",
    why: "진화 = 세대를 거쳐 생물 개체군 내의 형질(유전자 빈도)이 변하는 것. 변태는 한 개체 안의 변화이므로 진화가 아니에요. 판별 기준: ① 세대를 거쳤나 ② 개체군의 변화인가." },
  { short: "공학수학", name: "공학수학2 · 선형대수", kind: "ox", ans: false,
    q: "inconsistent한 시스템은 해가 두 개 이상이다.",
    why: "inconsistent = 해가 없음. 해가 하나 이상이면 consistent예요." },
  { short: "경정시", name: "경영정보시스템", kind: "ox", ans: false,
    q: "경영과학(OR)은 정보시스템에 대한 '행위적 접근'에 해당하는 학문 분야이다.",
    why: "경영과학·OR(의사결정 모형, 최적화 기법)과 컴퓨터과학은 기술적 접근이에요. 행위적 접근의 학문은 사회학, 심리학, 경제학이에요." }
];

// 서버 과목 목록(S.catalog)이 있으면 그걸 기준으로, 없으면(처음 접속 · 오프라인) 예시 과목만
function subjectList() {
  const courses = (S.catalog?.semesters || []).flatMap(s => s.courses);
  if (!courses.length) return SAMPLES.map(x => ({ short: x.short, name: x.name, problems: 0, color: null, sample: x }));
  return courses.map(c => ({ short: c.short, name: c.name, problems: c.problems, color: c.color, sample: SAMPLES.find(x => x.short === c.short) || null }));
}

// ─────────────────────────────────────────────────────────────
// 3. 소개 화면
// ─────────────────────────────────────────────────────────────

export function showOnboardingShowcase() {
  return new Promise((resolve) => {
    // 이미 쓰고 있는 사람이 다시 볼 때: 기기를 새로 만들면 기록이 끊기므로 시작 단계 대신 '돌아가기'만 둔다
    const replay = hasDevice();

    const wrap = document.createElement("div");
    wrap.className = "onb-showcase";
    wrap.id = "onbShowcase";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.setAttribute("aria-label", "문제노트 소개");

    wrap.innerHTML = `
      <canvas class="onb-scramble-canvas" id="onbCanvas" aria-hidden="true"></canvas>

      <header class="onb-header">
        <span class="onb-logo-text">문제노트</span>
        <div class="onb-header-actions">
          <button type="button" class="onb-skip-btn" id="onbSkipBtn">${replay ? "닫기" : "건너뛰기"}</button>
          ${replay ? "" : `<button type="button" class="onb-direct-start-btn" id="onbHeaderStartBtn">바로 시작하기</button>`}
        </div>
      </header>

      <nav class="onb-scroll-nav" aria-label="목차">
        <button class="onb-nav-dot is-active" data-target="hero" data-label="처음" aria-label="처음"></button>
        <button class="onb-nav-dot" data-target="feature-subjects" data-label="과목" aria-label="과목"></button>
        <button class="onb-nav-dot" data-target="feature-essay" data-label="서술형 채점" aria-label="서술형 채점"></button>
        <button class="onb-nav-dot" data-target="feature-review" data-label="복습" aria-label="복습"></button>
        <button class="onb-nav-dot" data-target="feature-report" data-label="학습 리포트" aria-label="학습 리포트"></button>
        <button class="onb-nav-dot" data-target="feature-report2" data-label="착각 진단" aria-label="착각 진단"></button>
        <button class="onb-nav-dot" data-target="feature-sync" data-label="이어 풀기" aria-label="이어 풀기"></button>
        <button class="onb-nav-dot" data-target="feature-start" data-label="시작" aria-label="시작"></button>
      </nav>

      <main class="onb-content">
        <section class="onb-section onb-hero" id="hero">
          <p class="onb-eyebrow">문제노트</p>
          <h1 class="onb-hero-title">풀수록 내 약점이<br>보이는 문제 풀이</h1>
          <p class="onb-hero-sub">로그인 없이 바로 풀어요. 틀린 문제는 모아서 다시 풀고,<br>어느 개념에서 막혔는지도 알려 줘요.</p>
          <div class="onb-hero-ctas">
            <button type="button" class="onb-btn-primary" id="onbExploreBtn">과목 둘러보기</button>
            ${replay ? "" : `<button type="button" class="onb-btn-secondary" id="onbHeroStartBtn">바로 시작하기</button>`}
          </div>
          <p class="onb-scroll-hint">아래로 스크롤해 보세요<span class="onb-drag-hint"> · 마우스를 누른 채 움직이면 배경에 물방울이 번져요</span></p>
        </section>

        <section class="onb-section" id="feature-subjects">
          <div class="onb-feature-grid">
            <div class="onb-feature-info onb-rv">
              <p class="onb-eyebrow">과목</p>
              <h2 class="onb-feature-title" id="onbSubjTitle">과목별로 문제를 풀어 볼 수 있어요</h2>
              <p class="onb-feature-desc">과목을 눌러 문제를 하나씩 풀어 보세요. 실제로 올라와 있는 문제예요.</p>
              <div class="onb-subjects" id="onbSubjects" role="tablist" aria-label="과목"></div>
            </div>
            <div class="onb-tile onb-rv" id="onbSample" style="--d:120ms"></div>
          </div>
        </section>


        <section class="onb-section" id="feature-essay">
          <div class="onb-feature-grid reverse">
            <div class="onb-tile onb-rv" id="onbEssay">
              <p class="onb-tile-cap">화면 예시 · 생산경영론 서술형</p>
              <p class="onb-q">Distinguish order qualifiers from order winners. Can the same attribute be both?</p>
              <p class="onb-ess-lab">내 답안</p>
              <p class="onb-ess-ans">Order qualifier는 구매 후보가 되기 위한 최소 기준이고, order winner는 경쟁사보다 낫다고 느끼게 하는 특성이에요. 가격이나 품질은 상황에 따라 둘 다 될 수 있어요.</p>
              <button type="button" class="onb-ess-btn" id="onbEssBtn">AI 채점 도우미로 확인하기</button>
              <ul class="onb-ess-pts" id="onbEssPts">
                <li data-v="covered"><span class="onb-ess-mark">✓</span><span>Qualifier = minimum standard</span><em>들어감</em></li>
                <li data-v="covered"><span class="onb-ess-mark">✓</span><span>Winner = better than competition</span><em>들어감</em></li>
                <li data-v="missing"><span class="onb-ess-mark">✕</span><span>Qualify first, then win</span><em>빠짐</em></li>
                <li data-v="partial"><span class="onb-ess-mark">△</span><span>price/delivery/quality는 둘 다 가능</span><em>애매함</em></li>
              </ul>
              <div class="onb-ess-res" id="onbEssRes" hidden>
                <b>일부 부족</b><small>참고용 · 최종 판정은 직접 해 주세요</small>
                <p>먼저 자격을 갖춰야 주문을 따낼 수 있다는 순서가 빠졌어요. 가격 외에 납기도 함께 적어 보세요.</p>
              </div>
            </div>
            <div class="onb-feature-info onb-rv" style="--d:120ms">
              <p class="onb-eyebrow">서술형 채점</p>
              <h2 class="onb-feature-title">서술형 답안도<br>포인트별로 확인해요</h2>
              <p class="onb-feature-desc">답안을 쓰고 AI 채점 도우미를 누르면, 모범 답안과 채점 포인트에 견줘 들어간 것과 빠진 것을 짚어 줘요. 점수가 아니라 참고용이고, 맞았는지는 내가 직접 정해요.</p>
              <ul class="onb-feature-bullets">
                <li>쓴 답안은 저장되지 않고, 오답일 때만 오답노트에 남아요</li>
                <li>처음 쓸 때 동의를 받아요. 답안이 Google Gemini로 보내지니 이름 같은 개인 정보는 쓰지 마세요</li>
                <li>남용을 막으려고 시간당 사용 횟수에 한도가 있어요</li>
              </ul>
            </div>
          </div>
        </section>

        <section class="onb-section" id="feature-review">
          <div class="onb-feature-grid flip">
            <div class="onb-tile onb-rv">
              <p class="onb-tile-cap">화면 예시</p>
              <div class="onb-rv-row"><span class="onb-pill onb-pill-w">오답</span><span>100개 구간 중 정확히 95개가 μ를 포함한다</span></div>
              <div class="onb-rv-row"><span class="onb-pill onb-pill-s">별표</span><span>inconsistent한 시스템은 해가 두 개 이상이다</span></div>
              <div class="onb-rv-row"><span class="onb-pill onb-pill-ok">해결</span><span>애벌레의 변태는 진화의 한 예이다</span></div>
              <div class="onb-rv-foot"><span>다시 풀어 해결</span><b>1 / 3</b></div>
              <div class="onb-track"><i style="--w:33%"></i></div>
            </div>
            <div class="onb-feature-info onb-rv" style="--d:120ms">
              <p class="onb-eyebrow">복습</p>
              <h2 class="onb-feature-title">틀린 문제는 모아서<br>다시 풀어요</h2>
              <p class="onb-feature-desc">오답과 별표를 친 문제만 따로 모여요. 다시 풀어서 맞히면 해결로 바뀌어요.</p>
              <ul class="onb-feature-bullets">
                <li>풀이 기록은 과목마다 따로 쌓여요</li>
                <li>별표를 쳐 둔 문제만 골라 다시 풀 수 있어요</li>
                <li>시험일을 정해 두면 남은 날이 D-day로 보여요</li>
              </ul>
            </div>
          </div>
        </section>

        <section class="onb-section" id="feature-report">
          <div class="onb-feature-grid reverse flip">
            <div class="onb-feature-info onb-rv">
              <p class="onb-eyebrow">학습 리포트</p>
              <h2 class="onb-feature-title">어디까지 알고,<br>어디서 막혔는지</h2>
              <p class="onb-feature-desc">푼 기록으로 개념마다 어디까지 아는지 네 단계로 보여 줘요. 막대가 깊이 갈수록 빨강에서 연두로 바뀌고, 동그라미가 처음 막힌 단계예요.</p>
              <ol class="onb-depth">
                <li style="--c:#ff9fa1"><i></i><b>정의</b><span>뜻과 성질을 알아요 · "두 행을 바꾸면 행렬식 부호가 바뀐다"</span></li>
                <li style="--c:#ffc29c"><i></i><b>적용</b><span>문제에 써서 풀 수 있어요 · 행 연산으로 행렬식 계산하기</span></li>
                <li style="--c:#d8ef9a"><i></i><b>구별</b><span>헷갈리는 이웃 개념과 가려내요 · span과 affine 결합</span></li>
                <li style="--c:#9fe3a4"><i></i><b>조건</b><span>언제 성립하지 않는지 알아요 · 블록 행렬에 2×2 공식을 그대로 쓰면 안 되는 경우</span></li>
              </ol>
              <ul class="onb-feature-bullets">
                <li>맨 위에서 잘 앎 · 더 다지기 · 착각 · 판단 전이 몇 개인지 한눈에 보여요</li>
                <li>중간 · 기말 범위 단원을 고르면 그 범위만으로 따로 뽑아요</li>
              </ul>
            </div>
            <div class="onb-tile onb-rv ins onb-ins" style="--d:120ms">
              <p class="onb-tile-cap">예시 리포트 · 공학수학 · 중간 범위</p>
              <div class="exbar ins-scope" aria-hidden="true"><div class="seg ex-seg"><span class="ex-t">전체</span><span class="ex-t" aria-selected="true">중간</span><span class="ex-t">기말</span></div></div>
              <div class="ins-card ins-sum"><p class="ins-sumt">한눈에 보기 · 세부 포인트 24개</p>
                <div class="ins-stack" role="img" aria-label="잘 앎 9개, 더 다지기 6개, 착각·확인 2개, 판단 전 7개"><i class="ok" style="flex:9"></i><i class="hl" style="flex:6"></i><i class="red" style="flex:2"></i><i class="mute" style="flex:7"></i></div>
                <ul class="ins-sl"><li class="ok"><i></i><span>잘 앎</span><b>9</b></li><li class="hl"><i></i><span>더 다지기</span><b>6</b></li><li class="red"><i></i><span>착각·확인</span><b>2</b></li><li class="mute"><i></i><span>판단 전</span><b>7</b></li></ul>
              </div>
              <div class="ins-card">
                <div class="ins-meta"><span class="ins-b hl ol">다지기</span><span class="ins-n">근거 20문제</span></div>
                <h3 class="ins-u">행렬식 계산과 행 연산</h3>
                <p class="ins-path">행렬식 › 행렬식의 정의와 성질</p>
                <div class="ins-depth lv2" role="img" aria-label="정의 맞힘, 적용 일부 틀림, 구별 안 풀어 봄, 조건 일부 틀림 · 적용에서 막힘"><span class="ins-trk lv2" style="--w:37.5"><i style="width:37.5%"></i><b class="at" style="left:37.5%"></b></span><div class="ins-tl"><span class="pass">정의</span><span class="at">적용<small>여기서 막힘</small></span><span class="none">구별</span><span class="">조건</span></div></div>
                <p class="ins-fact">정의 문제 3개 맞힘 · 적용 문제 14개 일부 틀림 · 조건 문제 3개 일부 틀림</p>
              </div>
              <div class="ins-card">
                <div class="ins-meta"><span class="ins-b ok">확실</span><span class="ins-n">근거 6문제</span></div>
                <h3 class="ins-u">행렬 곱의 비가환성</h3>
                <p class="ins-path">행렬 연산의 정의와 성질</p>
                <div class="ins-depth lv3" role="img" aria-label="정의 안 풀어 봄, 적용 맞힘, 구별 맞힘, 조건 안 풀어 봄"><span class="ins-trk lv3" style="--w:62.5"><i style="width:62.5%"></i><b class="" style="left:62.5%"></b></span><div class="ins-tl"><span class="none">정의</span><span class="pass">적용</span><span class="pass">구별</span><span class="none">조건</span></div></div>
              </div>
            </div>
          </div>
        </section>

        <section class="onb-section" id="feature-report2">
          <div class="onb-feature-grid flip">
            <div class="onb-tile onb-rv ins onb-ins">
              <p class="onb-tile-cap">예시 · 착각 카드와 근거</p>
              <div class="ins-card ins-pt">
                <div class="ins-meta"><span class="ins-b red">착각</span><span class="ins-n">근거 3문제</span></div>
                <h3 class="ins-u">알고 있다고 착각하고 있어요</h3>
                <p class="ins-path">일차결합 › span과 원점</p>
                <p class="ins-d">span을 c+d=1인 affine 결합과 섞고 있어요. 서로 다른 2문제에서 같은 생각으로 골랐어요.</p>
                <div class="ins-depth lv3" role="img" aria-label="정의 맞힘, 적용 안 풀어 봄, 구별 틀림, 조건 안 풀어 봄 · 구별에서 막힘"><span class="ins-trk lv3" style="--w:62.5"><i style="width:62.5%"></i><b class="at" style="left:62.5%"></b></span><div class="ins-tl"><span class="pass">정의</span><span class="none">적용</span><span class="at">구별<small>여기서 막힘</small></span><span class="none">조건</span></div></div>
                <ol class="ins-chain" aria-label="근거 문제">
                  <li class="ins-cr ok"><span class="ins-crk">맞힘</span><span class="ins-chip"><b>ox-3</b><small class="ins-cs">정의</small></span><span class="ins-cra">c+d=1이면 원점을 지나지 않는 직선</span></li>
                  <li class="ins-step"><span aria-hidden="true">↓</span>바뀐 점: affine 결합 → 모든 선형결합</li>
                  <li class="ins-cr no"><span class="ins-crk">틀림</span><span class="ins-chip hid"><b>ox-1</b><small class="ins-cs">구별</small></span><span class="ins-cra">고른 답 X · 선형결합 전체는 원점을 지나는 평면</span><span class="ins-crw">span도 원점을 지나지 않는다고 생각함</span></li>
                  <li class="ins-step"><span aria-hidden="true">↓</span>같은 생각으로 또 · 다음 날</li>
                  <li class="ins-cr no"><span class="ins-crk">틀림</span><span class="ins-chip hid"><b>확인 문제</b><small class="ins-cs">구별</small></span><span class="ins-cra">고른 답 ⓑ</span></li>
                </ol>
                <p class="ins-cue"><b>풀 때</b><span>계수에 제한(c+d=1)이 있는지부터 보기</span></p>
                <p class="ins-lockt">바르게 보면 · 다시 풀어 맞히면 열려요</p>
                <div class="ins-acts"><span class="ins-go">같은 함정, 다른 문제 · 4 ›</span></div>
              </div>
              <div class="ins-card">
                <div class="ins-meta"><span class="ins-b mute">보류</span><span class="ins-n">근거 1문제</span></div>
                <h3 class="ins-u">판단 보류</h3>
                <p class="ins-path">고유값 › 고유벡터의 기하적 의미</p>
                <p class="ins-d">아직 1문제만 풀었어요. 아래 문제를 풀면 깊이를 알 수 있어요.</p>
                <div class="ins-acts"><span class="ins-go">적용·구별 수준을 확인할 문제 · 2 ›</span></div>
              </div>
              <span class="btn pri lg ins-start onb-ins-today">오늘의 복습 시작 · 8문제 · 약 12분</span>
            </div>
            <div class="onb-feature-info onb-rv" style="--d:120ms">
              <p class="onb-eyebrow">학습 리포트 · 착각 진단</p>
              <h2 class="onb-feature-title">아는 줄 알았던 것을<br>근거와 함께 짚어요</h2>
              <p class="onb-feature-desc">익숙한 문제는 맞히는데 살짝 바꾼 문제를 같은 생각으로 또 틀리면, 그 생각을 착각으로 짚어 줘요. 어떤 문제에서 어떻게 골랐는지 근거가 늘 함께 나와요.</p>
              <ul class="onb-feature-bullets">
                <li>서로 다른 문제 2개 이상에서 같은 틀린 생각이 나와야 "착각"이라고 해요. 한 번뿐이면 "~일 수 있어요"라고 하고 확인 문제를 골라 줘요</li>
                <li>근거가 모자란 개념은 판단을 미루고, 판단에 가장 도움이 되는 문제를 권해요</li>
                <li>너무 빨리 넘긴 답과 연달아 누른 답은 빼고 판단해요</li>
                <li>정답과 해설은 다시 풀어 맞힌 뒤에 열려요</li>
                <li>오늘의 복습은 확인 문제를 먼저, 그다음 한 단계 위로 넓히는 문제와 고친 문제 다시 보기로 골라 줘요</li>
              </ul>
            </div>
          </div>
        </section>

        <section class="onb-section" id="feature-sync">
          <div class="onb-feature-grid flip">
            <div class="onb-tile onb-rv">
              <p class="onb-tile-cap">예시</p>
              <div class="onb-sync-visual">
                <div class="onb-device"><b>노트북</b><small>풀던 기록</small></div>
                <div class="onb-sync-line" aria-hidden="true"></div>
                <div class="onb-device"><b>폰</b><small>이어서 풀기</small></div>
              </div>
              <div class="onb-code" aria-label="6자리 코드 예시">
                ${[4, 8, 2, 9, 1, 7].map(n => `<span>${n}</span>`).join("")}
              </div>
            </div>
            <div class="onb-feature-info onb-rv" style="--d:120ms">
              <p class="onb-eyebrow">이어 풀기</p>
              <h2 class="onb-feature-title">다른 기기에서도<br>이어서 풀어요</h2>
              <p class="onb-feature-desc">회원가입이 없어서 이름도 이메일도 받지 않아요. 기록 모으기에 동의하면 6자리 코드로 폰과 노트북을 이어 쓸 수 있어요.</p>
              <ul class="onb-feature-bullets">
                <li>인터넷이 끊겨도 기록은 이 기기에 먼저 저장돼요</li>
                <li>코드는 마이페이지에서 만들어요</li>
                <li>브라우저를 지워도 기록 열쇠가 있으면 되살릴 수 있어요</li>
              </ul>
            </div>
          </div>
        </section>

        <section class="onb-section onb-final-section" id="feature-start">
          <h2 class="onb-hero-title onb-final-title onb-rv">${replay ? "소개는 여기까지예요" : "이제 풀어 볼까요?"}</h2>
          <p class="onb-hero-sub onb-rv" style="--d:80ms">${replay ? "원래 화면으로 돌아가요." : "학년과 닉네임은 안 골라도 돼요."}</p>

          <div class="onb-tile onb-card-final onb-rv" style="--d:160ms">
            ${replay ? `<button type="button" class="onb-submit-btn" id="onbCloseBtn">돌아가기</button>` : `
            <form id="onbFinalForm">
              <div class="onb-form-group">
                <label class="onb-form-label">
                  <span>몇 학년이에요?</span>
                  <small>(선택, 둘러보기가 그 학년부터 열려요)</small>
                </label>
                <div class="onb-grade-seg" role="radiogroup" aria-label="학년">
                  <label><input type="radio" name="onbYear" value="1"><span>1학년</span></label>
                  <label><input type="radio" name="onbYear" value="2"><span>2학년</span></label>
                  <label><input type="radio" name="onbYear" value="3"><span>3학년</span></label>
                  <label><input type="radio" name="onbYear" value="4"><span>4학년</span></label>
                  <label><input type="radio" name="onbYear" value="ge"><span>교양만</span></label>
                </div>
              </div>

              <div class="onb-form-group">
                <label class="onb-form-label" for="onbNickInput">
                  <span>닉네임</span>
                  <small>(선택, 제보할 때 표시)</small>
                </label>
                <input type="text" id="onbNickInput" class="onb-input-text" maxlength="20" placeholder="예: 경영 22" autocomplete="off">
              </div>

              <div class="onb-form-group">
                <details class="onb-privacy-box">
                  <summary>모으는 것과 모으지 않는 것</summary>
                  <p><b>모으는 것</b> 문제별 정답 여부 · 고른 답이나 쓴 답 · 풀이 시간 · 화면 크기와 기기 종류(폰/PC) · 오류 제보 내용</p>
                  <p><b>모으지 않는 것</b> 이름 · 이메일 · 학번 · 위치 · 연락처. 동의는 마이페이지에서 언제든 끌 수 있어요.</p>
                </details>
              </div>

              <div class="onb-action-stack">
                <button type="submit" class="onb-submit-btn">동의하고 시작하기</button>
                <button type="button" class="onb-local-btn" id="onbLocalBtn">동의하지 않고 시작 <small>기록은 이 브라우저에만 저장돼요</small></button>
              </div>

              <div class="onb-restore-link">
                <button type="button" class="onb-restore-toggle" id="onbRestoreToggle">이미 쓰던 기록이 있나요? 코드나 기록 열쇠로 가져오기</button>
                <div class="onb-restore-form" id="onbRestoreForm" hidden>
                  <input type="text" id="onbRestoreCode" class="onb-input-text" placeholder="6자리 코드 또는 기록 열쇠" autocomplete="off" autocapitalize="off" spellcheck="false">
                  <button type="button" class="onb-restore-btn" id="onbRestoreBtn">가져오기</button>
                </div>
                <button type="button" class="onb-restore-toggle" id="onbFileBtn">저장해 둔 기록 파일로 가져오기</button>
                <input type="file" id="onbFile" accept=".json,application/json" hidden>
              </div>
            </form>`}
          </div>
        </section>
      </main>
    `;

    document.body.appendChild(wrap);
    document.documentElement.classList.add("onb-lock");

    const $ = s => wrap.querySelector(s);
    const goTo = id => $("#" + id)?.scrollIntoView({ behavior: "smooth" });

    // ───────── 배경 격자 (움직이지 않는다) ─────────
    const grid = new GlyphGrid($("#onbCanvas"));
    // CAPTIMA 로고만 글자로, 원래 로고 색으로 (빛기둥·낙엽 없음). 휘저으면 흩어졌다 돌아오고, 누르면 터진다. 소개 글이 읽히게 조금 어둡게
    const logo = mountScene(wrap, { before: wrap.querySelector(".onb-header"), logo: true, color: "image", dim: .6, burst: true, auto: true });

    // ───────── 스크롤: 목차 점 + 떠오르며 나타나기 + 로고 옅어지기 ─────────
    const sections = wrap.querySelectorAll(".onb-section");
    const navDots = wrap.querySelectorAll(".onb-nav-dot");
    const scene = wrap.querySelector(".spot-scene");
    let logoA = "1.00";
    const onScroll = () => {
      const scrollY = wrap.scrollTop;
      const h = window.innerHeight;
      // 로고는 첫 화면에서 또렷하고, 한 화면 내려가면 60%까지 옅어진다 (뒤 글과 유리 타일의 글이 먼저 읽히게). 값이 바뀔 때만 캔버스 하나에
      const a = (1 - .4 * Math.min(1, scrollY / h)).toFixed(2);
      if (scene && a !== logoA) { logoA = a; scene.style.opacity = a; }
      sections.forEach((sec, idx) => {
        const top = sec.offsetTop;
        if (scrollY >= top - h * 0.45 && scrollY < top + sec.offsetHeight - h * 0.45) {
          navDots.forEach(d => d.classList.remove("is-active"));
          navDots[idx]?.classList.add("is-active");
        }
      });
    };
    wrap.addEventListener("scroll", onScroll, { passive: true });
    navDots.forEach(dot => dot.addEventListener("click", () => goTo(dot.dataset.target)));

    const io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
    }), { root: wrap, threshold: 0.18 });
    wrap.querySelectorAll(".onb-rv").forEach(el => io.observe(el));

    // ───────── 과목 소개: 과목 목록 + 문제 하나 풀어 보기 ─────────
    const list = subjectList();
    const total = list.reduce((n, c) => n + c.problems, 0);
    if (total) $("#onbSubjTitle").innerHTML = `지금 ${list.length}과목,<br>${total.toLocaleString("ko-KR")}문제가 있어요`;
    let cur = 0;

    function renderSubjects() {
      $("#onbSubjects").innerHTML = list.map((c, i) => `
        <button type="button" role="tab" class="onb-subj" data-i="${i}" aria-selected="${i === cur}">
          <i class="onb-subj-dot" style="background:${esc(c.color?.dark || "#2997ff")}"></i>
          <span class="onb-subj-name">${esc(c.name)}</span>
          <span class="onb-subj-n">${c.problems ? c.problems.toLocaleString("ko-KR") + "문제" : ""}</span>
        </button>`).join("");
    }

    function renderSample() {
      const c = list[cur], x = c.sample;
      const box = $("#onbSample");
      if (!x) {
        box.innerHTML = `<p class="onb-tile-cap">${esc(c.name)}</p><p class="onb-q">시작한 뒤 둘러보기에서 이 과목을 열어 보세요.</p>`;
        return;
      }
      const choices = x.kind === "ox" ? ["O", "X"] : x.opts;
      const right = x.kind === "ox" ? (x.ans ? 0 : 1) : x.ans;
      box.innerHTML = `
        <p class="onb-tile-cap">${esc(c.name)} · ${x.kind === "ox" ? "O/X" : "객관식"}</p>
        <p class="onb-q">${esc(x.q)}</p>
        <div class="onb-opts ${x.kind}">${choices.map((t, i) => `<button type="button" class="onb-opt" data-i="${i}">${esc(t)}</button>`).join("")}</div>
        <div class="onb-why" hidden><b></b><p>${esc(x.why)}</p></div>`;
      box.dataset.right = right;
      box.dataset.label = x.kind === "ox" ? choices[right] : String(right + 1) + "번";
    }

    function answer(btn) {
      const box = $("#onbSample");
      if (box.dataset.done) return;
      box.dataset.done = "1";
      const pick = +btn.dataset.i, right = +box.dataset.right;
      box.querySelectorAll(".onb-opt").forEach(b => {
        b.disabled = true;
        if (+b.dataset.i === right) b.classList.add("good");
      });
      if (pick !== right) btn.classList.add("bad");
      const why = box.querySelector(".onb-why");
      why.querySelector("b").textContent = pick === right ? "맞아요" : `정답은 ${box.dataset.label}예요`;
      why.hidden = false;
      if (pick === right) {
        const flash = document.createElement("div");
        flash.className = "onb-flash";
        flash.addEventListener("animationend", () => flash.remove());
        wrap.append(flash);
      }
    }

    $("#onbSubjects").addEventListener("click", e => {
      const b = e.target.closest(".onb-subj"); if (!b) return;
      cur = +b.dataset.i;
      delete $("#onbSample").dataset.done;
      renderSubjects(); renderSample();
    });
    $("#onbSample").addEventListener("click", e => {
      const b = e.target.closest(".onb-opt"); if (b) answer(b);
    });
    renderSubjects(); renderSample();

    // ───────── 서술형 채점 예시: 누르면 포인트가 하나씩 채점돼 나온다 (화면 예시라 서버를 부르지 않는다) ─────────
    const essBtn = $("#onbEssBtn");
    essBtn.addEventListener("click", () => {
      essBtn.disabled = true;
      essBtn.textContent = "채점 중…";
      const pts = [...wrap.querySelectorAll("#onbEssPts li")];
      pts.forEach((li, i) => setTimeout(() => li.classList.add("on"), 500 + i * 450));
      setTimeout(() => {
        $("#onbEssRes").hidden = false;
        essBtn.textContent = "다시 보기";
        essBtn.disabled = false;
        essBtn.onclick = () => {
          pts.forEach(li => li.classList.remove("on"));
          $("#onbEssRes").hidden = true;
          essBtn.textContent = "AI 채점 도우미로 확인하기";
          essBtn.onclick = null;
        };
      }, 500 + pts.length * 450 + 200);
    }, { once: true });

    // ───────── 버튼 ─────────
    $("#onbExploreBtn")?.addEventListener("click", () => goTo("feature-subjects"));
    $("#onbHeroStartBtn")?.addEventListener("click", () => goTo("feature-start"));
    $("#onbHeaderStartBtn")?.addEventListener("click", () => goTo("feature-start"));

    const finish = () => {
      window.removeEventListener("keydown", onKeyDown);
      io.disconnect();
      wrap.classList.remove("is-active");
      setTimeout(() => {
        grid.destroy();
        logo.destroy();
        wrap.remove();
        document.documentElement.classList.remove("onb-lock");
        resolve();
      }, 500);
    };
    // 처음 오는 사람은 동의를 거쳐야 하므로 건너뛰기 · Esc는 동의 단계로만 보낸다. 다시 보는 사람은 그냥 닫는다.
    const skip = () => (replay ? finish() : goTo("feature-start"));
    const onKeyDown = e => { if (e.key === "Escape") skip(); };
    window.addEventListener("keydown", onKeyDown);
    $("#onbSkipBtn").addEventListener("click", skip);
    $("#onbCloseBtn")?.addEventListener("click", finish);

    // ───────── 시작 (처음 오는 사람만) ─────────
    const pickYear = () => {
      const yr = wrap.querySelector('input[name="onbYear"]:checked');
      if (yr) LS.set("browseYear", yr.value);
    };
    const nick = () => ($("#onbNickInput")?.value || "").trim();

    const form = $("#onbFinalForm");
    if (form) {
      form.addEventListener("submit", async e => {
        e.preventDefault();
        const btn = wrap.querySelector(".onb-submit-btn");
        btn.disabled = true;
        pickYear();
        await createDevice({ consent: true, nickname: nick() });
        finish();
        toast("고마워요! 이제 과목을 담아 볼까요?", "ok");
      });

      $("#onbLocalBtn").addEventListener("click", async e => {
        e.currentTarget.disabled = true;
        pickYear();
        await createDevice({ consent: false, nickname: nick() });
        finish();
        toast("시작해요! 과목을 담아 볼까요?", "ok");
      });

      const restoreForm = $("#onbRestoreForm"), restoreInput = $("#onbRestoreCode");
      $("#onbRestoreToggle").addEventListener("click", () => {
        restoreForm.hidden = !restoreForm.hidden;
        if (!restoreForm.hidden) restoreInput.focus();
      });
      $("#onbFileBtn").addEventListener("click", () => $("#onbFile").click());
      $("#onbFile").addEventListener("change", async e => {
        const file = e.target.files && e.target.files[0]; e.target.value = "";
        if (await loadBackupFile(file)) finish();
      });
      $("#onbRestoreBtn").addEventListener("click", async () => {
        const v = restoreInput.value.trim();
        const isKey = /^[A-Za-z0-9_-]{16,64}$/.test(v);
        if (!/^\d{6}$/.test(v) && !isKey) { toast("6자리 코드나 기록 열쇠를 입력해 주세요", "bad"); return; }
        try {
          const r = await api("POST", "/api/transfer/claim", isKey ? { key: v } : { code: v });
          await adoptDevice(r.device_id);
          finish();
          toast("기록을 가져왔어요. 이제 두 기기에서 같은 기록을 써요.", "ok");
        } catch (err) { toast(err.status ? err.message : "인터넷 연결을 확인해 주세요", "bad"); }
      });
    }

    requestAnimationFrame(() => wrap.classList.add("is-active"));
  });
}
