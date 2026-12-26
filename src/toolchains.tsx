import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

type Tool = { language: string; version: string; bytes: number; installed: boolean };
type Catalog = {
  root: string;
  supported: boolean;
  packages: Tool[];
  active: { language: string; received: number; stage: string } | null;
};
const size = (bytes: number) => (bytes / 1_000_000).toFixed(1) + " MB";

export function Toolchains() {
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

  async function install(language: string) {
    setPending(language);
    setError("");
    try {
      await invoke("install_toolchain", { language });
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
      {!catalog.supported && <p>可攜版安裝僅支援 Windows x64。</p>}
      <div className="tool-list">
        {catalog.packages.map(tool => {
          const active = catalog.active?.language === tool.language ? catalog.active : null;
          const loading = active || pending === tool.language;
          return <div className="tool-item" key={tool.language}>
            <div><h3>{tool.language}</h3><small>{tool.version} · {size(tool.bytes)}</small></div>
            {loading && <div role="status">
              <small>{active?.stage ?? "正在連線…"} {active && size(active.received) + " / " + size(tool.bytes)}</small>
              <progress aria-label={tool.language + " 安裝進度"} max={tool.bytes} value={active?.received ?? 0}/>
            </div>}
            {tool.installed ? <strong className="success">✓ 已安裝</strong> :
              <button disabled={!catalog.supported || !!pending || !!catalog.active} onClick={() => void install(tool.language)}>
                {loading ? "安裝中…" : "安裝 " + tool.language}
              </button>}
          </div>;
        })}
      </div>
    </>}
    {error && <p className="error" role="alert">{error} <button onClick={() => { setError(""); setRefresh(n => n + 1); }}>重新檢查</button></p>}
  </section>;
}
