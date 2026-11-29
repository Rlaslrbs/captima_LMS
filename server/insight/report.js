// 학습 리포트: 기기·과목별 '뽑은' 리포트 한 장 (결정 7). 계산은 web/js/insight-engine.js (화면과 같은 파일)의 buildReport 하나.
// - 보기(GET)는 계산하지 않는다: 저장한 insight 행 + 그 뒤에 쌓인 새 기록 수(since) + 뽑을 수 있는지(can_make)
// - 뽑기(POST)만 엔진을 돌린다. 지문(fp)이 그대로면 같은 리포트를 돌려주고, 바뀌었으면 그 행 하나를 덮어쓴다 (지난 리포트는 남기지 않는다)
// - 시험 범위(exam = mid | final): 학생이 고른 단원(exam_scope)만으로 따로 뽑아 insight_scope에 둔다. 과목 전체는 insight 그대로
import { db, J, now, v2Ready } from "../db.js";
import { buildReport } from "../../web/js/insight-engine.js";
import { PARAMS } from "./params.js";
import { courseCtx, ctxKey, scopedCtx, useContentVer } from "./ctx.js";
import { aiOn, startDiag, aiPending } from "./aidiag.js";
import { loadRaw, fingerprint } from "./evidence.js";
import { relatedOn, graphFor } from "./graph.js";

let Packed = null;
/** server.js가 켤 때 한 번: 응답 묶음 클래스(Packed)와 관리자 쓰기 횟수(contentVer)를 읽는 함수 */
export function initInsight(o) { Packed = o.Packed; if (o.contentVer) useContentVer(o.contentVer); }

export const kstDay = (t = Date.now()) => Math.floor((t + 9 * 3600e3) / 864e5);
export const EXAMS = ["mid", "final"];
const TYPE = "application/json; charset=utf-8";
const Q = {}, st = (k, sql) => Q[k] ||= db.prepare(sql);
const LRU = new Map(), MAX = 300;        // "기기|과목|시험" → { sig, pk }: 같은 행·같은 새 기록 수면 압축본·ETag를 다시 쓴다
const ANS = "'answer_submit','idk'";

/** 학생이 고른 시험 범위 단원. 고르지 않았으면 null */
export function scopeOf(deviceId, cid, exam) {
  const r = st("scope", "SELECT chapters FROM exam_scope WHERE device_id = ? AND course_id = ? AND exam = ?").get(deviceId, cid, exam);
  const chs = r ? J(r.chapters, []) : [];
  return Array.isArray(chs) && chs.length ? chs.map(String) : null;
}
/** 시험 범위가 있으면 범위 묶음, 없으면 과목 전체. key에는 범위 단원까지 넣어 범위가 바뀌면 지문이 바뀐다 */
function view(cid, exam, chs, key = ctxKey(cid)) {
  const base = courseCtx(cid, key); if (!base) return { ctx: null, key };
  if (!exam) return { ctx: base, key };
  const ctx = scopedCtx(base, chs);
  return { ctx, key: ctx.key, base };
}

/** 새로 계산한 리포트 (캐시·저장 없이). 없는 과목·숨긴 과목이면 null. 시험·관리자 미리보기도 쓴다 */
export function buildDoc(deviceId, cid, day = kstDay(), key = ctxKey(cid), fp = fingerprint(deviceId, cid, key, day), raw = loadRaw(deviceId, cid), exam = null, chs = null) {
  const V = view(cid, exam, chs, key), ctx = V.ctx; if (!ctx || !ctx.visible) return null;
  raw.fp = fp;
  if (relatedOn(cid)) raw.graph = graphFor(cid, V.base || ctx, deviceId, day);   // 연관 개념 (RELATED.md, 과목 스위치 기본 꺼짐). 그래프는 과목 전체로
  const det = buildReport(raw, ctx, PARAMS, day);
  return exam ? { ...det, exam, scope: chs } : det;
}

/** 뽑을 만큼 풀었는가: 색인 집계 둘로 엔진 문턱(gate: n_eff·단원 수)을 어림한다 (엔진을 돌리지 않음). 첫 풀이 1 · 다시 풀기 0.5 · 예전 기록 0.6. chs: 시험 범위 단원만 */
export function gate(deviceId, cid, chs = null) {
  const G = PARAMS.gate, W = PARAMS.w, chMap = new Map(), seen = new Set(), keep = chs ? new Set(chs) : null;
  const add = (ch, pid) => (chMap.get(ch) || chMap.set(ch, new Set()).get(ch)).add(pid);
  let n = 0, events = 0;
  for (const r of st("gev", `SELECT e.problem_id pid, ch.key ch, COUNT(*) n FROM event e JOIN problem p ON p.id = e.problem_id JOIN chapter ch ON ch.id = p.chapter_id
      WHERE e.device_id = ? AND e.type IN (${ANS}) AND p.course_id = ? AND p.status = 'published' GROUP BY e.problem_id`).all(deviceId, cid)) {
    if (keep && !keep.has(r.ch)) continue;
    n += W.first + W.retry * (r.n - 1); events += r.n; seen.add(r.pid); add(r.ch, r.pid);
  }
  for (const r of st("gpr", `SELECT pr.problem_id pid, ch.key ch FROM progress pr JOIN problem p ON p.id = pr.problem_id JOIN chapter ch ON ch.id = p.chapter_id
      WHERE pr.device_id = ? AND p.course_id = ? AND p.status = 'published'`).all(deviceId, cid)) if (!seen.has(r.pid) && (!keep || keep.has(r.ch))) { n += W.legacy; add(r.ch, r.pid); }
  const have = { n_eff: Math.round(n * 10) / 10, events, chapters: [...chMap.values()].filter(s => s.size >= G.chItems).length };
  const need = { n_eff: G.n_eff, chapters: Math.min(G.chapters, chs ? chs.length : G.chapters) };   // 범위가 좁으면 단원 수 문턱도 범위 단원 수까지만
  return { can_make: have.n_eff >= need.n_eff && have.chapters >= need.chapters, have, need };
}
/** 리포트를 뽑은 뒤 새로 쌓인 답 수 (answer_submit·idk, 행 번호 > 뽑을 때의 마지막 번호). chs: 시험 범위 단원만 */
function since(deviceId, cid, rid, chs = null) {
  if (!chs) return st("since", `SELECT COUNT(*) n FROM event e JOIN problem p ON p.id = e.problem_id
    WHERE e.device_id = ? AND e.type IN (${ANS}) AND e.rowid > ? AND p.course_id = ?`).get(deviceId, rid || 0, cid).n;
  const keep = new Set(chs);
  return st("sinceCh", `SELECT ch.key ch, COUNT(*) n FROM event e JOIN problem p ON p.id = e.problem_id JOIN chapter ch ON ch.id = p.chapter_id
    WHERE e.device_id = ? AND e.type IN (${ANS}) AND e.rowid > ? AND p.course_id = ? GROUP BY ch.key`).all(deviceId, rid || 0, cid)
    .reduce((s, r) => s + (keep.has(r.ch) ? r.n : 0), 0);
}
const COLS = `fp, det, updated_at, json_extract(det, '$.ev_rid') rid, json_extract(det, '$.made_at') made_at, json_extract(det, '$.dfp') dfp, json_extract(det, '$.v2.on') v2on, state`;
const rowOf = (deviceId, cid, exam = null) => exam
  ? st("rowEx", `SELECT ${COLS}, NULL narr FROM insight_scope WHERE device_id = ? AND course_id = ? AND exam = ? AND json_extract(det, '$.made_at') IS NOT NULL`).get(deviceId, cid, exam)
  : st("row", `SELECT ${COLS}, narr FROM insight WHERE device_id = ? AND course_id = ? AND json_extract(det, '$.made_at') IS NOT NULL`).get(deviceId, cid);

/** 뽑은 뒤 풀이 기록이 바뀌었는가 (답 기록 없이도: 기록 지우고 다시 풀기·채점 수정). 뽑을 때의 기록 지문(dfp)과 지금 것을 견준다. 문제 내용·서버 판 바뀜은 세지 않는다 */
const staleOf = (deviceId, cid, row) => row.dfp != null && row.dfp !== fingerprint(deviceId, cid, null);
/** v2가 켜지기 전에 뽑은 리포트인가: 과목은 v2가 켜졌는데 저장본의 v2.on이 켜짐이 아니다. 다시 뽑으면 v2.on이 켜져 사라진다 */
const upgradeOf = (cid, row) => row.v2on !== 1 && v2Ready(cid);
// 잠금 리포트를 뽑은 뒤 새로 풀지도 않았고 기록도 안 바뀌었으면, 어림 문턱을 넘었어도 엔진이 이미 '아직'이라고 한 것이다
const canMake = (g, row, n, stale) => g.can_make && !(row.state === "locked" && n === 0 && !stale);

// 화면(프론트엔드) 모양: {id, kind, point?, wrong, depth?, fix, evidence:[{pid, ext, ok}]} — 검증한 칸만
const aiCard = f => ({ id: f.id, kind: "illusion", ...(f.concept && f.concept.src === "facet" && f.concept.code ? { point: f.concept.code } : {}),
  concept: f.concept ? f.concept.name : null, wrong: f.belief, fix: [f.truth, f.cue].filter(Boolean).join(" → "), chosen: f.chosen, evidence: [{ pid: f.pid, ext: f.ext, ok: false }] });
// 저장한 리포트 글 끝에 since·stale·can_make를 붙인다 (다시 읽어 풀지 않음). 같은 행·같은 값이면 지난 Packed를 그대로
function packRow(deviceId, cid, row, exam = null, chs = null) {
  const n = since(deviceId, cid, row.rid, chs), stale = staleOf(deviceId, cid, row), up = upgradeOf(cid, row), can = canMake(gate(deviceId, cid, chs), row, n, stale || up);
  const k = deviceId + "|" + cid + "|" + (exam || "") + "|" + (chs ? chs.join(",") : "");
  // 2단계 AI 진단 (DECISIONS #10): 과목 전체 리포트에만. 같은 리포트(fp)에 붙은 것만 "ai"로. 도는 중이면 {state:"pending"}, 스위치가 꺼졌으면 아무것도 없다
  const A = exam ? null : J(row.narr, null), aiDoc = A && A.kind === "ai_diag" && A.fp === row.fp && aiOn(cid) ? { state: "ready", findings: A.findings || [] }
    : !exam && aiPending(deviceId, cid) ? { state: "pending" } : null;
  // 범위를 바꾼 뒤에는 저장본이 예전 범위로 뽑은 것: 다시 뽑아야 한다
  const scopeChanged = !!exam && JSON.stringify(J(row.det, {}).scope || []) !== JSON.stringify(chs || []);
  const sig = row.updated_at + "|" + row.fp + "|" + n + "|" + can + "|" + stale + "|" + up + "|" + scopeChanged + "|" + (aiDoc ? aiDoc.state : "");
  const e = LRU.get(k); if (e && e.sig === sig) { LRU.delete(k); LRU.set(k, e); return e.pk; }
  const pk = new Packed(Buffer.from(row.det.slice(0, row.det.lastIndexOf("}")) + `,"since":{"answers":${n}},"stale":${stale || scopeChanged},"upgrade":${up},"can_make":${can || scopeChanged}${aiDoc ? `,"ai":${JSON.stringify(aiDoc)}` : ""}${aiDoc && aiDoc.state === "ready" && aiDoc.findings.length ? `,"ai_findings":${JSON.stringify(aiDoc.findings.map(aiCard))}` : ""}}`), TYPE);
  LRU.delete(k); LRU.set(k, { sig, pk }); if (LRU.size > MAX) LRU.delete(LRU.keys().next().value);
  return pk;
}
const noScope = (cid, exam) => new Packed(Buffer.from(JSON.stringify({ v: 1, cid, exam, state: "no_scope" })), TYPE);

/** 보기: 저장한 리포트(+ since, can_make), 없으면 { state: "none", can_make, have, need }. 엔진은 돌리지 않는다. exam이면 그 시험 범위 리포트 */
export function getSnap(deviceId, cid, exam = null) {
  const chs = exam ? scopeOf(deviceId, cid, exam) : null;
  if (exam && !chs) return noScope(cid, exam);
  const row = rowOf(deviceId, cid, exam);
  if (row) return packRow(deviceId, cid, row, exam, chs);
  return new Packed(Buffer.from(JSON.stringify({ v: 1, cid, ...(exam ? { exam, scope: chs } : {}), state: "none", ...gate(deviceId, cid, chs) })), TYPE);
}

/** 뽑기: 지문이 그대로면 저장한 것, 아니면 새로 만들어 그 행을 덮어쓴다. 없는 과목·숨긴 과목이면 null */
export function makeSnap(deviceId, cid, exam = null) {
  const chs = exam ? scopeOf(deviceId, cid, exam) : null;
  if (exam && !chs) return noScope(cid, exam);
  const day = kstDay(), V = view(cid, exam, chs), key = V.key, fp = fingerprint(deviceId, cid, key, day), old = rowOf(deviceId, cid, exam);
  if (old && old.fp === fp) return packRow(deviceId, cid, old, exam, chs);
  const dfp = fingerprint(deviceId, cid, null), raw = loadRaw(deviceId, cid), det = buildDoc(deviceId, cid, day, ctxKey(cid), fp, raw, exam, chs);
  if (!det) return null;
  const s = JSON.stringify({ ...det, made_at: now(), dfp, ev_rid: raw.events.reduce((m, e) => Math.max(m, e.rid), 0) });
  if (exam) st("putEx", `INSERT INTO insight_scope(device_id, course_id, exam, fp, state, det, updated_at) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(device_id, course_id, exam) DO UPDATE SET fp = excluded.fp, state = excluded.state, det = excluded.det, updated_at = excluded.updated_at`)
    .run(deviceId, cid, exam, fp, det.state, s, now());
  else {
    st("put", `INSERT INTO insight(device_id, course_id, fp, state, det, updated_at) VALUES (?,?,?,?,?,?)
        ON CONFLICT(device_id, course_id) DO UPDATE SET fp = excluded.fp, state = excluded.state, det = excluded.det, updated_at = excluded.updated_at`)
      .run(deviceId, cid, fp, det.state, s, now());                   // 서술형 정리(narr…) 칸은 그대로 둔다 (P4가 여기서 만든다)
    if (det.state === "ready" && aiOn(cid)) startDiag(deviceId, cid, fp);   // 뒤에서: 실패해도 학습자에게는 결정적 리포트 그대로
  }
  return packRow(deviceId, cid, rowOf(deviceId, cid, exam), exam, chs);
}

/** 담은 과목마다 한 줄 요약: 저장한 행 + 새 기록 수 + 뽑을 수 있는지만 (계산하지 않는다). 과목 전체 리포트 기준 */
export function overview(deviceId, { consent = true } = {}) {
  const courses = {};
  const cids = st("enr", `SELECT e.course_id cid FROM enrollment e JOIN course c ON c.id = e.course_id JOIN semester s ON s.id = c.semester_id
      WHERE e.device_id = ? AND c.visible = 1 AND s.visible = 1 ORDER BY e.sort, e.course_id`).all(deviceId).map(r => r.cid);
  for (const cid of cids) {
    if (!consent) { courses[cid] = { state: "no_consent" }; continue; }
    const r = st("sum", `SELECT state, json_extract(det, '$.made_at') made_at, json_extract(det, '$.ev_rid') rid, json_extract(det, '$.dfp') dfp, json_extract(det, '$.v2.on') v2on, json_array_length(det, '$.findings') nf,
        json_extract(det, '$.findings[0].type') tt, json_extract(det, '$.findings[0].unit.name') tn FROM insight
        WHERE device_id = ? AND course_id = ? AND json_extract(det, '$.made_at') IS NOT NULL`).get(deviceId, cid);
    const g = gate(deviceId, cid), n = r ? since(deviceId, cid, r.rid) : 0, stale = r ? staleOf(deviceId, cid, r) : false, upgrade = r ? upgradeOf(cid, r) : false, can_make = r ? canMake(g, r, n, stale || upgrade) : g.can_make;
    courses[cid] = r ? { state: r.state, made_at: r.made_at, since: { answers: n }, stale, upgrade, can_make, n_findings: r.nf ?? null, top_type: r.tt ?? null, top_name: r.tn ?? null }
      : { state: "none", made_at: null, since: null, can_make, n_findings: null, top_type: null, top_name: null };
  }
  return { courses };
}

/** 과목이 있고 보이는가 (라우트가 동의 확인보다 먼저 404를 가른다) */
export const courseVisible = cid => !!st("vis", "SELECT 1 FROM course c JOIN semester s ON s.id = c.semester_id WHERE c.id = ? AND c.visible = 1 AND s.visible = 1").get(cid);

/** 켠 직후 한 번: 보이는 과목의 내용 묶음을 만들고 빈 기록으로 엔진을 한 번 돌려 둔다 (첫 뽑기가 JIT·묶음 만들기를 기다리지 않게) */
export function warmUp() {
  for (const { id } of db.prepare("SELECT c.id FROM course c JOIN semester s ON s.id = c.semester_id WHERE c.visible = 1 AND s.visible = 1").all()) {
    try { const ctx = courseCtx(id); if (ctx) buildReport({ events: [], progress: [], grades: [], aux: [], fp: null }, ctx, PARAMS, kstDay()); }
    catch (e) { console.error("[insight] 데우기 실패", id, e && e.message); }
  }
}

/** 시험용: 메모리 캐시 비우기 */
export const clearInsightCache = () => LRU.clear();
