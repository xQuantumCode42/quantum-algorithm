import { adapt, slug } from "./leetcode-runner";
import type { Details } from "./statement";
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { basicSetup } from "codemirror";
import { EditorView, keymap } from "@codemirror/view";
import { Compartment, EditorState, Prec } from "@codemirror/state";
import { indentLess, indentMore, insertTab } from "@codemirror/commands";
import { indentUnit } from "@codemirror/language";
import { acceptCompletion, autocompletion, startCompletion } from "@codemirror/autocomplete";
import { editorTheme } from "./appearance";
import { storage as localStorage } from "./storage";
import { ResizeBar } from "./practice-controls";
import { dialects, languageTools } from "./language-tools";
import { attachServer, type CompletionStatus } from "./completion";
import type { TestCase } from "./practice";

type Check = { ok: boolean; diagnostics: string; results: { status: string; output: string; stderr: string }[] };
type Props = {
  code: string; change: (value: string) => void; cases: TestCase[];
  leetcode?: Details;
  language: string; changeLanguage: (value: string) => void; languages: string[];
};
const runnable = ["C++", "Python", "Python3", "Java"];

const editorSizeKey = "practice:editor-font-size";
const defaultSize = 15;
const minSize = 10;
const maxSize = 32;

function CodePane({ language, code, change, fontSize, status, restart }: Pick<Props, "language" | "code" | "change"> & {
  fontSize: number;
  status: (value: CompletionStatus) => void;
  restart: number;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView>();
  const [warning, setWarning] = useState("");
  useEffect(() => {
    const provider = new Compartment();
    const editor = new EditorView({
      parent: host.current!,
      doc: code,
      extensions: [
        EditorView.cspNonce.of(document.querySelector<HTMLStyleElement>("#editor-theme")?.nonce ?? ""),
        basicSetup, editorTheme(), languageTools(language), EditorState.tabSize.of(4), indentUnit.of("    "),
        autocompletion({ selectOnOpen: false, filterStrict: true, interactionDelay: 0 }),
        provider.of(dialects[language] ? [] : autocompletion({ override: [] })),
        EditorView.contentAttributes.of({ "aria-label": language + " 程式碼", spellcheck: "false" }),
        Prec.highest(keymap.of([
          { key: "Tab", run: v => {
            if (acceptCompletion(v)) return true;
            if (!v.state.selection.main.empty) return indentMore(v);
            if (!language.startsWith("Python")) return insertTab(v);
            v.dispatch(v.state.replaceSelection("    "));
            return true;
          }, preventDefault: true },
          { key: "Shift-Tab", run: indentLess, preventDefault: true },
          { key: "Ctrl-Space", run: startCompletion },
        ])),
        EditorState.changeFilter.of(tr => {
          if (tr.docChanged && tr.newDoc.length > 18000) {
            setWarning("程式碼上限為 18,000 字，請縮短後再貼上。");
            return false;
          }
          return true;
        }),
        EditorView.updateListener.of(update => {
          if (update.docChanged) {
            setWarning("");
            change(update.state.doc.toString());
          }
        }),
      ],
    });
    view.current = editor;
    if (dialects[language]) status({ label: "CodeMirror SQL" });
    const stop = dialects[language] ? undefined : attachServer(editor, provider, language, status);
    return () => {
      stop?.();
      editor.destroy();
    };
  }, [language, change, restart, status]);
  useEffect(() => {
    const editor = view.current;
    if (editor && editor.state.doc.toString() !== code) {
      editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: code } });
    }
  }, [code]);
  useEffect(() => { view.current?.requestMeasure(); }, [fontSize]);
  return <><div className="code-pane" ref={host} style={{fontSize}}/>{warning && <p role="alert">{warning}</p>}</>;
}

export function PracticeEditor({ code, change, cases, language, changeLanguage, languages, leetcode }: Props) {
  const [useMethod, setUseMethod] = useState(true);
  const template = leetcode?.snippets?.find(row => row.langSlug === slug(language))?.code;
  const callable = !!leetcode?.signature?.name && !!template;
  const method = callable && useMethod && (language.startsWith("Python") ? !/^(?:if __name__|print\()/m.test(code)
    : language === "C++" ? !/\bmain\s*\(/.test(code) : !/\bstatic\s+void\s+main\s*\(/.test(code));
  const [full, setFull] = useState(false);
  const [engine, setEngine] = useState<CompletionStatus>({ label: "" });
  const [restart, setRestart] = useState(0);
  const [fontSize, setFontSize] = useState(() => {
    const saved = Number(localStorage.getItem(editorSizeKey));
    return Number.isInteger(saved) && saved >= minSize && saved <= maxSize ? saved : defaultSize;
  });
  useEffect(() => {
    localStorage.setItem(editorSizeKey, String(fontSize));
  }, [fontSize]);
  const [report, setReport] = useState<Check>();
  const [failure, setFailure] = useState("");
  const [running, setRunning] = useState(false);
  const [lint, setLint] = useState("");
  const revision = useRef(0);
  const executable = runnable.includes(language);
  useEffect(() => {
    revision.current++;
    setReport(undefined);
    setFailure("");
  }, [code, language, cases, method, leetcode]);
  useEffect(() => {
    let current = true;
    setLint("");
    if (method || language !== "C++" || !code.trim() || running || report) return;
    const timeout = window.setTimeout(() => {
      invoke<Check>("check_solution", { language, code }).then(
        result => { if (current) setLint(result.diagnostics); },
        error => { if (current) setLint(String(error)); },
      );
    }, 850);
    return () => { current = false; window.clearTimeout(timeout); };
  }, [language, code, running, report, method]);
  async function run(tests?: TestCase[]) {
    const request = revision.current;
    setRunning(true);
    setReport(undefined);
    setFailure("");
    try {
      const submission = method ? adapt(language, code, tests, leetcode) : { code, cases: tests };
      const result = await invoke<Check>("check_solution", { language, ...submission });
      if (request === revision.current) setReport(result);
    } catch (error) {
      if (request === revision.current) setFailure(String(error));
    } finally { setRunning(false); }
  }
  return <section className={full ? "editor-full" : "editor-region"} onKeyDown={e => {
    if (e.key === "Escape" && !e.defaultPrevented) setFull(false);
  }}>
    <div className="row editor-bar">
      <select aria-label="編輯器語言" value={language} onChange={e => changeLanguage(e.target.value)}>
        {languages.map(name => <option key={name}>{name}</option>)}
      </select>
      <small title="Ctrl+Space 顯示候選，方向鍵選取後按 Enter 或 Tab 套用。未選取時 Tab 縮排。">
        補全：{engine.label}
        {engine.retry
          ? <button type="button" onClick={() => setRestart(v => v + 1)}>重試</button>
          : " · Ctrl+Space"}
      </small>
      <div className="editor-font" role="group" aria-label="程式碼字級">
        <button type="button" aria-label="縮小程式碼" title="縮小程式碼" disabled={fontSize <= minSize} onClick={() => setFontSize(fontSize - 1)}>−</button>
        <button type="button" title="還原程式碼字級" aria-label="還原程式碼字級" onClick={() => setFontSize(defaultSize)}>{fontSize}px</button>
        <button type="button" aria-label="放大程式碼" title="放大程式碼" disabled={fontSize >= maxSize} onClick={() => setFontSize(fontSize + 1)}>+</button>
      </div>
      <button type="button" onClick={() => setFull(v => !v)}>{full ? "離開全螢幕" : "全螢幕"}</button>
    </div>
    {callable && <div className="row lc-method">
      <label className="check"><input type="checkbox" checked={useMethod} onChange={event=>setUseMethod(event.target.checked)}/>
        呼叫 Solution.{leetcode.signature?.name}</label>
      <button type="button" onClick={() => { if (!code.trim() || confirm("以原題的函式簽名取代目前程式碼？")) change(template!); }}>載入函式簽名</button>
      <small>{method ? "每個參數一行 JSON。支援基本型別和陣列，其他型別可切換標準輸入。" : "標準輸入模式"}</small>
    </div>}
    <div className="editor-sizer"><CodePane status={setEngine} restart={restart} fontSize={fontSize} code={code} change={change} language={language}/>
      {!full && <ResizeBar axis="height"/>}
    </div>
    {executable ? <div className="row">
      <button disabled={running || !code.trim()} onClick={() => run()}>{language.startsWith("Python") ? "檢查語法" : "編譯"}</button>
      <button className="primary judge-run" disabled={running || !code.trim()} onClick={() => run(cases.length ? cases : [{ input: "", expected: null }])}>
        {running ? "執行中…" : cases.length ? "執行全部測資（" + cases.length + "）" : "執行程式"}
      </button>
      <small>本機執行 · 每組限時 2 秒 · 請只執行可信任的程式碼</small>
    </div> : <small>本機執行支援 C++、Python 3 和 Java。</small>}
    {(failure || report?.diagnostics || lint) && <pre className="code-block">{failure || report?.diagnostics || lint}</pre>}
    {report && <div role="status">{!report.ok ? "編譯失敗" : !report.results.length ? "檢查成功" :
      report.results.filter(r => r.status === "通過").length + " 組通過，共 " + report.results.length + " 組"}</div>}
    {report?.results.map((test, i) => <details key={i} open={test.status !== "通過"}>
      <summary>測資 {i + 1} · {test.status}</summary>
      {cases[i]?.expected != null && <><small>預期輸出</small><pre className="code-block">{cases[i].expected}</pre></>}
      <small>實際輸出</small><pre className="code-block">{test.output || "（無輸出）"}</pre>
      {test.stderr && <pre className="code-block">{test.stderr}</pre>}
    </details>)}
  </section>;
}
