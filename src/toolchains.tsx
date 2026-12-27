import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

type Tool = { id: string; url: string; sha256: string; version: string; bytes: number; installed: boolean };
type Catalog = {
  root: string;
  platform: string;
  packages: { language: string; active: string | null; versions: Tool[] }[];
  active: { language: string; received: number; stage: string } | null;
};
const size = (bytes: number) => (bytes / 1_000_000).toFixed(1) + " MB";

export function Toolchains() {
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [catalog, setCatalog] = useState<Catalog>();
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let current = true;
    let timeout: number;
    async function readStatus() {
      try {
        const state = await invoke<Catalog>("toolchain_status");
        if (!current) return;
        setCatalog(state);
        if (state.active || pending) timeout = window.setTimeout(readStatus, 500);
      } catch (reason) {
        if (current) setError(String(reason));
      }
    }
    void readStatus();
    return () => { current = false; window.clearTimeout(timeout); };
  }, [pending, refresh]);

  async function install(language: string, id: string) {
    setPending(language);
    setError("");
    try {
      await invoke("install_toolchain", { id });
    } catch (reason) {
      setError(String(reason));
    } finally {
      setPending("");
      setRefresh(value => value + 1);
    }
  }

  return <section className="panel local-tools" aria-labelledby="tools-label">
    <h2 id="tools-label">本機工具鏈</h2>
    <p className="muted">安裝後立即用於編譯和執行測資。工具只放在下方資料夾，系統的 PATH 和 JAVA_HOME 都會維持原設定。</p>
    {catalog && <>
      <code className="tool-path">{catalog.root}</code>
      <small>{catalog.platform} · 每個版本分開儲存，可隨時切換。下載後驗證 SHA-256。</small>
      <div className="tool-list">
        {catalog.packages.map(group => {
          const language = group.language;
          const tool = group.versions.find(v => v.id === (choices[language] ?? group.active)) ?? group.versions[0];
          if (!tool) return <p key={language}>{language} 尚無適用此平台的版本。</p>;
          const active = catalog.active?.language === language ? catalog.active : null;
          const loading = active || pending === language;
          return <div className="tool-item" key={language}>
            <div><h3>{language}</h3>
              <select aria-label={language + " 版本"} disabled={!!pending || !!catalog.active} value={tool.id}
                onChange={e => setChoices({ ...choices, [language]: e.target.value })}>
                {group.versions.map(v => <option key={v.id} value={v.id}>{v.version}{v.id === group.active ? " · 使用中" : v.installed ? " · 已安裝" : ""}</option>)}
              </select>
              <small>{tool.url.split("/")[2]} · {size(tool.bytes)}</small>
              <details><summary>下載來源與校驗值</summary><code>{tool.url}</code><code>SHA-256 · {tool.sha256}</code></details>
            </div>
            {loading && <div role="status">
              <small>{active?.stage ?? "正在連線…"} {active && size(active.received) + " / " + size(tool.bytes)}</small>
              <progress aria-label={language + " 安裝進度"} max={tool.bytes} value={active?.received ?? 0}/>
            </div>}
            {group.active === tool.id ? <strong className="success">✓ 已安裝</strong> :
              <button disabled={!!pending || !!catalog.active} onClick={() => void install(language, tool.id)}>
                {loading ? "安裝中…" : tool.installed ? "切換版本" : "安裝 " + language}
              </button>}
          </div>;
        })}
      </div>
    </>}
    {error && <p className="error" role="alert">{error} <button onClick={() => { setError(""); setRefresh(n => n + 1); }}>重新檢查</button></p>}
  </section>;
}
