// 기기 · 내 강의실 · 풀이 기록 · 이어 풀기 · 이벤트를 관리한다.
// - 모든 기록은 먼저 이 브라우저(localStorage)에 저장한다 → 화면이 바로 바뀌고, 오프라인에서도 동작한다.
// - 데이터 수집에 동의한 기기만 서버와 동기화하고 이벤트를 보낸다. 동의하지 않으면 기록은 이 기기에만 남는다.
import { LS, rid } from "./util.js";

const listeners = new Set();
export const onChange = fn => (listeners.add(fn), () => listeners.delete(fn));
const emit = what => listeners.forEach(fn => { try { fn(what); } catch (e) { console.error(e); } });

export const S = {
  device: LS.get("device", null),          // { id, nickname, consent }
  enroll: LS.get("enroll", []),            // 담은 과목 id (순서 = 화면 순서)
  progress: LS.get("progress", {}),        // problem_id → { status, attempts, wrong_count, last_answer, updated_at, version, cid }
  resume: LS.get("resume", {}),            // scope_key → problem_id
  saved: LS.get("saved", {}),              // 나중에 볼 문제: problem_id → { cid, at }
  last: LS.get("last", {}),                // course_id → { set, at }  (홈의 "이어 풀기")
  exam: LS.get("exam", {}),                // course_id → "YYYY-MM-DD" 시험일 ('전체' 탭, 이 기기에만 저장)
  scopes: LS.get("scopes", {}),            // course_id → { mid|final: { chapters: [단원 key], date, updated_at } } 시험 범위
  examTab: LS.get("examTab", {}),          // course_id → "all" | "mid" | "final" 지금 보는 범위 (이 기기에만)
  catalog: null,                           // GET /api/catalog
  online: navigator.onLine,
};
const pending = Object.assign({ progress: {}, enroll: false, resume: {}, saved: {}, scopes: {} }, LS.get("pending", {}));
pending.saved ||= {}; pending.scopes ||= {};
const savePending = () => LS.set("pending", pending);
const synced = () => !!(S.device && S.device.consent);

// ───────── 서버 요청 ─────────
export async function api(method, path, body, { keepalive = false } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (S.device) headers["X-Device"] = S.device.id;
  let res;
  try { res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), keepalive }); }
  catch (e) { setOnline(false); throw e; }          // 서버에 닿지 못함 (인터넷 끊김·서버 꺼짐)
  setOnline(true);                                   // 응답이 왔으면 연결된 것 (오류 응답이어도)
  let data = null; try { data = await res.json(); } catch { }
  if (!res.ok) throw Object.assign(new Error((data && data.error) || `요청 실패 (${res.status})`), { status: res.status });
  return data;
}

// ───────── 기기 ─────────
export const hasDevice = () => !!S.device;
/** 받아 둔 학습 리포트(ins:<과목>)를 모두 지운다: 기기가 바뀌면 지난 기기 리포트를 그리지 않게 */
function dropInsight() {
  try { for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k.startsWith("mn:ins:")) localStorage.removeItem(k); } } catch { }
}
export async function createDevice({ consent, nickname = "" }) {
  dropInsight();
  S.device = { id: rid(16), nickname, consent: !!consent }; LS.set("device", S.device);
  try { await api("POST", "/api/device", S.device); } catch { }
  if (consent) uploadAll();
  emit("device");
}
export async function updateDevice(patch) {
  const was = synced();
  Object.assign(S.device, patch); LS.set("device", S.device);
  await api("POST", "/api/device", { id: S.device.id, ...patch });
  if (!was && synced()) uploadAll();          // 동의로 바꾸면 이 기기에만 있던 기록을 올린다
  emit("device");
}
/** 기기 이동: 받은 ID로 바꾸고, 그 ID의 기록을 서버에서 받아 온다. 이 기기에만 있던 기록은 버린다. */
export async function adoptDevice(id) {
  S.device = { id, nickname: "", consent: true };
  const me = await api("GET", "/api/me");
  S.device = { id, nickname: me.nickname || "", consent: !!me.consent }; LS.set("device", S.device);
  S.enroll = []; S.progress = {}; S.resume = {}; S.last = {}; S.saved = {}; S.scopes = {};
  pending.progress = {}; pending.enroll = false; pending.resume = {}; pending.saved = {}; pending.scopes = {}; savePending();
  ["enroll", "progress", "resume", "last", "saved", "scopes"].forEach(k => LS.set(k, S[k])); dropInsight();
  await pull(); emit("all");
}

// ───────── 기록 파일 (backup.js) ─────────
/** 지금 이 기기의 기록 전부 + 기록 열쇠. 기기가 없으면 null */
export function exportData() {
  if (!S.device) return null;
  const { id, nickname, consent } = S.device;
  return { app: "munje-note", v: 1, saved_at: new Date().toISOString(), key: id, nickname, consent,
    enroll: S.enroll, progress: S.progress, resume: S.resume, saved: S.saved, last: S.last, exam: S.exam, scopes: S.scopes };
}
// 파일에서 읽은 값은 모양을 확인해 필요한 칸만 받는다
const obj = v => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const text = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
const isDate = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const newer = (a, b) => String(a || "") > String(b || "");
function mergeData(d) {
  for (const [pid, p] of Object.entries(obj(d.progress))) {
    const r = obj(p); if (!/^\d+$/.test(pid) || !["correct", "wrong", "resolved"].includes(r.status)) continue;
    if (S.progress[pid] && !newer(r.updated_at, S.progress[pid].updated_at)) continue;
    S.progress[pid] = { status: r.status, attempts: +r.attempts || 1, wrong_count: +r.wrong_count || 0, last_answer: text(r.last_answer, 600), updated_at: text(r.updated_at, 40), version: +r.version || 1, cid: +r.cid || 0 };
  }
  for (const [pid, v] of Object.entries(obj(d.saved))) if (/^\d+$/.test(pid) && !S.saved[pid]) S.saved[pid] = { cid: +obj(v).cid || null, at: text(obj(v).at, 40) };
  for (const [k, v] of Object.entries(obj(d.resume))) if (Number.isInteger(+v) && !(k in S.resume)) S.resume[k.slice(0, 200)] = +v;
  S.enroll = [...new Set([...S.enroll, ...(Array.isArray(d.enroll) ? d.enroll : []).filter(Number.isInteger)])].slice(0, 50);
  for (const [cid, v] of Object.entries(obj(d.last))) if (/^\d+$/.test(cid) && (!S.last[cid] || newer(obj(v).at, S.last[cid].at))) S.last[cid] = { set: text(obj(v).set, 200), title: text(obj(v).title, 80), at: text(obj(v).at, 40) };
  for (const [cid, v] of Object.entries(obj(d.exam))) if (/^\d+$/.test(cid) && isDate(v) && !S.exam[cid]) S.exam[cid] = v;
  for (const [cid, E] of Object.entries(obj(d.scopes))) if (/^\d+$/.test(cid)) for (const exam of ["mid", "final"]) {
    const v = obj(obj(E)[exam]), mine = (S.scopes[cid] || {})[exam];
    if (!v.updated_at || (mine && !newer(v.updated_at, mine.updated_at))) continue;
    (S.scopes[cid] ||= {})[exam] = { chapters: (Array.isArray(v.chapters) ? v.chapters : []).map(x => text(x, 40)).filter(Boolean).slice(0, 80), date: isDate(v.date) ? v.date : null, updated_at: text(v.updated_at, 40) };
  }
  ["enroll", "progress", "resume", "last", "saved", "exam", "scopes"].forEach(k => LS.set(k, S[k])); scopeMemo.clear();
}
/** 기록 파일로 되살리기: 서버가 그 열쇠를 알면 서버 기록을 받고 파일과 합친다(더 최근 것이 이김). 모르거나 닿지 않으면 파일만으로 */
export async function importData(d) {
  if (!d || d.v !== 1 || typeof d.key !== "string" || !/^[A-Za-z0-9_-]{16,64}$/.test(d.key)) throw new Error("기록 파일이 손상됐어요");
  let server = false;
  try { await api("POST", "/api/transfer/claim", { key: d.key }); server = true; } catch { }
  if (server) await adoptDevice(d.key);
  else {
    if (!S.device || S.device.id !== d.key) {                // 다른 기기의 파일: 이 브라우저의 기록은 파일의 기록으로 바꾼다
      S.enroll = []; S.progress = {}; S.resume = {}; S.last = {}; S.saved = {}; S.exam = {}; S.scopes = {};
      pending.progress = {}; pending.enroll = false; pending.resume = {}; pending.saved = {}; pending.scopes = {}; savePending(); dropInsight();
    }
    S.device = { id: d.key, nickname: text(d.nickname, 20), consent: !!d.consent }; LS.set("device", S.device);
    try { await api("POST", "/api/device", S.device); } catch { }
  }
  mergeData(d);
  if (synced()) uploadAll();
  emit("all");
  return { server };
}

// ───────── 과목 목록 ─────────
export async function loadCatalog() {
  try { S.catalog = await api("GET", "/api/catalog"); LS.set("catalog", S.catalog); }
  catch { S.catalog = S.catalog || LS.get("catalog", { semesters: [] }); }
  return S.catalog;
}
export function courseMeta(id) {
  for (const s of (S.catalog?.semesters || [])) for (const c of s.courses) if (c.id === id) return { ...c, semester: s };
  return null;
}
const courseCache = new Map();
export async function loadCourse(id) {
  if (courseCache.has(id)) return courseCache.get(id);
  let c;
  try { c = await api("GET", "/api/course/" + id); LS.set("course:" + id, c); }
  catch (e) { c = LS.get("course:" + id, null); if (!c) throw e; }
  courseCache.set(id, c);
  return c;
}

// ───────── 내 강의실 ─────────
export const isEnrolled = id => S.enroll.includes(id);
export function setEnroll(ids) {
  S.enroll = [...new Set(ids)]; LS.set("enroll", S.enroll);
  if (synced()) { pending.enroll = true; savePending(); flushSoon(); }
  emit("enroll");
}
export const toggleEnroll = id => setEnroll(isEnrolled(id) ? S.enroll.filter(x => x !== id) : [...S.enroll, id]);

// ───────── 풀이 기록 ─────────
export function saveProgress(pid, rec) {
  S.progress[pid] = rec; LS.set("progress", S.progress);
  if (synced()) { pending.progress[pid] = rec; savePending(); flushSoon(); }
  emit("progress");
}
export function deleteProgress(pids) {
  pids.forEach(pid => { delete S.progress[pid]; if (synced()) pending.progress[pid] = { delete: true }; });
  LS.set("progress", S.progress); if (synced()) { savePending(); flushSoon(); }
  emit("progress");
}
/** 과목별 집계: { c, r, w, done, all }. 그 과목에서 중간·기말 탭을 보고 있으면 그 범위 단원의 문제만 센다 */
export function courseCounts(cid, all) {
  let c = 0, r = 0, w = 0, last = "";
  const sc = scopeSet(cid);
  if (sc) all = sc.n;
  for (const k in S.progress) {
    const p = S.progress[k]; if (p.cid !== cid) continue;
    if (sc && !sc.pids.has(+k)) continue;
    if (p.status === "correct") c++; else if (p.status === "resolved") r++; else if (p.status === "wrong") w++;
    if (p.updated_at > last) last = p.updated_at;
  }
  return { c, r, w, done: c + r + w, all: all ?? 0, last };
}

// ───────── 이어 풀기 ─────────
export function setResume(key, pid) {
  if (S.resume[key] === pid) return;
  S.resume[key] = pid; LS.set("resume", S.resume);
  if (synced()) { pending.resume[key] = pid; savePending(); flushSoon(2000); }
}
// ───────── 시험 범위 (중간 · 기말) ─────────
export const EXAMS = { mid: "중간", final: "기말" };
export const examTab = cid => { const t = S.examTab[cid]; return t === "mid" || t === "final" ? t : "all"; };
export function setExamTab(cid, tab) { S.examTab[cid] = tab; LS.set("examTab", S.examTab); emit("examTab"); }
/** 고른 단원 (없으면 빈 배열) */
export const examChapters = (cid, exam) => ((S.scopes[cid] || {})[exam] || {}).chapters || [];
/** 범위 고치기: patch = { chapters?, date? }. 둘 다 비면 지운다. 기록 모으기에 동의했으면 서버에도 */
export function setScope(cid, exam, patch) {
  const at = new Date().toISOString(), cur = (S.scopes[cid] || {})[exam] || {}, next = { chapters: cur.chapters || [], date: cur.date || null, ...patch, updated_at: at };
  const C = S.scopes[cid] ||= {};
  if (!next.chapters.length && !next.date) delete C[exam]; else C[exam] = next;
  if (!Object.keys(C).length) delete S.scopes[cid];
  LS.set("scopes", S.scopes);
  if (synced()) { pending.scopes[cid + "|" + exam] = { course_id: cid, exam, chapters: next.chapters, date: next.date, updated_at: at }; savePending(); flushSoon(); }
  scopeMemo.delete(cid);
  emit("scope");
}
// 범위 안 문제 번호: 이 기기에 받아 둔 과목 문제(course:<id>)로 센다. 아직 안 받았으면 범위를 쓰지 않는다(전체로)
const scopeMemo = new Map();
function scopeSet(cid) {
  const tab = examTab(cid); if (tab === "all") return null;
  const chs = examChapters(cid, tab); if (!chs.length) return null;
  const C = courseCache.get(cid) || LS.get("course:" + cid, null); if (!C || !C.chapters) return null;
  const k = tab + "|" + chs.join(",") + "|" + C.problems.length, m = scopeMemo.get(cid);
  if (m && m.k === k) return m.v;
  const ids = new Set(C.chapters.filter(ch => chs.includes(ch.key)).map(ch => ch.id));
  const pids = new Set(C.problems.filter(p => ids.has(p.chapter_id)).map(p => p.id));
  const v = { pids, n: pids.size };
  scopeMemo.set(cid, { k, v });
  return v;
}

// ───────── 시험일 · D-day ─────────
export function setExam(cid, date) {
  if (date) S.exam[cid] = date; else delete S.exam[cid];
  LS.set("exam", S.exam); emit("exam");
}
const daysTo = d => {
  if (!d) return null;
  const t = new Date(), today = Date.UTC(t.getFullYear(), t.getMonth(), t.getDate());
  const [y, m, dd] = d.split("-").map(Number), n = Math.round((Date.UTC(y, m - 1, dd) - today) / 864e5);
  return n >= 0 ? n : null;
};
/** 다가오는 시험: { n: 남은 날, exam: "mid" | "final" | null, label } — 중간·기말·'전체' 시험일 중 가장 가까운 것. 없으면 null */
export function nextExam(cid) {
  const L = [["mid", ((S.scopes[cid] || {}).mid || {}).date], ["final", ((S.scopes[cid] || {}).final || {}).date], [null, S.exam[cid]]]
    .map(([exam, d]) => ({ exam, n: daysTo(d), label: exam ? EXAMS[exam] + "고사" : "시험" })).filter(x => x.n !== null).sort((a, b) => a.n - b.n);
  return L[0] || null;
}
/** 시험까지 남은 날 (오늘 = 0). 시험일이 없거나 지났으면 null. tab을 주면 그 시험의 날짜만 */
export function dday(cid, tab) {
  if (tab === "mid" || tab === "final") return daysTo(((S.scopes[cid] || {})[tab] || {}).date);
  if (tab === "all") return daysTo(S.exam[cid]);
  const x = nextExam(cid); return x ? x.n : null;
}
export const ddText = n => n === 0 ? "D-day" : "D-" + n;

// ───────── 나중에 볼 문제 (문제 카드의 책갈피) ─────────
export const isSaved = pid => !!S.saved[pid];
export function toggleSaved(pid, cid) {
  const on = !S.saved[pid], at = new Date().toISOString();
  if (on) S.saved[pid] = { cid, at }; else delete S.saved[pid];
  LS.set("saved", S.saved);
  if (synced()) { pending.saved[pid] = { on, at }; savePending(); flushSoon(); }
  emit("saved");
  return on;
}
export const savedCount = cid => Object.values(S.saved).filter(v => v.cid === cid).length;

export function setLast(cid, set, title = "") { S.last[cid] = { set, title, at: new Date().toISOString() }; LS.set("last", S.last); }   // title: 홈 "이어서 공부하기"에 보여 줄 범위 이름

// ───────── 서버와 동기화 ─────────
let flushT = null, flushing = false;
function flushSoon(ms = 800) { clearTimeout(flushT); flushT = setTimeout(flush, ms); }
export async function flush() {
  if (!synced() || flushing) return;
  flushing = true;
  try {
    const pids = Object.keys(pending.progress);
    for (let i = 0; i < pids.length; i += 400) {
      const chunk = pids.slice(i, i + 400);
      await api("PUT", "/api/me/progress", { items: chunk.map(pid => ({ problem_id: +pid, ...pending.progress[pid] })) });
      chunk.forEach(pid => delete pending.progress[pid]); savePending();
    }
    if (pending.enroll) { await api("PUT", "/api/me/enrollment", { courses: S.enroll }); pending.enroll = false; savePending(); }
    const sv = Object.entries(pending.saved);
    if (sv.length) { await api("PUT", "/api/me/bookmarks", { items: sv.map(([pid, v]) => ({ problem_id: +pid, ...v })) }); sv.forEach(([pid]) => delete pending.saved[pid]); savePending(); }
    for (const [k, pid] of Object.entries(pending.resume)) { await api("PUT", "/api/me/resume", { scope_key: k, problem_id: pid }); delete pending.resume[k]; savePending(); }
    const sc = Object.entries(pending.scopes);
    if (sc.length) { await api("PUT", "/api/me/exams", { items: sc.map(([, v]) => v) }); sc.forEach(([k]) => delete pending.scopes[k]); savePending(); }
    setOnline(true);
  } catch (e) { if (!e.status) setOnline(false); flushSoon(15000); }
  finally { flushing = false; }
}
function uploadAll() {
  for (const [pid, rec] of Object.entries(S.progress)) pending.progress[pid] = rec;
  pending.enroll = true; Object.assign(pending.resume, S.resume);
  for (const [cid, E] of Object.entries(S.scopes)) for (const [exam, v] of Object.entries(E)) pending.scopes[cid + "|" + exam] = { course_id: +cid, exam, ...v };
  for (const [pid, v] of Object.entries(S.saved)) pending.saved[pid] = { on: true, at: v.at };
  savePending(); flush();
}
/** 서버의 기록을 받아 이 기기 기록과 합친다 (더 최근 것이 이김) */
export async function pull() {
  if (!synced()) return;
  try {
    const en = await api("GET", "/api/me/enrollment");
    if (!pending.enroll) { S.enroll = en.courses; LS.set("enroll", S.enroll); }
    const rs = await api("GET", "/api/me/resume");
    for (const [k, pid] of Object.entries(rs.resume)) if (!(k in pending.resume)) S.resume[k] = pid;
    LS.set("resume", S.resume);
    const bm = await api("GET", "/api/me/bookmarks");             // 나중에 볼 문제: 서버 목록 + 아직 못 보낸 이 기기 변경
    const next = {}; for (const b of bm.bookmarks) next[b.problem_id] = { cid: b.course_id, at: b.added_at };
    for (const [pid, v] of Object.entries(pending.saved)) { if (v.on) next[pid] = S.saved[pid] || { cid: null, at: v.at }; else delete next[pid]; }
    S.saved = next; LS.set("saved", S.saved);
    const ex = await api("GET", "/api/me/exams");                   // 시험 범위: 더 최근에 고친 쪽이 이긴다 (아직 못 보낸 이 기기 변경은 그대로)
    for (const [cid, E] of Object.entries(ex.scopes || {})) for (const [exam, v] of Object.entries(E)) {
      const mine = (S.scopes[cid] || {})[exam];
      if (pending.scopes[cid + "|" + exam] || (mine && mine.updated_at >= v.updated_at)) continue;
      (S.scopes[cid] ||= {})[exam] = { chapters: v.chapters || [], date: v.date || null, updated_at: v.updated_at };
    }
    LS.set("scopes", S.scopes); scopeMemo.clear();
    const cids = new Set([...S.enroll, ...Object.values(S.progress).map(p => p.cid)]);
    for (const cid of cids) await pullCourse(cid, false);
    LS.set("progress", S.progress); setOnline(true); emit("all");
  } catch (e) { if (!e.status) setOnline(false); }
}
export async function pullCourse(cid, notify = true) {
  if (!synced()) return;
  const { progress } = await api("GET", "/api/me/progress?course=" + cid);
  const seen = new Set();
  for (const row of progress) {
    const pid = row.problem_id; seen.add(String(pid));
    if (pending.progress[pid]) continue;
    const mine = S.progress[pid];
    if (!mine || (row.updated_at || "") >= (mine.updated_at || "")) {
      const { problem_id, ...rest } = row; S.progress[pid] = { ...rest, cid };
    }
  }
  // 다른 기기에서 지운 기록: 서버에서 유효한 응답이 왔을 때만 반영 (네트워크 불안정 시 로컬 기록 전멸 방지)
  if (Array.isArray(progress) && progress.length > 0) {
    for (const pid in S.progress) if (S.progress[pid].cid === cid && !seen.has(pid) && !pending.progress[pid]) delete S.progress[pid];
  }
  if (notify) { LS.set("progress", S.progress); emit("all"); }
}
// 연결 상태. 끊기면 15초마다 서버(/health)를 확인해서, 다시 닿으면 표시를 지우고 밀린 기록·이벤트를 보낸다
let probeT = null;
function setOnline(v) {
  if (S.online !== v) { S.online = v; emit("online"); }
  if (v && probeT) { clearInterval(probeT); probeT = null; }
  if (!v && !probeT) probeT = setInterval(async () => {
    try { const r = await fetch("/health", { cache: "no-store" }); if (r.ok) { setOnline(true); flush(); sendEvents(); } } catch { }
  }, 15000);
}

// ───────── 이벤트 (풀이 로그) ─────────
// 모아서 보내고, 오프라인이면 브라우저에 쌓아 두었다가 다시 보낸다.
const SESSION = (() => { try { let s = sessionStorage.getItem("mn:session"); if (!s) { s = rid(12); sessionStorage.setItem("mn:session", s); } return s; } catch { return rid(12); } })();
// 이번 브라우저 세션(탭)이 시작된 시각과 그 안에서 몇 번째 답인지 (모든 과목 공통) → answer_submit의 sess·pos (오래 풀면 정확도가 떨어지는지 보려고)
const SS = { get: k => { try { return sessionStorage.getItem("mn:" + k); } catch { return null; } }, set: (k, v) => { try { sessionStorage.setItem("mn:" + k, String(v)); } catch { } } };
let sessAt = +SS.get("sessAt"); if (!sessAt) { sessAt = Date.now(); SS.set("sessAt", sessAt); }
let ansN = +SS.get("ansN") || 0;
export const sessionSec = () => Math.round((Date.now() - sessAt) / 1000);
export function nextPos() { ansN++; SS.set("ansN", ansN); return ansN; }
let evq = LS.get("evq", []);
let evT = null, evBusy = false;
export function track(type, { problem_id = null, version = null, ...payload } = {}) {
  if (!synced()) return;
  evq.push({ id: rid(16), session_id: SESSION, type, problem_id, version, client_ts: new Date().toISOString(), payload });
  if (evq.length > 200) evq = evq.slice(-200);       // 아주 오래 오프라인일 때 저장 공간 보호 (200개 상한)
  LS.set("evq", evq);
  clearTimeout(evT); evT = setTimeout(sendEvents, evq.length >= 20 ? 0 : 4000);
}
export async function sendEvents({ keepalive = false } = {}) {
  if (!synced() || evBusy || !evq.length) return;
  evBusy = true;
  const batch = evq.slice(0, 200);
  try {
    await api("POST", "/api/events", { events: batch }, { keepalive });
    const sent = new Set(batch.map(e => e.id)); evq = evq.filter(e => !sent.has(e.id)); LS.set("evq", evq);
    setOnline(true);
    if (evq.length) setTimeout(sendEvents, 300);
  } catch (e) { if (!e.status) setOnline(false); clearTimeout(evT); evT = setTimeout(sendEvents, 20000); }
  finally { evBusy = false; }
}

// 탭을 숨기거나 닫을 때 남은 것 보내기, 다시 연결되면 보내기
let hiddenAt = 0, hiddenTotal = 0;
export const hiddenMs = () => hiddenTotal + (hiddenAt ? Date.now() - hiddenAt : 0);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { hiddenAt = Date.now(); track("visibility", { state: "hidden" }); sendEvents({ keepalive: true }); flush(); }
  else { if (hiddenAt) hiddenTotal += Date.now() - hiddenAt; hiddenAt = 0; track("visibility", { state: "visible" }); }
});
window.addEventListener("online", () => { setOnline(true); flush(); sendEvents(); });
window.addEventListener("offline", () => setOnline(false));

export function startSession() {
  track("session_start", {
    w: innerWidth, h: innerHeight, dpr: devicePixelRatio,
    device: matchMedia("(hover: none) and (pointer: coarse)").matches ? (Math.min(screen.width, screen.height) >= 700 ? "tablet" : "phone") : "desktop",
  });
  flush(); sendEvents();
}

if (!S.online) setOnline(false);          // 처음 열 때부터 끊겨 있었으면 확인을 시작
