import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import "./rich-markdown.css";

export default function RichMarkdown({ children: text = "", components }: React.ComponentProps<typeof ReactMarkdown>) {
  const math = (text ?? "").replace(/(`+)[\s\S]*?\1|\\\[([\s\S]*?)\\\]|\\\(([^\n]*?)\\\)/g,
    (match, code, block, inline) => code ? match : block !== undefined ? "\n\n$$\n" + block + "\n$$\n\n" : "$" + inline + "$");
  return <ReactMarkdown skipHtml remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]} components={{
      img: ({ src, alt }) => typeof src === "string" && /^https:\/\//i.test(src)
        ? <img src={src} alt={alt ?? ""} loading="lazy" referrerPolicy="no-referrer"/>
        : <span>{alt}</span>,
      pre: ({ children }) => <div className="code-block markdown-pre">{children}</div>,
      ...components,
    }}>{math}</ReactMarkdown>;
}
