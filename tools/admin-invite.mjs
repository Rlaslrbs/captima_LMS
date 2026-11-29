// 관리자 초대 링크 만들기·보기·끊기 (이 PC에서만). 사용:
//   node tools/admin-invite.mjs create <이름> [일수=7]    새 링크 (화면에 한 번만 보이고 클립보드에 복사)
//   node tools/admin-invite.mjs list                      누구에게 줬고 언제 썼는지
//   node tools/admin-invite.mjs revoke <번호>             그 링크 끊기 (바로 적용)
import { execSync } from "node:child_process";
import { createInvite, listInvites, revokeInvite } from "../server/invite.js";

const BASE = process.env.SITE_URL || "https://captima.xyz";
const [cmd, a, b] = process.argv.slice(2);
const day = s => (s ? String(s).slice(0, 16).replace("T", " ") : "-");

if (cmd === "create" && a) {
  const days = Math.min(90, Math.max(1, Math.round(+b || 7)));
  const v = createInvite(a, days), url = `${BASE}/invite/${v.token}`;
  try { execSync("clip", { input: url }); } catch { }
  console.log(`\n  ${a} 님 초대 링크 (번호 ${v.id}, ${days}일 동안)\n  ${url}\n\n  이 링크를 가진 사람은 관리자 화면을 쓸 수 있어요. 본인에게만 보내세요. (클립보드에도 복사했어요)\n`);
} else if (cmd === "list") {
  console.log("번호 | 이름 | 상태 | 만료 | 마지막 사용 | 사용 횟수");
  for (const v of listInvites()) console.log([v.id, v.label, v.revoked_at ? "끊음" : v.expires_at < new Date().toISOString() ? "만료" : "사용 가능", day(v.expires_at), day(v.last_used_at), v.uses].join(" | "));
} else if (cmd === "revoke" && Number.isInteger(+a)) {
  console.log(revokeInvite(+a) ? `${a}번 링크를 끊었어요. 지금 들어와 있던 사람도 바로 못 써요.` : "그 번호의 쓸 수 있는 링크가 없어요.");
} else {
  console.log("사용: node tools/admin-invite.mjs create <이름> [일수] | list | revoke <번호>   (시각은 UTC)");
}
