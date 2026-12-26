import { cpp } from "@codemirror/lang-cpp";
import { java } from "@codemirror/lang-java";
import { python } from "@codemirror/lang-python";
import { StreamLanguage, type StreamParser } from "@codemirror/language";
import { sql, MySQL, MSSQL, PostgreSQL, PLSQL, type SQLDialect } from "@codemirror/lang-sql";
import { c, csharp, dart, scala, kotlin } from "@codemirror/legacy-modes/mode/clike";
import { erlang } from "@codemirror/legacy-modes/mode/erlang";
import { go } from "@codemirror/legacy-modes/mode/go";
import { javascript } from "@codemirror/lang-javascript";
import { php } from "@codemirror/lang-php";
import { elixir } from "codemirror-lang-elixir";
import { ruby } from "@codemirror/legacy-modes/mode/ruby";
import { rust } from "@codemirror/legacy-modes/mode/rust";
import { scheme } from "@codemirror/legacy-modes/mode/scheme";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { swift } from "@codemirror/legacy-modes/mode/swift";

const modes: Record<string, StreamParser<unknown>> = {
  C: c, "C#": csharp, Kotlin: kotlin, Scala: scala, Swift: swift, Dart: dart, Ruby: ruby, Bash: shell,
  Go: go, Rust: rust, Racket: scheme, Erlang: erlang,
};

const pythonNames = new Set(["Python", "Python3", "Pandas"]);
export const dialects: Record<string, SQLDialect> = { MySQL, "MS SQL Server": MSSQL, PostgreSQL, Oracle: PLSQL };

function languageGroup(language: string) {
  if (["React","Vanilla JS","JavaScript","TypeScript"].includes(language)) return "JavaScript";
  return language;
}

export function languageTools(language: string) {
  if (dialects[language]) return sql({ dialect: dialects[language] });
  const lang = pythonNames.has(language) ? "Python" : language;
  const mode = lang === "C++" ? cpp() : lang === "Python" ? python() : lang === "Java" ? java()
    : lang === "PHP" ? php({ plain: true }) : lang === "Elixir" ? elixir()
    : languageGroup(lang) === "JavaScript" ? javascript({ jsx: lang === "React", typescript: lang === "TypeScript" })
    : modes[lang] ? StreamLanguage.define(modes[lang]) : [];
  return mode;
}
