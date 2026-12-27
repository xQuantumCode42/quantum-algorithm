import { storage as localStorage } from "./storage";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Graph } from "./practice";
import { builtInTemplates, templateLanguages, type Template, type TemplateLanguage } from "./templates";

const storageKey = "quantum-cpp-templates-v1";
const allowedImage = /^(?:data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+|https:\/\/[^\s]+)$/i;

function readTemplates(): Template[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    if (!Array.isArray(stored)) return [];
    const templates: Template[] = [];
    for (const item of stored) {
      if (!item || !["id", "title", "category", "guide"].every(key => typeof item[key] === "string")) continue;
      // Older entries stored only a C++ string under the same key.
      const code = typeof item.code === "string" ? { "C++": item.code } : item.code;
      if (!code || typeof code !== "object" || Array.isArray(code)) continue;
      if (templateLanguages.some(lang => code[lang] !== undefined && typeof code[lang] !== "string")) continue;
      if (!builtInTemplates.some(t => t.id === item.id) && !templateLanguages.some(lang => code[lang]?.trim())) continue;
      templates.push({ ...item, code });
    }
    return templates;
  } catch { return []; }
}

function firstLanguage(template: Template): TemplateLanguage {
  return templateLanguages.find(lang => template.code[lang]?.trim()) ?? "C++";
}

export function TemplateLibrary() {
  const [custom, setCustom] = useState(readTemplates);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [language, setLanguage] = useState<TemplateLanguage>("C++");
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState<Template>();
  const [message, setMessage] = useState("");
  const popup = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const [left, setLeft] = useState(0);
  const overrides = new Map(custom.map(template => [template.id, template]));
  const all = [...builtInTemplates.map(template => {
    const override = overrides.get(template.id);
    return override ? { ...override, code: { ...template.code, ...override.code } } : template;
  }),
    ...custom.filter(template => !builtInTemplates.some(built => built.id === template.id))];
  const active = all.find(template => template.id === selected);
  const code = (draft ?? active)?.code[language] ?? "";
  const filter = query.trim().toLowerCase();
  const visible = all.filter(template => (template.title + " " + template.id + " " + template.category).toLowerCase().includes(filter));
  const categories = [...new Set(visible.map(template => template.category))];

  function close() {
    setDraft(undefined);
    setSelected("");
    setExpanded(false);
    setMessage("");
    trigger.current?.focus();
  }
  useEffect(() => {
    if (!active && !draft) return;
    popup.current?.focus();
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); }
    }
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [selected, expanded, !!draft]);

  function create(title = "", code = "", lang: TemplateLanguage = "C++") {
    setLanguage(lang);
    setDraft({ id: crypto.randomUUID(), title, code: { [lang]: code }, category: "自訂", guide: "" });
    setExpanded(true);
    setMessage("");
  }

  function save() {
    if (!draft?.title.trim() || !draft.category.trim() || !code.trim()) return;
    const saved = { ...draft, title: draft.title.trim(), category: draft.category.trim() };
    // Only persist user edits so untouched languages can receive catalog updates.
    const defaults = builtInTemplates.find(template => template.id === saved.id);
    saved.code = Object.fromEntries(templateLanguages
      .filter(lang => saved.code[lang]?.trim() && saved.code[lang] !== defaults?.code[lang])
      .map(lang => [lang, saved.code[lang]]));
    const next = custom.filter(template => template.id !== saved.id);
    if (Object.keys(saved.code).length || saved.title !== defaults?.title
      || saved.category !== defaults.category || saved.guide !== defaults.guide) next.push(saved);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setCustom(next);
      setSelected(saved.id);
      setDraft(undefined);
      setMessage("已儲存模板。");
    } catch { setMessage("儲存失敗。請縮小圖片或減少模板內容。"); }
  }

  async function attachImage(file?: File) {
    if (!draft || !file) return;
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type) || file.size > 700_000) {
      setMessage("請選擇不超過 700 KB 的 PNG、JPEG、WebP 或 GIF。");
      return;
    }
    const id = draft.id;
    const reader = new FileReader();
    reader.onload = () => {
      setDraft(current => current?.id === id ? { ...current, guide: current.guide + "\n\n![說明圖片](" + reader.result + ")\n" } : current);
    };
    reader.onerror = () => setMessage("無法讀取圖片。");
    reader.readAsDataURL(file);
  }

  return <section className="template-library">
    <h2>演算法模板</h2>
    <input aria-label="搜尋演算法模板" type="search" placeholder="搜尋模板" value={query} onChange={e => setQuery(e.target.value)}/>
    <div className="row template-actions">
      <button type="button" onClick={e => { trigger.current = e.currentTarget; create(); }}>新增</button>
      <label className="template-import">匯入檔案<input type="file" accept=".cpp,.cc,.cxx,.py,.java" onChange={async e => {
        const input = e.currentTarget;
        const file = input.files?.[0];
        input.value = "";
        if (!file) return;
        if (file.size > 180_000) { setMessage("模板檔不可超過 180 KB。"); return; }
        trigger.current = input;
        try {
          const lang = /\.py$/i.test(file.name) ? "Python" : /\.java$/i.test(file.name) ? "Java" : "C++";
          create(file.name.replace(/\.(cpp|cc|cxx|py|java)$/i, ""), await file.text(), lang);
        } catch { setMessage("無法讀取模板檔。"); }
      }}/></label>
    </div>
    {categories.map(category => <details key={category} open={filter ? true : undefined}>
      <summary>{category} <small>{visible.filter(template => template.category === category).length}</small></summary>
      {visible.filter(template => template.category === category).map(template => <button type="button" key={template.id}
        aria-pressed={selected === template.id} onClick={e => {
          trigger.current = e.currentTarget;
          setLeft(e.currentTarget.closest("aside")?.getBoundingClientRect().right ?? 0);
          setSelected(template.id);
          setLanguage(firstLanguage(template));
          setExpanded(false);
          setMessage("");
        }}>{template.title}</button>)}
    </details>)}
    {!categories.length && <p>沒有符合的模板。</p>}
    {!active && !draft && message && <p role="status">{message}</p>}
    {/* Keep both layers outside the sticky sidebar's stacking context. */}
    {(active || draft) && createPortal(<>
      {expanded && <div className="template-backdrop" onClick={close}/>}
      <section ref={popup} tabIndex={-1} role="dialog" aria-label={draft ? "編輯模板" : active?.title}
        className={expanded ? "panel template-expanded" : "panel template-popup"} style={expanded ? undefined : { left: left + 8 }}>
        <div className="row title-row"><h2>{draft ? "編輯模板" : active?.title}</h2><button type="button" onClick={close}>關閉</button></div>
        <label className="row template-language">程式語言
          <select aria-label="模板程式語言" value={language} onChange={event => {
            setLanguage(event.target.value as TemplateLanguage);
            setMessage("");
          }}>
            {templateLanguages.map(lang => <option key={lang} value={lang}>{lang}</option>)}
          </select>
        </label>
        {draft ? <div className="practice-tools">
          <label className="field">名稱<input maxLength={100} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })}/></label>
          <label className="field">分類<input maxLength={50} value={draft.category} onChange={e => setDraft({ ...draft, category: e.target.value })}/></label>
          <label className="field">{language} 程式碼
            <textarea rows={12} value={code} spellCheck={false}
              onChange={e => setDraft({ ...draft, code: { ...draft.code, [language]: e.target.value } })}/>
          </label>
          <label className="field">Markdown 解說<textarea rows={8} value={draft.guide} onChange={e => setDraft({ ...draft, guide: e.target.value })}/></label>
          <label className="field">加入圖片<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={e => {
            void attachImage(e.target.files?.[0]); e.target.value = "";
          }}/></label>
          <button type="button" disabled={!draft.title.trim() || !draft.category.trim() || !code.trim()} onClick={save}>儲存模板</button>
        </div> : active && <>
          <div className="row template-actions">
            <button type="button" disabled={!code.trim()} onClick={async () => {
              try { await navigator.clipboard.writeText(code); setMessage("已複製程式碼。"); }
              catch { setMessage("無法寫入剪貼簿。可以選取下方程式碼手動複製。"); }
            }}>複製程式碼</button>
            {!expanded && <button type="button" onClick={() => setExpanded(true)}>詳細解說</button>}
            <button type="button" onClick={() => { setDraft({ ...active }); setExpanded(true); }}>編輯</button>
          </div>
          {expanded && <div className="markdown"><ReactMarkdown skipHtml remarkPlugins={[remarkGfm]}
            urlTransform={url => allowedImage.test(url) ? url : ""}
            components={{
              img: ({ src, alt }) => src ? <img src={src} alt={alt ?? ""} loading="lazy" referrerPolicy="no-referrer"/> : null,
              a: ({ children }) => <span>{children}</span>,
              code: ({ className, children }) => className === "language-graph" ? <Graph text={String(children)}/> : <code>{children}</code>,
            }}>{active.guide || "尚未填寫解說。"}</ReactMarkdown></div>}
          {code.trim() ? <pre className="code-block"><code>{code}</code></pre>
            : <p className="muted">這個模板還沒有 {language} 版本。點「編輯」即可新增。</p>}
        </>}
        {message && <p role="status">{message}</p>}
      </section>
    </>, document.body)}
  </section>;
}
