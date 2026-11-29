// 관리자 초대 링크: 링크를 가진 사람만 바깥에서 관리자 화면의 '일부'를 쓴다 (비밀번호 입력 없음).
// - 링크는 관리자마다 따로, 긴 무작위 값. 서버에는 해시만 둔다. 기한이 있고, 하나씩 끊을 수 있다
// - 쓸 수 있는 것: 개요·통계, 오류 제보 처리, 문제 보기·고치기·숨김. 백업·문제 올리기·과목/학기 설정·진단 탭은 안 된다
// - 응답에서 학생의 기록 열쇠(device_id)는 지우고 보낸다
// - 만들고 끊는 것은 이 PC에서만: node tools/admin-invite.mjs
import { createHash, randomBytes } from "node:crypto";
import { db, now } from "./db.js";

const sha = t => createHash("sha256").update(t).digest("hex");
const TOKEN = /^[A-Za-z0-9_-]{32}$/;

export function createInvite(label, days = 7) {
  const token = randomBytes(24).toString("base64url"), expires = new Date(Date.now() + days * 864e5).toISOString();
  const r = db.prepare("INSERT INTO admin_invite(label, token_hash, created_at, expires_at) VALUES (?,?,?,?)").run(String(label).slice(0, 30), sha(token), now(), expires);
  return { id: Number(r.lastInsertRowid), token, expires_at: expires };
}
export const listInvites = () => db.prepare("SELECT id, label, created_at, expires_at, revoked_at, last_used_at, uses FROM admin_invite ORDER BY id").all();
export const revokeInvite = id => db.prepare("UPDATE admin_invite SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL").run(now(), id).changes > 0;

/** 지금 쓸 수 있는 초대인가 → { id, label, expires_at } | null */
export function findInvite(token) {
  if (!TOKEN.test(token || "")) return null;
  return db.prepare("SELECT id, label, expires_at FROM admin_invite WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?").get(sha(token), now()) || null;
}
/** 링크를 눌러 들어올 때: 기록을 남긴다 */
export function enterInvite(token) {
  const v = findInvite(token);
  if (v) db.prepare("UPDATE admin_invite SET last_used_at = ?, uses = uses + 1 WHERE id = ?").run(now(), v.id);
  return v;
}
/** 요청의 쿠키로 알아보는 초대 손님. 끊거나 기한이 지나면 바로 null */
export function guestOf(req) {
  const m = String(req.headers.cookie || "").match(/\bmn_invite=([A-Za-z0-9_-]{32})\b/);
  return m ? findInvite(m[1]) : null;
}

/** 초대 손님에게 열어 주는 관리자 API (경로 패턴은 server.js의 표 열쇠와 같다) */
export const GUEST_ROUTES = new Set([
  "GET /api/overview", "GET /api/activity", "GET /api/stats/problems",
  "GET /api/reports", "GET /api/reports/unread-count", "PATCH /api/reports/:id",
  "GET /api/semesters", "GET /api/courses", "GET /api/course/:id",
  "GET /api/problems/:id", "PUT /api/problems/:id", "PATCH /api/problems/:id",
]);
/** 응답에서 학생의 기록 열쇠를 지운다 */
export const scrub = v => Array.isArray(v) ? v.map(scrub)
  : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== "device_id").map(([k, x]) => [k, scrub(x)])) : v;
