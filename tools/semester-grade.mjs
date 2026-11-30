// 학기를 둘러보기(커리큘럼)의 학년·학기로 맞춘다. 예: 2026년 2학기 → 2학년 2학기 (코드 02-2), 커리큘럼에 없는 과목은 교양(GE)
//   node tools/semester-grade.mjs --files            data/import/*.json의 semester를 바꾼다 (깃에 올릴 파일)
//   node tools/semester-grade.mjs [DB경로]           DB에서 무엇이 옮겨질지 미리보기 (기본 data/app.db)
//   node tools/semester-grade.mjs [DB경로] --apply   백업(VACUUM INTO) 뒤 과목을 새 학기로 옮기고, 비게 된 옛 학기는 숨긴다 (지우지 않는다)
// 과목 번호(course.id)는 그대로라 학습 기록·담은 과목·시험 범위는 그대로 이어진다
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { CURRICULUM } from "../web/js/curriculum.js";

const GRADE = {};
for (const y of CURRICULUM) y.terms.forEach((t, i) => t.forEach(it => (it.codes || []).forEach(c => { GRADE[c] = { year: y.year, term: i + 1 }; })));
/** 과목 코드 → 둘러보기와 같은 학기 { code, name, sort } */
export function gradeOf(courseCode) {
  const g = GRADE[courseCode];
  return g ? { code: `0${g.year}-${g.term}`, name: `${g.year}학년 ${g.term}학기`, sort: g.year * 10 + g.term } : { code: "GE", name: "교양", sort: 90 };
}

const args = process.argv.slice(2);
if (args.includes("--files")) {
  const dir = new URL("../data/import/", import.meta.url);
  for (const f of readdirSync(dir).filter(f => f.endsWith(".json"))) {
    const s = readFileSync(new URL(f, dir), "utf8"), j = JSON.parse(s);
    if (!j.semester || !j.course) continue;
    const g = gradeOf(j.course.code);
    if (j.semester.code === g.code && j.semester.name === g.name) { console.log(`= ${f} ${g.code}`); continue; }
    const out = s.replace(/("semester"\s*:\s*\{\s*"code"\s*:\s*)"[^"]*"(\s*,\s*"name"\s*:\s*)"[^"]*"/, (_, a, b) => `${a}"${g.code}"${b}"${g.name}"`);
    if (JSON.parse(out).semester.code !== g.code) throw new Error(f + ": semester 모양이 달라 못 바꿨어요");
    writeFileSync(new URL(f, dir), out);
    console.log(`✓ ${f} ${j.semester.code} → ${g.code} ${g.name}`);
  }
} else {
  const path = args.find(a => !a.startsWith("--")) || "data/app.db", apply = args.includes("--apply");
  const db = new DatabaseSync(path);
  const sems = db.prepare("SELECT * FROM semester").all(), byCode = Object.fromEntries(sems.map(s => [s.code, s]));
  const courses = db.prepare("SELECT c.id, c.code, c.semester_id, s.code sem FROM course c JOIN semester s ON s.id = c.semester_id ORDER BY c.code").all();
  const moves = [], clash = [];
  for (const c of courses) {
    const g = gradeOf(c.code);
    if (c.sem === g.code) continue;
    const there = byCode[g.code] && courses.find(x => x.semester_id === byCode[g.code].id && x.code === c.code);
    (there || moves.some(m => m.c.code === c.code && m.g.code === g.code) ? clash : moves).push({ c, g });
  }
  for (const { c, g } of moves) console.log(`${c.code}: ${c.sem} → ${g.code} ${g.name}`);
  for (const { c, g } of clash) console.log(`! ${c.code}: ${g.code}에 같은 과목이 이미 있어 옮기지 않아요 (지금 ${c.sem})`);
  if (!apply) { console.log(`\n미리보기: ${moves.length}과목 옮김${clash.length ? `, ${clash.length}개 건너뜀` : ""}. 실제로 하려면 --apply`); process.exit(0); }

  mkdirSync("data/backups", { recursive: true });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "").replace(/^(\d{8})/, "$1-");
  const bak = `data/backups/before-semester-grade-${stamp}.db`;
  db.exec(`VACUUM INTO '${bak}'`);
  const chk = new DatabaseSync(bak, { readOnly: true }).prepare("PRAGMA integrity_check").get();
  if (Object.values(chk)[0] !== "ok") throw new Error("백업 검사 실패: " + bak);
  console.log("백업: " + bak);
  db.exec("BEGIN");
  try {
    const want = new Map(courses.map(c => gradeOf(c.code)).map(g => [g.code, g]));
    for (const g of want.values()) {
      if (byCode[g.code]) db.prepare("UPDATE semester SET name = ?, sort = ?, visible = 1 WHERE id = ?").run(g.name, g.sort, byCode[g.code].id);
      else byCode[g.code] = { id: Number(db.prepare("INSERT INTO semester(code, name, sort) VALUES (?,?,?)").run(g.code, g.name, g.sort).lastInsertRowid) };
    }
    for (const { c, g } of moves) db.prepare("UPDATE course SET semester_id = ? WHERE id = ?").run(byCode[g.code].id, c.id);
    // 비게 된 옛 학기는 숨긴다 (지우지 않는다)
    const hid = db.prepare("UPDATE semester SET visible = 0 WHERE visible = 1 AND NOT EXISTS (SELECT 1 FROM course WHERE semester_id = semester.id)").run().changes;
    db.exec("COMMIT");
    console.log(`완료: ${moves.length}과목 옮김, 빈 학기 ${hid}개 숨김`);
  } catch (e) { db.exec("ROLLBACK"); throw e; }
}
