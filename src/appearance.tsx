import { useEffect, useRef, useState } from "react";
import { EditorView, lineNumbers } from "@codemirror/view";
import { cpp } from "@codemirror/lang-cpp";
import { oneDark } from "@codemirror/theme-one-dark";
import { githubLight, githubDark } from "@uiw/codemirror-theme-github";
import { vscodeLight, vscodeDark } from "@uiw/codemirror-theme-vscode";
import { solarizedLight, solarizedDark } from "@uiw/codemirror-theme-solarized";
import { tokyoNight } from "@uiw/codemirror-theme-tokyo-night";
import { nord } from "@uiw/codemirror-theme-nord";
import { dracula } from "@uiw/codemirror-theme-dracula";
import { siLeetcode, siCodeforces, siHackerrank, siCodechef } from "simple-icons";
import { storage } from "./storage";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/fira-code/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/source-code-pro/latin-400.css";
import "@fontsource/inconsolata/latin-400.css";
import "@fontsource/ubuntu-mono/latin-400.css";
import "@fontsource/roboto-mono/latin-400.css";
import "@fontsource/space-mono/latin-400.css";

const themes = [
  ["forest", "量子森林"],
  ["ocean", "深海藍"],
  ["lilac", "暮光紫"],
  ["rose", "玫瑰茶"],
  ["paper", "晨光白"],
  ["latte", "燕麥拿鐵"],
  ["mint", "薄荷綠"],
  ["slate", "極地灰"],
  ["leetcode", "LeetCode", siLeetcode],
  ["codeforces", "Codeforces", siCodeforces],
  ["hackerrank", "HackerRank", siHackerrank],
  ["codechef", "CodeChef", siCodechef],
] as const;
const schemes = {
  "One Dark": oneDark,
  "Tokyo Night": tokyoNight,
  Nord: nord,
  Dracula: dracula,
  "GitHub Dark": githubDark,
  "GitHub Light": githubLight,
  "VS Code Dark": vscodeDark,
  "VS Code Light": vscodeLight,
  "Solarized Dark": solarizedDark,
  "Solarized Light": solarizedLight,
};
const fonts = [
  "JetBrains Mono",
  "Fira Code",
  "IBM Plex Mono",
  "Source Code Pro",
  "Inconsolata",
  "Ubuntu Mono",
  "Roboto Mono",
  "Space Mono",
];
const key = "practice:appearance";
const custom = "QA Imported Mono";
type Style = { ui: string; editor: keyof typeof schemes; font: string };
const defaults: Style = { ui: "forest", editor: "One Dark", font: "JetBrains Mono" };
function read(): Style {
  let saved;
  try {
    saved = JSON.parse(storage.getItem(key) || "null");
  } catch {
    return defaults;
  }
  return {
    ui: themes.find(([id]) => id === saved?.ui)?.[0] ?? defaults.ui,
    editor: Object.prototype.hasOwnProperty.call(schemes, saved?.editor) ? saved.editor : defaults.editor,
    font: fonts.includes(saved?.font) || saved?.font === custom ? saved.font : defaults.font,
  };
}
export function editorTheme() {
  return schemes[read().editor];
}

function apply(style: Style) {
  const root = document.documentElement;
  root.dataset.theme = style.ui;
  root.style.setProperty("--mono", '"' + style.font + '", "JetBrains Mono", Consolas, monospace');
}
let activeFace: FontFace | undefined;
async function loadFont(url: string) {
  if (!/^data:font\/(woff2?|otf|ttf);base64,[a-z0-9+/=]+$/i.test(url)) throw Error("無效的字型資料。");
  const bytes = Uint8Array.from(atob(url.split(",")[1]), (ch) => ch.charCodeAt(0));
  const face = await new FontFace(custom, bytes).load();
  document.fonts.add(face);
  if (activeFace) document.fonts.delete(activeFace);
  activeFace = face;
}
export async function initializeAppearance() {
  const file = storage.getItem("practice:custom-font");
  if (file) {
    try {
      await loadFont(file);
    } catch {
      storage.removeItem("practice:custom-font");
    }
  }
  apply(read());
}

export function PlatformMark({ header = false, logo = false }: { header?: boolean; logo?: boolean }) {
  const current = themes.find(([id]) => id === document.documentElement.dataset.theme);
  if (!current || !current[2]) return null;
  return (
    <svg
      className={logo ? "brand-icon" : header ? "platform-mark header-mark" : "platform-mark"}
      aria-hidden="true"
      viewBox="0 0 24 24"
    >
      <path fill="currentColor" d={current[2].path} />
    </svg>
  );
}

export function Appearance({ changed }: { changed: () => void }) {
  const [style, setStyle] = useState(read);
  const [fileName, setName] = useState(storage.getItem("practice:custom-name"));
  const [error, setError] = useState("");
  function update(patch: Partial<Style>) {
    const next = { ...style, ...patch };
    storage.setItem(key, JSON.stringify(next));
    apply(next);
    setStyle(next);
    changed();
  }
  async function importFont(file: File) {
    setError("");
    try {
      const type = file.name.split(".").pop()?.toLowerCase();
      if (!type || !["woff", "woff2", "otf", "ttf"].includes(type) || file.size > 2 * 1024 * 1024)
        throw Error("請選擇 2 MB 以內的 WOFF、WOFF2、OTF 或 TTF 字型。");
      const bytes = new Uint8Array(await file.arrayBuffer());
      let content = "";
      for (let i = 0; i < bytes.length; i += 8192)
        content += String.fromCharCode(...bytes.subarray(i, i + 8192));
      const encoded = "data:font/" + type + ";base64," + btoa(content);
      const previous = storage.getItem("practice:custom-font");
      await loadFont(encoded);
      try {
        storage.setItem("practice:custom-font", encoded);
      } catch (e) {
        if (previous) await loadFont(previous);
        throw e;
      }
      storage.setItem("practice:custom-name", file.name);
      setName(file.name);
      update({ font: custom });
    } catch (e) {
      setError("匯入失敗，請檢查字型格式和剩餘容量。" + String(e));
    }
  }
  return (
    <section className="panel appearance">
      <div className="row title-row">
        <h2>外觀與編輯器</h2>
        <button type="button" className="text-button" onClick={() => update(defaults)}>
          還原預設
        </button>
      </div>
      <div className="swatches" role="group" aria-label="介面主題">
        {themes.map(([id, title, icon]) => (
          <button
            key={id}
            type="button"
            data-theme={id}
            aria-pressed={id === style.ui}
            onClick={() => update({ ui: id })}
          >
            <span className="sample-window" aria-hidden="true">
              <span />
              <span />
              <span />
              {icon && (
                <svg viewBox="0 0 24 24">
                  <path fill="currentColor" d={icon.path} />
                </svg>
              )}
            </span>
            <span>{title}</span>
            {style.ui === id && <b aria-hidden="true">✓</b>}
          </button>
        ))}
      </div>
      <div className="appearance-controls">
        <label className="field">
          編輯器主題
          <select value={style.editor} onChange={(e) => update({ editor: e.target.value as Style["editor"] })}>
            {Object.keys(schemes).map((id) => (
              <option key={id}>{id}</option>
            ))}
          </select>
        </label>
        <label className="field">
          程式碼字型
          <select value={style.font} onChange={(e) => update({ font: e.target.value })}>
            {fonts.map((f) => (
              <option key={f} style={{ fontFamily: f }}>
                {f}
              </option>
            ))}
            {fileName && <option value={custom}>{fileName}</option>}
          </select>
        </label>
        <label className="import-font">
          匯入字型
          <input
            type="file"
            accept=".ttf,.otf,.woff,.woff2"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void importFont(file);
            }}
          />
        </label>
        {fileName && (
          <button
            type="button"
            onClick={() => {
              if (style.font === custom) update({ font: defaults.font });
              storage.removeItem("practice:custom-font");
              storage.removeItem("practice:custom-name");
              if (activeFace) document.fonts.delete(activeFace);
              setName(null);
            }}
          >
            移除匯入字型
          </button>
        )}
      </div>
      <p className="muted">介面和程式碼配色分別儲存。可匯入一款 2 MB 內的 TTF、OTF、WOFF 或 WOFF2。</p>
      {error && <small role="alert">{error}</small>}
      <Preview style={style} />
    </section>
  );
}

function Preview({ style }: { style: Style }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const editor = new EditorView({
      parent: host.current!,
      doc: "// 0 O 1 l I   !=   ->   <=\nint count = 0;\nfor (auto x : values) {\n    if (x >= 42) ++count;\n}",
      extensions: [
        EditorView.cspNonce.of(document.querySelector<HTMLStyleElement>("#editor-theme")?.nonce ?? ""),
        EditorView.editable.of(false),
        lineNumbers(),
        cpp(),
        schemes[style.editor],
      ],
    });
    return () => editor.destroy();
  }, [style.editor, style.font]);
  return <div className="editor-preview" ref={host} aria-label="程式碼預覽" />;
}
