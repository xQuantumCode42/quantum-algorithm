import { createElement, useMemo, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import katex from "katex";
import type { TestCase } from "./practice";

export type Details = {
  statement: string;
  format?: "markdown" | "html";
  cases: TestCase[];
  snippets?: { langSlug: string; code: string }[];
  signature?: { name?: string; params?: {type:string; name:string}[]; return?: {type: string} };
};

type Fragment = { tag: string; children: Fragment[]; text?: string; index?: number; prefix?: string; literals?: string[]; src?: string };
const safe = new Set("div p span h2 h3 h4 h5 h6 br ul ol li b strong em i sub sup pre code blockquote table thead tbody tr td th hr kbd var".split(" "));
const formula = /(\$[^$\n]+\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\])/g;

export function readStatement(source: string, html: boolean) {
  const parts: string[] = [];
  function inline(content: string): Fragment[] {
    return content.split(formula).filter(Boolean).map((text,i) => {
      if (i%2) return {tag:"math",text,children:[]};
      const value = text.trim();
      const index = /[a-zA-Z\u3400-\u9fff]{2}/.test(value) ? parts.push(value)-1 : undefined;
      return {tag:"text",text,index,children:[]};
    });
  }
  function markdown(line: string): Fragment {
    const literals: string[] = [];
    // The mirror sometimes repeats a trailing dollar after the last number of an arrow chain.
    const source = line.replace(/(\$\s*→\s*\$\s*\d+)\s*\$(?=[.。]?\s*$)/u,"$1");
    const prefix = source.match(/^\s*(?:#{1,6}|\d+\.|[-*+>])\s+/)?.[0] ?? "";
    const value = source.slice(prefix.length).replace(/\x60[^\x60]+\x60|%I64d|%lld|\b(?:cin|cout)\b|[CС]\+\+|\$[^$\n]+\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/g,
      token => "⟦" + (literals.push(token)-1) + "⟧");
    const index = /[a-zA-Z]{2}/.test(value) ? parts.push(value)-1 : undefined;
    return {tag:"line",text:source,index,prefix,literals,children:[]};
  }
  function visit(node: Node): Fragment[] {
    if (node.nodeType === Node.TEXT_NODE) return inline(node.textContent ?? "");
    if (!(node instanceof HTMLElement)) return [];
    let tag = node.tagName.toLowerCase();
    if (["script","style","form","button","iframe","object","svg","template"].includes(tag) ||
      node.matches(".copy-to-clipboard, .sample-tests, .sample-test")) return [];
    if (tag === "img") {
      try {
        const url = new URL(node.getAttribute("src") || "", "https://codeforces.com/");
        if (url.protocol === "https:" && /(^|\.)(leetcode\.com|leetcode\.cn|leetcode\.com\.cn|leetcode-cn\.com|codeforces\.com|codeforces\.org|codeforces\.ml|leetcodestatic\.com)$/.test(url.hostname)) {
          return [{tag,src:url.href,text:node.getAttribute("alt") || "",children:[]}];
        }
      } catch { /* Discard unsupported image links. */ }
      return [];
    }
    if (node.matches(".title,.section-title")) tag="h3";
    if (node.matches(".property-title")) tag="strong";
    if (node.matches("pre,code,kbd,var,.tex-span,.math-tex,.example-block")) {
      if (node.matches(".tex-span,.math-tex")) return inline(node.textContent ?? "");
      return [{tag:tag === "div" ? "pre" : tag,text:node.textContent ?? "",children:[]}];
    }
    const children = Array.from(node.childNodes).flatMap(visit);
    return safe.has(tag) ? [{tag,children}] : children;
  }
  let blocks: Fragment[];
  if (html) {
    // Templates are inert. Only the tags above are recreated in the visible document.
    const template = document.createElement("template");
    template.innerHTML = source;
    blocks = Array.from(template.content.childNodes).flatMap(visit);
  } else {
    blocks = source.split(/(\x60\x60\x60[\s\S]*?\x60\x60\x60)/).filter(Boolean).flatMap((block,i):Fragment[] => {
      if (block.startsWith("\x60\x60\x60")) return [{tag:"pre",text:block.slice(3,-3),children:[]}];
      return block.split(/\n{2,}/).map(p => ({tag:"markdown", children:p.split("\n").map(markdown)}));
    });
  }
  return {blocks,parts};
}

function math(text:string, key:number) {
  const value = text.startsWith("$") ? text.slice(1,-1) : text.slice(2,-2);
  return <span key={key} dangerouslySetInnerHTML={{__html:katex.renderToString(value,{
    trust:false,throwOnError:false,displayMode:text.startsWith("\\["),maxExpand:500,maxSize:20,
  })}}/>;
}

type Props = { content: Details; connected: boolean; renderMarkdown:(v:string)=>ReactNode };
export function Statement({ content, connected, renderMarkdown }: Props) {
  const {parts,blocks} = useMemo(() => readStatement(content.statement, content.format === "html"), [content]);
  const [translated,setTranslated] = useState<string[]>();
  const [zh,setZh] = useState(false);
  const [loading,setLoading] = useState(false);
  const [message,setMessage] = useState("");
  const missing = translated?.filter(item => !item).length ?? 0;
  async function translate() {
    const pending = parts.flatMap((_,i) => translated?.[i] ? [] : [i]);
    setMessage("");
    setLoading(true);
    try {
      const items = await invoke<string[]>("translate_problem",{parts:pending.map(i => parts[i])});
      if (items.length !== pending.length) throw Error("無法對應譯文，請重試。");
      const next = translated?.slice() ?? parts.map(() => "");
      pending.forEach((index,i) => {
        if (items[i]?.trim()) next[index] = items[i];
      });
      setTranslated(next);
      setZh(true);
    } catch(e) {setMessage(String(e));}
    finally {setLoading(false);}
  }
  function render(block: Fragment, key:number): ReactNode {
    const {tag,children,src,text,index} = block;
    if (tag==="text") return zh && index !== undefined && translated?.[index] ? text!.replace(text!.trim(),()=>translated[index]) : text;
    if (tag==="line") {
      const value = zh && index !== undefined && translated?.[index];
      return value ? block.prefix! + value.replace(/⟦(\d+)⟧/g,(_,n) => block.literals![Number(n)]) : text;
    }
    if (tag==="math") return math(text!,key);
    if (tag==="img") return <img key={key} src={src} alt={text} loading="lazy" referrerPolicy="no-referrer"/>;
    if (tag==="markdown") return <div key={key}>{renderMarkdown(children.map(render).join("\n"))}</div>;
    if (tag==="br" || tag==="hr") return createElement(tag,{key});
    return createElement(tag,{key},text ?? children.map(render));
  }
  return <>
    <div className="row translation-bar">
      <button type="button" disabled={loading || (!connected && !translated) || !parts.length} onClick={() => translated ? setZh(!zh) : void translate()}>
        {loading ? "翻譯中…" : zh ? "查看原文" : translated ? "查看繁中" : "翻譯成繁體中文"}
      </button>
      {zh && missing > 0 && <>
        <small role="status">有 {missing} 段保留原文</small>
        <button type="button" disabled={!connected || loading} onClick={() => void translate()}>補譯缺漏段落</button>
      </>}
      <small>{connected ? "ChatGPT 訂閱" : "請在設定連結 ChatGPT"}</small>
    </div>
    {message && <p role="alert" className="error">{message}</p>}
    <section className="problem-body">{blocks.map(render)}</section>
    {content.cases.map((row,i)=><details key={i} className="sample-pair" open>
      <summary>範例 {i+1}</summary><small>輸入</small><pre>{row.input}</pre>
      {row.expected != null && <><small>輸出</small><pre>{row.expected}</pre></>}
    </details>)}
  </>;
}
