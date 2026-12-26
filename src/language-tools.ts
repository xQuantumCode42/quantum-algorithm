import { EditorState } from "@codemirror/state";
import { cpp } from "@codemirror/lang-cpp";
import { java } from "@codemirror/lang-java";
import { python } from "@codemirror/lang-python";
import { StreamLanguage, syntaxTree, type StreamParser } from "@codemirror/language";
import { completeFromList, completeAnyWord, type CompletionContext, type Completion } from "@codemirror/autocomplete";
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
import { mySQL, msSQL, pgSQL, plSQL } from "@codemirror/legacy-modes/mode/sql";

const modes: Record<string, StreamParser<unknown>> = {
  C: c, "C#": csharp, Kotlin: kotlin, Scala: scala, Swift: swift, Dart: dart, Ruby: ruby, Bash: shell,
  Go: go, Rust: rust, Racket: scheme, Erlang: erlang, MySQL: mySQL, PostgreSQL: pgSQL,
  "MS SQL Server": msSQL, Oracle: plSQL,
};

const pythonNames = new Set(["Python", "Python3", "Pandas"]);
const commonMethods: Record<string, string> = {
  vector: "push_back pop_back emplace_back insert erase emplace clear at front back data size capacity empty reserve resize shrink_to_fit begin end rbegin rend swap assign",
  string: "substr find rfind compare append push_back pop_back size length empty clear replace insert erase at front back begin end c_str starts_with ends_with",
  map: "insert erase find count contains at size empty clear begin end lower_bound upper_bound emplace",
  set: "insert erase find count contains size empty clear begin end lower_bound upper_bound",
  queue: "push pop emplace front back size empty swap",
  stack: "push pop emplace top size empty swap",
  deque: "push_front push_back pop_front pop_back front back at size empty clear begin end insert erase",
  list: "append extend insert remove pop clear index count sort reverse copy",
  dict: "get pop items keys values update clear setdefault copy popitem",
  str: "split strip lstrip rstrip startswith endswith join replace find index lower upper count isdigit isalpha format",
  Set: "add remove contains size isEmpty clear iterator addAll removeAll toArray",
  List: "add addAll remove get set contains size isEmpty clear indexOf lastIndexOf sort subList toArray iterator",
  Map: "put putIfAbsent get getOrDefault containsKey containsValue keySet values entrySet merge computeIfAbsent size remove clear isEmpty",
  String: "length substring charAt compareTo equals split indexOf contains startsWith endsWith trim toCharArray replace",
  Queue: "offer poll peek add remove contains size clear isEmpty",
  Array: "push pop shift unshift filter map reduce sort slice splice reverse indexOf includes join forEach find",
  Vec: "push pop len get iter insert remove sort reverse clear contains is_empty",
};
const aliases: Record<string, string> = {
  ArrayList:"List", LinkedList:"List", Vector:"List", HashMap:"Map", TreeMap:"Map", TreeSet:"Set", HashSet:"Set",
  PriorityQueue:"Queue", priority_queue:"stack", unordered_map:"map", unordered_set:"set", multiset:"set",
};
const libraryMembers: Record<string, string> = {
  JavaScript: "map filter reduce forEach push pop slice splice sort includes join find indexOf entries keys values length has add set get delete",
  "C#": "Add Remove Contains IndexOf Sort Clear Count Length ToArray Select Where OrderBy First Last ToString TryGetValue",
  Ruby: "each map select reject reduce sort push pop shift unshift length size empty first last keys values",
  Swift: "append remove removeLast insert count isEmpty sorted map filter reduce first last contains",
  Go: "Len Less Swap Push Pop PushBack PushFront Front Back Remove Next String Read Write Scan Println",
  Scala: "map flatMap filter foldLeft sorted reverse head tail size length contains getOrElse foreach",
  Kotlin: "add addAll remove removeAt size first last sorted sort map filter forEach contains getOrNull",
  Rust: "push pop len iter into_iter is_empty sort sort_unstable insert remove get contains unwrap collect map filter",
  PHP: "count push pop add insert remove get set contains sort current next key valid offsetGet offsetSet",
  Dart: "add addAll remove removeAt sort length first last isEmpty isNotEmpty contains map where toList forEach",
  Elixir: "map reduce filter sort length count member at fetch split join reverse each take zip",
  Erlang: "map foldl foldr reverse member sort filter length nth append foreach",
  Racket: "map foldl foldr filter sort length list-ref cons car cdr reverse append",
  Bash: "read echo printf sort cut awk grep head tail tr wc uniq",
  C: "first second data size length capacity next prev left right value key",
  SQL: "COUNT SUM AVG MIN MAX COALESCE CAST ROUND ROW_NUMBER RANK DENSE_RANK OVER PARTITION SELECT FROM WHERE JOIN GROUP ORDER LIMIT",
  Pandas: "head tail describe sort_values groupby merge join dropna fillna iloc loc apply agg reset_index columns shape values",
};

function languageGroup(language: string) {
  if (/SQL|Oracle/.test(language)) return "SQL";
  if (["React","Vanilla JS","JavaScript","TypeScript"].includes(language)) return "JavaScript";
  if (language === "Python3") return "Python";
  return language;
}

const defaults: Record<string, string> = {
  "C++":"vector string map set queue stack deque", Java:"List Map Set String Queue",
  Python:"list dict str", Rust:"Vec", "C#":"List String", Go:"", Ruby:"Array",
};
const globals: Record<string, string> = {
  "C++":"vector map set unordered_map unordered_set queue priority_queue stack deque string pair cout cin sort reverse lower_bound upper_bound",
  Java:"System ArrayList List HashMap Map HashSet Set Scanner String StringBuilder Arrays Collections Math PriorityQueue",
  Python:"print input int range enumerate zip dict set list str len min max sorted sum reversed map",
};

function memberTypes(source: string, name: string, lang: string) {
  // Infer common contest declarations, including nested C++ generics and Python literals.
  const pattern = new RegExp("\\b(\\w+)(?:\\s*<[^;{}()\\n]*>)?\\s+[*&]*" + name + "\\b", "g");
  const declared = [...source.matchAll(pattern)].pop()?.[1];
  const value = [...source.matchAll(new RegExp("\\b" + name + "\\s*(?::\\s*(\\w+)[^=\\n]*)?=\\s*(.+)", "g"))].pop();
  const rhs = value?.[2] ?? "";
  const ctor = rhs.match(/^(?:new\s+)?(\w+)\s*(?:<.*>)?\(/)?.[1];
  const literal = rhs.startsWith("[") ? (lang === "Python" ? "list" : "Array")
    : rhs.startsWith("{") ? "dict" : /^["']/.test(rhs) ? (lang === "Python" ? "str" : "String") : "";
  const type = value?.[1] || ctor || literal || declared || name;
  if (type === "set" && lang === "Python") return ["pyset"];
  if (type === "array" && lang === "C++") return ["vector"];
  if (type === "String" && lang === "Python") return ["str"];
  if (Object.prototype.hasOwnProperty.call(commonMethods, type) || Object.prototype.hasOwnProperty.call(aliases, type)) return [aliases[type] ?? type];
  return (defaults[lang] ?? "").split(" ");
}

const builtins: Record<string, string> = {
  pyset:"add clear copy difference discard intersection pop remove union update",
  System:"out err in currentTimeMillis arraycopy", Math:"abs min max sqrt ceil floor pow log round",
  Arrays:"sort fill binarySearch asList copyOf stream", Collections:"sort reverse binarySearch min max frequency",
  out:"print println printf flush", std:globals["C++"],
  ...commonMethods,
};

export function languageTools(language: string) {
  const lang = pythonNames.has(language) ? "Python" : language;
  const mode = lang === "C++" ? cpp() : lang === "Python" ? python() : lang === "Java" ? java()
    : lang === "PHP" ? php({ plain: true }) : lang === "Elixir" ? elixir()
    : languageGroup(lang) === "JavaScript" ? javascript({ jsx: lang === "React", typescript: lang === "TypeScript" })
    : modes[lang] ? StreamLanguage.define(modes[lang]) : [];
  const words = libraryMembers[languageGroup(language)] ?? "";
  const globalWords = completeFromList((globals[lang] ?? words).split(" ").filter(Boolean));
  function complete(context: CompletionContext) {
    const node = syntaxTree(context.state).resolveInner(context.pos, -1);
    if (/String|Comment/.test(node.name)) return null;
    const dot = context.matchBefore(/\b\w+(?:\.|->|::)\w*$/);
    const word = context.matchBefore(/\w*$/);
    if (!dot || !word) {
      return globalWords(context) ?? completeAnyWord(context);
    }
    const source = context.state.sliceDoc(0, dot.from);
    const name = dot.text.split(/[.:-]/)[0];
    const types = Object.prototype.hasOwnProperty.call(builtins,name) ? [name] : memberTypes(source, name, lang);
    const members = new Map<string, Completion>();
    for (const type of types) {
      for (const label of (builtins[type] ?? "").split(" ").filter(Boolean)) {
        members.set(label, { label, type: "method", detail: type });
      }
    }
    if (!members.size || language === "Pandas") {
      for (const label of words.split(" ").filter(Boolean)) {
        members.set(label, { label, type: "method", detail: language });
      }
    }
    // Include locally declared methods and previously used members in any language.
    for (const entry of source.matchAll(/\b(?:def|fn|func|function|fun|void|int|bool|long|String|public)\s+(\w+)\s*\(|\b\w+\.(\w+)\(/g)) {
      const label = entry[1] ?? entry[2];
      if (!members.has(label)) members.set(label, { label, type: "method", detail: "文件" });
    }
    if (languageGroup(language) === "SQL" || language === "C") {
      for (const field of source.matchAll(/\b(?:int|char|float|double|long|bool|varchar|text|date)\s+([a-z_]\w*)|\b([a-z_]\w*)\s+(?:int|varchar|text|date|float)\b/gi)) {
        const label = field[1] ?? field[2];
        members.set(label, { label, type: "property", boost: 5 });
      }
    }
    return { from: word.from, options: [...members.values()], validFor: /^\w*$/ };
  }
  return [mode, EditorState.languageData.of(() => [{ autocomplete: complete }])];
}
