// The original profile keeps its original keys and data directory.
let available = true;
const memory = new Map<string, string>();
const localStorage = (() => {
  try {
    const store = window.localStorage;
    store.getItem("qa:profiles");
    return store;
  } catch {
    available = false;
    return {
      get length() {
        return memory.size;
      },
      key: (index: number) => [...memory.keys()][index] ?? null,
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, val: string) => {
        memory.set(key, val);
      },
      removeItem: (key: string) => {
        memory.delete(key);
      },
    };
  }
})();
export const device = localStorage;
export function durableStorage() {
  return available;
}
export let profileId = "default";
let prefix = "";
export function useProfile(id: string) {
  if (!/^(default|[0-9a-f-]{36})$/.test(id)) throw Error("個人檔案 ID 格式錯誤。");
  profileId = id;
  prefix = id === "default" ? "" : "qa:" + id + ":";
}
useProfile(profileId);
export const storage = {
  getItem: (key: string) => localStorage.getItem(prefix + key),
  setItem: (key: string, value: string) => localStorage.setItem(prefix + key, value),
  removeItem: (key: string) => localStorage.removeItem(prefix + key),
};
export function portableSettings() {
  const result: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)!;
    if (key.startsWith(prefix) && transferable(key.slice(prefix.length)))
      result[key.slice(prefix.length)] = localStorage.getItem(key)!;
  }
  return result;
}
// Include only preferences, local templates and running clocks. Never restore handles or credentials.
function transferable(key: string) {
  return /^(practice:(appearance|custom-name|custom-font|auto|ui-zoom|editor-font-size|height-mode)|practice-timer:.+|practice-(width|height)|quantum-(workspace-view-v1|recommendation-preferences|cpp-templates-v1))$/.test(
    key,
  );
}
export function restoreSettings(settings: Record<string, unknown>) {
  const entries = Object.entries(settings).filter(
    ([key, value]) => transferable(key) && typeof value === "string",
  );
  const old = entries.map(([key]) => [key, storage.getItem(key)] as const);
  try {
    for (const [key, value] of entries) {
      if (
        ["practice:appearance", "quantum-workspace-view-v1", "quantum-recommendation-preferences"].includes(key)
      ) {
        const parsed = JSON.parse(String(value));
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
          throw Error("同步檔包含無效的工作區設定。");
      }
      storage.setItem(key, String(value));
    }
  } catch (e) {
    for (const [key] of old) storage.removeItem(key);
    for (const [key, value] of old) if (value !== null) storage.setItem(key, value);
    throw e;
  }
}
