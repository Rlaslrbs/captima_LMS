// 기록 파일: 내 기록과 기록 열쇠를 파일 하나로 내려받고, 다시 불러온다.
// 서버가 꺼지거나 주소가 바뀌어도(브라우저 저장소는 주소마다 따로) 파일만 있으면 되살린다. 기록 모으기에 동의하지 않은 기기도 된다.
import { LS, toast } from "./util.js";
import { exportData, importData } from "./store.js";

export const lastBackupAt = () => LS.get("backupAt", null);

/** 지금 기록을 JSON 파일로 내려받는다 */
export function saveBackupFile() {
  const d = exportData(); if (!d) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(d)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url; a.download = `문제노트-기록-${new Date().toLocaleDateString("sv")}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  LS.set("backupAt", new Date().toISOString());
  toast("기록 파일을 내려받았어요. 열쇠가 들어 있으니 남에게 보내지 마세요.", "ok");
}

/** 고른 파일을 읽어 되살린다. 성공하면 true */
export async function loadBackupFile(file, confirmFirst) {
  if (!file) return false;
  let d;
  try {
    if (file.size > 5e6) throw 0;
    d = JSON.parse(await file.text());
    if (!d || d.app !== "munje-note") throw 0;
  } catch { toast("문제노트 기록 파일이 아니에요", "bad"); return false; }
  if (confirmFirst && !(await confirmFirst())) return false;
  try {
    const r = await importData(d);
    toast(r.server ? "기록을 되살렸어요. 서버 기록과 파일을 합쳤어요." : "파일의 기록을 되살렸어요.", "ok");
    return true;
  } catch (e) { toast(e.message || "기록을 되살리지 못했어요", "bad"); return false; }
}
