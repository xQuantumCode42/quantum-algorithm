import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { save, open } from "@tauri-apps/plugin-dialog";
import {
  device as localStorage,
  durableStorage,
  portableSettings,
  profileId,
  restoreSettings,
  storage,
} from "./storage";
import type { Preferences, ImportSummary } from "./app";

const listKey = "qa:profiles";
const bindingKey = "qa:linked-backup";
const preferenceKey = "quantum-recommendation-preferences";
type Binding = { path: string; digest: string };
type Profiles = Record<string, string>;
function profiles(): Profiles {
  return { default: "主要檔案", ...JSON.parse(localStorage.getItem(listKey) || "{}") };
}
function changeProfile(id: string) {
  return invoke("switch_profile", { id });
}

type Preview = { digest: string; summary: ImportSummary };
type Merged = { preferences: Preferences; summary: ImportSummary; workspaceSettings?: Record<string, string> };
const filters = [{ name: "個人進度", extensions: ["json"] }];
function previewMessage(summary: ImportSummary) {
  return [
    `筆記新增 ${summary.newNotes} 筆、相同 ${summary.duplicateNotes} 筆、衝突 ${summary.conflictingNotes} 筆。`,
    `新增 ${summary.newSolvedProblems} 道已完成題目。衝突的筆記會另存副本。`,
    "此操作會套用檔案中的偏好、外觀和自訂模板，然後重新載入。確定載入至「" +
      (profiles()[profileId] || "目前檔案") +
      "」？",
  ].join("\n");
}
export function ProfilesPanel({
  persist,
  preferences,
}: {
  persist: () => Promise<unknown>;
  preferences: Preferences;
}) {
  const [names, setNames] = useState(profiles);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [binding, setBinding] = useState<Binding | null>(() =>
    JSON.parse(storage.getItem(bindingKey) || "null"),
  );
  const name = names[profileId] || "主要檔案";
  const suggestedName = "QA-" + name.replace(/[^\p{L}\d_-]/gu, "_") + ".json";
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setStatus("");
    try {
      await action();
    } catch (reason) {
      if ((reason as Error)?.name !== "AbortError") setStatus(String(reason));
    } finally {
      setBusy(false);
    }
  }
  function remember(path: string, digest: string) {
    const next = { path, digest };
    storage.setItem(bindingKey, JSON.stringify(next));
    setBinding(next);
  }
  async function publish(asNew: boolean) {
    await persist();
    const previous = asNew ? undefined : binding?.digest;
    const path = asNew
      ? await save({ title: "儲存到自己的同步資料夾", defaultPath: suggestedName, filters })
      : binding?.path;
    if (!path) return;
    const digest = await invoke<string>("export_backup", {
      path,
      preferences,
      workspaceSettings: portableSettings(),
      expectedDigest: previous,
    });
    remember(path, digest);
    setStatus("已寫入 " + name + " 的進度，請等雲端資料夾同步完成。");
  }
  async function pull(choose: boolean) {
    const selected = choose ? await open({ filters, title: "選取已同步的個人進度檔" }) : binding?.path;
    if (typeof selected !== "string") return;
    const path = selected;
    const preview = await invoke<Preview>("preview_backup", { path });
    if (!confirm(previewMessage(preview.summary))) return;
    await persist();
    const imported = await invoke<Merged>("import_backup", { path, digest: preview.digest });
    if (imported.workspaceSettings) restoreSettings(imported.workspaceSettings);
    storage.setItem(preferenceKey, JSON.stringify(imported.preferences));
    remember(path, preview.digest);
    setStatus("已載入進度。");
    location.reload();
  }
  function add() {
    const label = prompt("為個人檔案命名，例如「競賽」或「面試」")?.trim();
    if (!label) return;
    if (label.length > 36 || Object.values(names).includes(label)) return setStatus("名稱重複或超過 36 字。");
    const next = { ...names, [crypto.randomUUID()]: label };
    localStorage.setItem(listKey, JSON.stringify(next));
    setNames(next);
    setStatus("已新增檔案，選擇名稱即可切換。");
  }
  return (
    <section className="panel profiles" aria-busy={busy}>
      <div className="row title-row">
        <h2>個人檔案與同步</h2>
        <small className="muted">目前使用 · {name}</small>
      </div>
      <div className="row action-row">
        <select
          aria-label="目前個人檔案"
          value={profileId}
          disabled={busy || !durableStorage()}
          onChange={(e) => {
            const id = e.target.value;
            if (confirm("儲存進度並" + "重新啟動 App" + "，切換至「" + names[id] + "」？"))
              void run(async () => {
                await persist();
                await changeProfile(id);
              });
          }}
        >
          {Object.entries(names).map(([id, title]) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </select>
        <button type="button" onClick={add} disabled={busy || !durableStorage()}>
          新增個人檔案
        </button>
      </div>
      <p className="muted">
        每份個人檔案分開保存筆記、題單、模板和外觀。桌面版另外管理 ChatGPT 授權，本機個人檔案沒有密碼鎖。
      </p>
      <h3>跨電腦同步</h3>
      <p>
        先將進度存到 OneDrive、iCloud Drive 或其他同步資料夾。換電腦後選擇對應的個人檔案，載入同一份
        JSON。每次換機先載入，練習結束後更新檔案。
      </p>
      <p className="muted">
        手動同步包含筆記、草稿、對話、自訂模板、偏好、匯入的字型與平台完成紀錄。請妥善保管這份明文檔案。登入憑證、編譯器及本機路徑留在裝置上。
      </p>
      {binding && <p className="path">{binding.path}</p>}
      <div className="row action-row">
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={() => void run(() => publish(!binding))}
        >
          {binding ? "更新同步檔" : "建立同步檔"}
        </button>
        <button type="button" disabled={busy} onClick={() => void run(() => pull(!binding))}>
          載入同步檔
        </button>
        {binding && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              storage.removeItem(bindingKey);
              setBinding(null);
              setStatus("已解除連結，原檔案已保留。");
            }}
          >
            解除連結
          </button>
        )}
      </div>
      {(busy || status) && <p role="status">{busy ? "正在處理進度檔…" : status}</p>}
    </section>
  );
}
