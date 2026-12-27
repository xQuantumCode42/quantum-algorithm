import { Appearance, initializeAppearance, PlatformMark } from "./appearance";
import { ProfilesPanel } from "./profiles";
import { storage as localStorage, durableStorage, useProfile, portableSettings, restoreSettings } from "./storage";
import { Statement, type Details } from "./statement";
import { Toolchains } from "./toolchains";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { invoke, open, save, browser } from "./transport";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { PracticeEditor } from "./editor";
import { PracticeTimer, ResizeBar } from "./practice-controls";
import { Graph, type GraphFormat, type TestCase } from "./practice";
import { TemplateLibrary } from "./template-library";
import "./style.css";
import "./appearance.css";

type Page = "practice" | "notes" | "settings";
type Mode = "hint" | "solution";
export type Problem = { id: string; title: string; platform: "lc" | "cf"; topic: string; level: number; focus: string; rating?: number };
export type Note = { problem: string; topic: string; language: string; date: string; result: string; focus: string; observation: string; workspace?: Workspace };
type AppState = {
  problems: Problem[]; topics: Record<string, { name: string; slug: string; cf: string }>; focuses: Record<string, string>;
  results: [string, string][]; languages: string[]; notes: [string, Note][]; path: string;
  lc: string; cf: string; synced: number; lc_synced: number; cf_catalog: number; lc_catalog: number; suggested?: Record<string, number>;
  ai: { connected: boolean; registered: boolean; email: string; selected: string; models: { slug: string; name: string }[] };
};
type Selection = { eligible?: number; target?: number; items: Problem[]; reason: string; topic?: string; source?: string };
type Exchange = { question: string; reply: string; source: string };
export type Preferences = { topic: string; platform: string; language: string; level: number; rating?: number; aiPick: boolean };
export type ImportSummary = {
  newNotes: number; duplicateNotes: number; conflictingNotes: number;
  newSolvedProblems: number; duplicateSolvedProblems: number;
};

type Workspace = {
  drafts?: Record<string, string>;
  code: string; statement: string; question: string; exchanges: Exchange[]; mode: Mode;
  cases: TestCase[]; graph: string; graphFormat: GraphFormat; directed: boolean;
};

const platform = { lc: "LeetCode", cf: "Codeforces" };
const importListLabel = (judge: keyof typeof platform) => `匯入 ${platform[judge]} 題單`;
const command = invoke;
const payload = <T,>(name: string, data: object) => command<T>(name, { data });
const codeforcesDifficulties: [string, string][] = Array.from({ length: 23 }, (_, index) => {
  const rating = String(800 + index * 100);
  return [rating, rating];
});
const stars = (level: number) => level + " ★ · " + ["Easy", "Medium", "Hard"][Math.floor((level - 1) / 3)];
const openJudge = (platform: string, action: string, topic = "") =>
  command<void>("open_judge", { platform, action, topic });
const empty: Selection = { items: [], reason: "" };
const backupFilters = [{ name: "JSON 備份", extensions: ["json"] }];
const preferencesKey = "quantum-recommendation-preferences";
const defaultPreferences: Preferences = { topic: "random", platform: "all", language: "Python3", level: 2, aiPick: true };

function savedPreferences(): Preferences {
  try {
    return JSON.parse(localStorage.getItem(preferencesKey) || "null") || defaultPreferences;
  } catch {
    return defaultPreferences;
  }
}

function Select({ label, options, value, change, disabled }: {
  label: string; options: [string, string][]; value: string; change: (value: string) => void; disabled?: boolean;
}) {
  return <label className="field"><span>{label}</span>
    <select disabled={disabled} value={value} onChange={e => change(e.target.value)}>
      {options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
    </select>
  </label>;
}

function Markdown({ text }: { text: string }) {
  const math = text.replace(/(`+)[\s\S]*?\1|\\\[([\s\S]*?)\\\]|\\\(([^\n]*?)\\\)/g,
    (match, code, block, inline) => code ? match : block !== undefined ? "\n\n$$\n" + block + "\n$$\n\n" : "$" + inline + "$");
  return <div className="markdown">
    <ReactMarkdown skipHtml remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]} components={{
      a: ({ children }) => <span>{children}</span>,
      img: ({ src, alt }) => typeof src === "string" && /^https:\/\//i.test(src)
        ? <img src={src} alt={alt ?? ""} loading="lazy" referrerPolicy="no-referrer"/>
        : <span>{alt}</span>,
      pre: ({ children }) => <div className="code-block markdown-pre">{children}</div>,
      code: ({ className, children }) => className === "language-graph"
        ? <Graph text={String(children)} />
        : <code className={className}>{children}</code>,
    }}>{math}</ReactMarkdown>
  </div>;
}

type RememberedView = {
  page: Page; topic: string; language: string; judge: string; level: string; rating: string;
  problem: string; practiceLanguage: string; practiceTopic: string; file: string; viewNote: string;
  showNote: boolean; shortlistOpen: boolean; aiPick: boolean;
};
const viewKey = "quantum-workspace-view-v1";

function readView(): Partial<RememberedView> {
  try { return JSON.parse(localStorage.getItem(viewKey) ?? "{}") ?? {}; }
  catch { return {}; }
}

const zoomKey = "practice:ui-zoom";
const zoomSteps = [80, 90, 100, 110, 125, 140, 150];

function InterfaceZoom() {
  const [zoom, setZoom] = useState(() => {
    const saved = Number(localStorage.getItem(zoomKey));
    return zoomSteps.includes(saved) ? saved : 100;
  });
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    if (browser) {
      document.documentElement.style.setProperty("zoom", String(zoom/100));
      localStorage.setItem(zoomKey,String(zoom));
      return;
    }
    getCurrentWebview().setZoom(zoom / 100).then(() => {
      if (!active) return;
      setFailed(false);
      localStorage.setItem(zoomKey, String(zoom));
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [zoom]);

  function step(delta: number) {
    setZoom(value => zoomSteps[zoomSteps.indexOf(value) + delta] ?? value);
  }
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      if (event.key === "+" || event.key === "=") step(1);
      else if (event.key === "-") step(-1);
      else if (event.key === "0") setZoom(100);
      else return;
      event.preventDefault();
    }
    window.addEventListener("keydown", shortcut, true);
    return () => window.removeEventListener("keydown", shortcut, true);
  }, []);

  return <div className="ui-zoom" role="group" aria-label="介面縮放">
    <button type="button" title="縮小介面 (Ctrl+−)" aria-label="縮小介面" disabled={zoom === zoomSteps[0]} onClick={() => step(-1)}>−</button>
    <button type="button" title="還原介面大小 (Ctrl+0)" aria-label="還原介面大小" onClick={() => setZoom(100)}>{zoom}%</button>
    <button type="button" title="放大介面 (Ctrl++)" aria-label="放大介面" disabled={zoom === zoomSteps[zoomSteps.length-1]} onClick={() => step(1)}>+</button>
    {failed && <small role="alert">無法調整介面大小</small>}
  </div>;
}

// Keep the most recent complete exchanges together. The saved note retains the full log.
const historyBudget = 48_000;

function conversationHistory(exchanges: Exchange[]) {
  let remaining = historyBudget;
  let start = exchanges.length;
  let shortened = false;
  const turns: { role: "user" | "assistant"; text: string }[] = [];
  while (start > 0) {
    const { question, reply } = exchanges[start - 1];
    if (!question?.trim() || !reply?.trim()) break;
    const chars = Array.from(reply);
    const length = question.length + chars.length;
    if (length > remaining && turns.length) break;
    let answer = reply;
    if (length > remaining) {
      // Even a single unusually long answer should still support a follow-up.
      const marker = "\n〔中間部分因長度省略〕\n";
      const side = Math.floor((remaining - question.length - marker.length) / 2);
      if (side < 1) break;
      answer = chars.slice(0, side).join("") + marker + chars.slice(-side).join("");
      shortened = true;
    }
    turns.push({ role: "assistant", text: answer }, { role: "user", text: question });
    start--;
    remaining -= length;
  }
  return { history: turns.reverse(), count: exchanges.length - start, limited: shortened || start > 0 };
}

function App() {
  const [, repaint] = useState(0);
  const [data, setData] = useState<AppState>();
  const [page, setPage] = useState<Page>("practice");
  const [topic, setTopic] = useState("random");
  const [language, setLanguage] = useState("Python3");
  const [judge, setJudge] = useState("all");
  const [level, setLevel] = useState("2");
  const [catalogStatus, setCatalogStatus] = useState("");
  const [adaptive, setAdaptive] = useState(() => {
    const saved = localStorage.getItem("practice:auto");
    return saved ? saved === "on" : !readView().rating || !!(readView().judge === "cf" && savedPreferences().rating == null);
  });
  const [rating, setRating] = useState("800");
  const [practiceTopic, setPracticeTopic] = useState("binary");
  const [selection, setSelection] = useState(empty);
  const [problem, setProblem] = useState<Problem>();
  const [practiceLanguage, setPracticeLanguage] = useState("Python3");
  const [mode, setMode] = useState<Mode>("hint");
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const conversation = useMemo(() => conversationHistory(exchanges), [exchanges]);
  const [question, setQuestion] = useState("");
  const [statement, setStatement] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  function switchLanguage(next: string) {
    setDrafts(previous => ({ ...previous, [practiceLanguage]: code }));
    setCode(drafts[next] ?? "");
    setPracticeLanguage(next);
  }
  const [code, setCode] = useState("");
  const [observation, setObservation] = useState("");
  const [focus, setFocus] = useState("boundary");
  const [result, setResult] = useState("stuck");
  const [showNote, setShowNote] = useState(false);
  const [hidePicker, setHidePicker] = useState(false);
  const [shortlistOpen, setShortlistOpen] = useState(false);
  const [viewNote, setViewNote] = useState("");
  const [aiPick, setAiPick] = useState(defaultPreferences.aiPick);
  const [planWelcome, setPlanWelcome] = useState(false);
  const [busy, setBusy] = useState<{ label: string; location: "page" | "question" }>();
  const [status, setStatus] = useState<{ text: string; error: boolean }>();
  const [lc, setLc] = useState("");
  const [cf, setCf] = useState("");
  const [notesPath, setNotesPath] = useState("");
  const [find, setFind] = useState("");
  const [leetcodeList, setLeetcodeList] = useState("");
  const [leetcodeSnapshotText, setLeetcodeSnapshotText] = useState("");
  const leetcodeDialog = useRef<HTMLDialogElement>(null);
  const pageStatus = useRef<HTMLDivElement>(null);
  const [problemQuery, setProblemQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Problem[]>();
  const [linkedTitle, setLinkedTitle] = useState("");
  const [linkedTopic, setLinkedTopic] = useState("array");
  const [cases, setCases] = useState<TestCase[]>([]);
  const [graph, setGraph] = useState("");
  const [graphFormat, setGraphFormat] = useState<GraphFormat>("edges");
  const [directed, setDirected] = useState(false);
  const [fetchedCases, setFetchedCases] = useState<TestCase[]>([]);
  const [official, setOfficial] = useState<Details>();
  const [revealTopic, setRevealTopic] = useState(false);
  const [sampleStatus, setSampleStatus] = useState("");
  const [sampleRetry, setSampleRetry] = useState(0);
  const [saveStatus, setSaveStatus] = useState("");
  const noteFile = useRef("");
  const savedSnapshot = useRef("");
  const queuedSnapshot = useRef("");
  const writeQueue = useRef<Promise<unknown>>(Promise.resolve());
  const session = useRef(0);
  const interacted = useRef(false);
  const attemptedSample = useRef("");
  const workspace: Workspace = { drafts, code, statement, question, exchanges, mode, cases, graph, graphFormat, directed };
  const noteContent = JSON.stringify({ observation, focus, result, language: practiceLanguage, workspace });
  const hasContent = Boolean(observation.trim() || code.trim() || statement.trim() || question.trim()
    || Object.values(drafts).some(value => value.trim()) || exchanges.length || graph.trim() || cases.length);

  useEffect(() => {
    if (!problem || attemptedSample.current  === `${problem.id}:${sampleRetry}`) return;
    const current = session.current;
    const request = `${problem.id}:${sampleRetry}`;
    attemptedSample.current = request;
    const active = () => session.current === current && attemptedSample.current === request;
    setSampleStatus("正在讀取題面與範例…");
    command<Details>("practice_content", { id: problem.id }).then(content => {
      if (!active()) return;
      setOfficial(content);
      setFetchedCases(content.cases);
      setCases(previous => previous.length ? previous : content.cases);
      setSampleStatus(content.cases.length ? "已取得 " + content.cases.length + " 組範例，保留已編輯的測資。" : "沒有可讀取的範例，可手動新增測資。");
    }, reason => { if (active()) setSampleStatus(String(reason)); });
  }, [problem, cases.length, sampleRetry]);

  function persistNote() {
    if (!problem || (!hasContent && !noteFile.current && !queuedSnapshot.current)) return Promise.resolve();
    if (queuedSnapshot.current === noteContent) return writeQueue.current;
    if (!queuedSnapshot.current && savedSnapshot.current === noteContent) return Promise.resolve();
    const current = session.current;
    setSaveStatus("儲存中…");
    queuedSnapshot.current = noteContent;
    const write = writeQueue.current.catch(() => {}).then(async () => {
      if (session.current !== current || savedSnapshot.current === noteContent) return;
      const file = await payload<string>("save_note", {
        file: noteFile.current, problem: problem.id, language: practiceLanguage, topic: practiceTopic,
        focus, result, observation, workspace,
      });
      if (session.current !== current) return;
      noteFile.current = file;
      savedSnapshot.current = noteContent;
      setViewNote(file);
      setSaveStatus("已自動儲存");
    });
    const pending = write.catch(reason => {
      if (session.current === current) setSaveStatus("自動儲存失敗：" + String(reason));
      throw reason;
    }).finally(() => {
      if (writeQueue.current === pending) queuedSnapshot.current = "";
    });
    writeQueue.current = pending;
    return pending;
  }

  useEffect(() => {
    if (!problem || (!hasContent && !noteFile.current && !queuedSnapshot.current)) return;
    const timer = window.setTimeout(() => { void persistNote().catch(() => {}); }, browser ? 80 : 500);
    return () => window.clearTimeout(timer);
  }, [problem, noteContent, hasContent]);

  const notify = (text: string) => setStatus({ text, error: false });
  const error = (reason: unknown) => setStatus({ text: String(reason), error: true });

  const flushNote = useRef(persistNote);
  flushNote.current = persistNote;
  useEffect(() => {
    if (browser) {
      const flush = () => { void flushNote.current().catch(error); };
      const hide = () => { if (document.hidden) flush(); };
      document.addEventListener("visibilitychange", hide);
      globalThis.addEventListener("pagehide", flush);
      return () => {
        document.removeEventListener("visibilitychange", hide);
        globalThis.removeEventListener("pagehide", flush);
      };
    }
    const window = getCurrentWindow();
    let closing = false;
    const unsubscribe = window.onCloseRequested(async event => {
      if (closing) return;
      event.preventDefault();
      try {
        await flushNote.current();
        closing = true;
        await window.destroy();
      } catch (reason) {
        closing = false;
        error(reason);
      }
    });
    void unsubscribe.catch(error);
    return () => { void unsubscribe.then(stop => stop()).catch(() => {}); };
  }, []);

  function choose(next: Problem | undefined, lang: string, selectedTopic: string) {
    session.current++;
    noteFile.current = "";
    savedSnapshot.current = "";
    attemptedSample.current = "";
    setCases([]);
    setGraph("");
    setGraphFormat("edges");
    setDirected(false);
    setSampleStatus("");
    setOfficial(undefined);
    setFetchedCases([]);
    setRevealTopic(false);
    setSaveStatus("");
    setProblem(next);
    setPracticeLanguage(lang);
    setPracticeTopic(selectedTopic);
    setMode("hint");
    setExchanges([]);
    setQuestion("");
    setDrafts({});
    setCode("");
    setStatement("");
    setObservation("");
    setFocus(next?.focus || "boundary");
    setResult("stuck");
    setShowNote(false);
  }

  useEffect(() => {
    async function init() {
      let state = await command<AppState>("app_state");
      setLc(state.lc);
      setCf(state.cf);
      setNotesPath(state.path);
      const view = readView();
      const preferences = savedPreferences();
      const preferredTopic = view.topic ?? preferences.topic;
      const preferredLanguage = view.language ?? preferences.language;
      const preferredJudge = view.judge ?? preferences.platform;
      const preferredLevel = view.level ?? String(preferences.level);
      const preferredRating = view.rating ?? String(preferences.rating ?? 800);
      const restoredTopic = typeof preferredTopic === "string" && (preferredTopic === "random" || Object.prototype.hasOwnProperty.call(state.topics, preferredTopic)) ? preferredTopic : "binary";
      const restoredLanguage = state.languages.includes(preferredLanguage) ? preferredLanguage : "Python3";
      const restoredJudge = ["all", "lc", "cf"].includes(preferredJudge) ? preferredJudge : "all";
      const restoredLevel = /^[1-9]$/.test(preferredLevel) ? preferredLevel : "2";
      const restoredRating = codeforcesDifficulties.some(([key]) => key === preferredRating) ? preferredRating : "800";
      setTopic(restoredTopic);
      setLanguage(restoredLanguage);
      setJudge(restoredJudge);
      setLevel(restoredLevel);
      setRating(restoredRating);
      setAiPick(view.aiPick ?? preferences.aiPick);
      setShortlistOpen(view.shortlistOpen === true);
      if (view.page === "notes" || view.page === "settings") setPage(view.page);
      if (state.notes.some(([file]) => file === view.viewNote)) setViewNote(view.viewNote!);
      if (view.problem) {
        const next = state.problems.find(p => p.id === view.problem)
          ?? await command<Problem>("reopen_problem", { id: view.problem }).catch(() => undefined);
        activateProblem(next, view.practiceLanguage && state.languages.includes(view.practiceLanguage)
          ? view.practiceLanguage : restoredLanguage, view.practiceTopic ?? restoredTopic, state.notes, view.file);
        setShowNote(view.showNote === true);
      } else if (!Object.prototype.hasOwnProperty.call(view, "problem")) {
        // Catalog sync can take seconds. Let the user open settings or a saved
        // note immediately, and never replace a manual selection made during sync.
        setData(state);
        setCatalogStatus("正在更新題庫…");
        const failures = await command<string[]>("refresh_catalog", {platform: restoredJudge}).catch(e=>[String(e)]);
        if (interacted.current) {
          setCatalogStatus("");
          return;
        }
        if (failures.length) {
          setCatalogStatus(failures.join(" · "));
          setData(state);
          return;
        }
        state = await command<AppState>("app_state");
        setCatalogStatus("已更新題庫 · " + new Date().toLocaleTimeString());
        const picks = await payload<Selection>("recommend", { topic: restoredTopic, platform: restoredJudge,
          language: restoredLanguage, auto: adaptive, level: Number(restoredJudge === "cf" ? restoredRating : restoredJudge === "lc" ? 2 + 3 * Math.floor((Number(restoredLevel)-1)/3) : restoredLevel) });
        if (interacted.current) return;
        setSelection(picks);
        setShortlistOpen(true);
        activateProblem(picks.items[0], restoredLanguage, picks.topic ?? restoredTopic, state.notes);
      }
      setData(state);
    }
    void init().catch(error);
  }, []);

  async function refresh() { setData(await command<AppState>("app_state")); }
  async function signIn(newAccount: boolean) {
    await command("chatgpt_sign_in", { newAccount });
    await refresh();
    if (!localStorage.getItem("quantum-chatgpt-plan-intro")) setPlanWelcome(true);
    notify("已連結 ChatGPT 訂閱。");
  }
  async function run(label: string, task: () => Promise<void>, location: "page" | "question" = "page") {
    if (busy) return;
    setBusy({ label, location });
    setStatus(undefined);
    try { await task(); } catch (reason) { error(reason); }
    finally { setBusy(undefined); }
  }
  async function confirmSwitch() {
    try { await persistNote(); return true; }
    catch (reason) { error(reason); return false; }
  }

  useEffect(() => {
    if (!data) return;
    const view: RememberedView = { page, topic, language, judge, level, rating, problem: problem?.id ?? "",
      practiceLanguage, practiceTopic, file: noteFile.current, viewNote, showNote, shortlistOpen, aiPick };
    try { localStorage.setItem(viewKey, JSON.stringify(view)); } catch { /* Preferences are optional. */ }
  }, [data, page, topic, language, judge, level, rating, problem, practiceLanguage, practiceTopic, viewNote, showNote, shortlistOpen, aiPick]);

  function activateProblem(next: Problem | undefined, lang: string, selectedTopic: string,
    notes: AppState["notes"], preferredFile?: string) {
    const existing = notes.find(([file, note]) => file === preferredFile && note.problem === next?.id)
      ?? notes.find(([, note]) => note.problem === next?.id);
    choose(next, lang, selectedTopic);
    if (!existing) return;
    const [file, note] = existing;
    noteFile.current = file;
    setPracticeLanguage(note.language);
    setPracticeTopic(note.topic);
    const saved = note.workspace;
    const restored: Workspace = {
      drafts: saved?.drafts ?? {}, code: saved?.code ?? "", statement: saved?.statement ?? "", question: saved?.question ?? "",
      exchanges: saved?.exchanges ?? [], mode: saved?.mode ?? "hint", cases: saved?.cases ?? [],
      graph: saved?.graph ?? "", graphFormat: saved?.graphFormat ?? "edges", directed: saved?.directed ?? false,
    };
    savedSnapshot.current = JSON.stringify({ observation: note.observation, focus: note.focus, result: note.result, language: note.language, workspace: restored });
    setDrafts(restored.drafts ?? {});
    setCode(restored.code);
    setStatement(restored.statement);
    setQuestion(restored.question);
    setExchanges(restored.exchanges);
    setMode(restored.mode);
    setCases(restored.cases);
    setGraph(restored.graph);
    setGraphFormat(restored.graphFormat);
    setDirected(restored.directed);
    setObservation(note.observation);
    setFocus(note.focus);
    setResult(note.result);
  }

  async function resumeNote(file: string, note: Note) {
    const next = data?.problems.find(p => p.id === note.problem);
    if (!next || !await confirmSwitch()) return;
    if (file !== noteFile.current) activateProblem(next, note.language, note.topic, data?.notes ?? [], file);

    setSelection(empty);
    setPage("practice");
    setShowNote(true);
  }

  async function openPracticeProblem(next: Problem | undefined, lang: string, selectedTopic: string) {
    if (next && problem?.id === next.id) return;
    const state = await command<AppState>("app_state");
    activateProblem(next, lang, selectedTopic, state.notes);
    setData(state);
  }

  async function startProblemNote(next: Problem) {
    setSelection(empty);
    await openPracticeProblem(next, language, next.topic);
    setShowNote(true);
    setProblemQuery("");
    setSearchResults(undefined);
    setLinkedTitle("");
  }

  async function changeJudge(next: string) {
    if (!await confirmSwitch()) return;
    setJudge(next);
    setSearchResults(undefined);
    setCatalogStatus("");
    setSelection(empty);
    choose(undefined, language, topic);
  }
  async function updateCatalog(scope: string) {
    setCatalogStatus("正在向平台核對最新題庫…");
    const failures = await command<string[]>("refresh_catalog", { platform: scope }).catch(reason => {
      setCatalogStatus("題庫更新失敗，請重試。");
      throw reason;
    });
    if (failures.length) {
      setCatalogStatus(failures.join(" · "));
      if (!window.confirm(failures.join("\n") + "\n這次要使用上次的快取與內建題目嗎？")) {
        throw Error(failures.join(" · "));
      }
      setCatalogStatus(failures.join(" · ") + " · 這次已同意使用快取");
    } else {
      setCatalogStatus(platformLabel(scope) + " 題庫已更新 · " + new Date().toLocaleTimeString());
    }
    await refresh();
  }

  function chooseManual() {
    setAdaptive(false);
    localStorage.setItem("practice:auto", "off");
    setSelection(empty);
  }

  function platformLabel(scope: string) {
    return scope === "cf" ? "Codeforces" : scope === "lc" ? "LeetCode" : "LeetCode 和 Codeforces";
  }

  async function recommend() {
    if (!await confirmSwitch()) return;
    void run("正在選題…", async () => {
      setSelection(empty);
      await updateCatalog(judge);
      const picks = await payload<Selection>("recommend", {
        auto: adaptive, topic, platform: judge, language, level: Number(judge === "cf" ? rating : judge === "lc" ? 2 + 3 * Math.floor((Number(level)-1)/3) : level), ai: !!data?.ai.connected && aiPick,
      });
      localStorage.setItem(preferencesKey, JSON.stringify({ topic, platform: judge, language, level: Number(level), rating: Number(rating), aiPick }));
      setSelection(picks);
      setShortlistOpen(true);
      if (!picks.items.length) {
        error(picks.reason);
        setSearchResults(undefined);
        return;
      }
      await openPracticeProblem(picks.items[0], language, picks.topic ?? topic);
    });
  }

  function exportBackup() {
    void run("正在匯出備份…", async () => {
      await persistNote();
      const path = await save({ title: "匯出個人歷史題庫", defaultPath: "quantum-algorithm-backup.json", filters: backupFilters });
      if (!path) return;
      await command("export_backup", { path, workspaceSettings: portableSettings(), preferences: { topic, platform: judge, language, level: Number(level), rating: Number(rating), aiPick } });
      notify("已匯出個人歷史題庫。");
    });
  }

  function importBackup() {
    void run("正在讀取備份…", async () => {
      const path = await open({ title: "匯入 JSON 備份", filters: backupFilters });
      if (!path || Array.isArray(path)) return;
      const { digest, summary } = await command<{ digest: string; summary: ImportSummary }>("preview_backup", { path });
      const preview = [
        `練習筆記：新增 ${summary.newNotes} 筆、重複 ${summary.duplicateNotes} 筆、衝突 ${summary.conflictingNotes} 筆。`,
        `平台已完成題目：新增 ${summary.newSolvedProblems} 道、重複 ${summary.duplicateSolvedProblems} 道。`,
        "同名異內容的筆記會另存副本。備份中的推薦偏好會套用到練習工作區。",
      ].join("\n\n");
      if (!window.confirm(preview + "\n\n確定合併備份？")) return;
      await persistNote();
      const result = await command<{ preferences: Preferences; summary: ImportSummary; workspaceSettings?: Record<string,string> }>("import_backup", { path, digest });
      const preferences = result.preferences;
      setTopic(preferences.topic);
      setJudge(preferences.platform);
      setLanguage(preferences.language);
      setLevel(String(preferences.level));
      setRating(String(preferences.rating ?? 800));
      setAiPick(preferences.aiPick);
      localStorage.setItem(preferencesKey, JSON.stringify(preferences));
      if(result.workspaceSettings && confirm("同時還原個人外觀、自訂模板及工作區？目前偏好將由備份取代。")){
        restoreSettings(result.workspaceSettings);
        location.reload();
        return;
      }
      const state = await command<AppState>("app_state");
      setData(state);
      setLc(state.lc);
      setCf(state.cf);
      notify(`已匯入 ${result.summary.newNotes + result.summary.conflictingNotes} 份筆記和 ${result.summary.newSolvedProblems} 道已完成題目。`);
    });
  }

  function requirePlatformAccount(judge: keyof typeof platform) {
    const handle = judge === "lc" ? lc : cf;
    if (data?.[judge] && handle.trim() === data[judge]) return true;
    setPage("settings");
    error(`請先儲存 ${platform[judge]} 使用者名稱，再匯入已完成題目。`);
    pageStatus.current?.scrollIntoView({ block: "nearest" });
    return false;
  }

  function syncLeetcode() {
    if (!requirePlatformAccount("lc")) return;
    void run("正在同步 LeetCode 完整題單，首次使用請在 LeetCode 登入…", async () => {
      const count = await command<number>("sync_leetcode", { handle: lc.trim() });
      await showPlatformImportResult("lc", count);
    });
  }

  function openLeetcodeImport() {
    if (!requirePlatformAccount("lc")) return;
    setStatus(undefined);
    leetcodeDialog.current?.showModal();
  }

  async function showPlatformImportResult(judge: keyof typeof platform, count: number) {
    const failures = await command<string[]>("refresh_catalog", { platform: judge }).catch(e => [String(e)]);
    await refresh();
    setAdaptive(true);
    localStorage.setItem("practice:auto", "on");
    setJudge(judge);
    setTopic("random");
    setPage("practice");
    setSelection(empty);
    setCatalogStatus(failures.length ? failures.join(" · ") : platformLabel(judge) + " 題庫已更新");
    if (failures.length) { error("已儲存完成紀錄。更新分級題庫失敗：" + failures.join(" · ")); return; }
    const suggested = await payload<Selection>("recommend", {
      topic: "random", platform: judge, language, auto: true, level: judge === "cf" ? 800 : 2, ai: false,
    });
    setSelection(suggested);
    setShortlistOpen(true);
    if (suggested.items.length && await confirmSwitch()) {
      await openPracticeProblem(suggested.items[0], language, suggested.topic ?? "random");
    }
    notify(count ? `已新增 ${count} 道 ${platform[judge]} 已完成題目，後續推薦會自動排除。`
      : `這次沒有新增 ${platform[judge]} 已完成題目。`);
  }

  function importPlatform(judge: keyof typeof platform, list?: string) {
    if (!requirePlatformAccount(judge)) return;
    if (judge === "cf") pageStatus.current?.scrollIntoView({ block: "nearest" });
    void run(`正在匯入 ${platform[judge]} 已完成題目…`, async () => {
      const count = list === undefined ? await command<number>("import_platform", { platform: judge })
        : await command<number>("import_leetcode_list", { list });
      await showPlatformImportResult(judge, count);
      if (list !== undefined) setLeetcodeList("");
    });
  }

  function importLeetcodeSnapshot(text?: string) {
    if (!requirePlatformAccount("lc")) return;
    void run("正在匯入 LeetCode 完整題單…", async () => {
      const path = text === undefined ? await open({ title: "選取 LeetCode 題單檔案（JSON 或 HTML）" }) : undefined;
      if (text === undefined && typeof path !== "string") return;
      const count = await command<number>("import_leetcode_snapshot", { path, text });
      await showPlatformImportResult("lc", count);
      if (text !== undefined) setLeetcodeSnapshotText("");
    });
  }
  function coach(task: "chat" | "review" | "draft") {
    if (!problem) return;
    if (task === "draft" && observation.trim() && !window.confirm("用 AI 草稿取代目前的學習觀察？")) return;
    const current = session.current;
    const waiting = task === "chat" ? "正在思考…" : task === "draft" ? "正在整理筆記…" : "教練正在回覆…";
    void run(waiting, async () => {
      const response = await payload<{ reply: string; source: string }>("coach", {
        problem: problem.id, language: practiceLanguage, mode, task, statement, code, question: task === "draft" ? "" : question,
        examples: cases.slice(0, 3).map(test => ({
          input: test.input.slice(0, 1200), expected: test.expected?.slice(0, 1200) ?? null,
        })),
        history: conversation.history,
      });
      if (session.current !== current) return;
      if (task === "draft") {
        setObservation(response.reply.slice(0, 6000));
        return;
      }
      const prompt = task === "review" ? ["請審閱已貼上的程式碼。", question.trim()].filter(Boolean).join("\n") : question.trim();
      setExchanges(previous => [...previous, { question: prompt, ...response }]);
      setQuestion(value => value === question ? "" : value);
    }, task === "chat" ? "question" : "page");
  }
  function saveNote() {
    if (!problem) return;
    void run("正在儲存筆記…", async () => {
      await persistNote();
      await refresh();
      notify("筆記已儲存。");
    });
  }

  function deleteNote(file: string) {
    if (busy || !window.confirm("要刪除這份練習筆記嗎？檔案會移到筆記資料夾內的 .quantum-trash，可手動復原。")) return;
    void run("正在刪除筆記…", async () => {
      await command("delete_note", { file });
      setData(previous => previous && { ...previous, notes: previous.notes.filter(([name]) => name !== file) });
      if (noteFile.current === file) choose(undefined, practiceLanguage, practiceTopic);
      setViewNote("");
      notify("筆記已移到 .quantum-trash。後續選題將略過這份筆記。");
    });
  }

  const pages: [Page, string, string][] = [["practice", "↗", "練習工作區"], ["notes", "≡", "練習筆記"], ["settings", "⚙", "設定"]];
  let content: ReactNode = <p className="muted">{status ? "無法載入工作區。" : "正在開啟工作區…"}</p>;
  if (data && page === "practice") content = <div className="practice-layout">
    <div className="practice-options" id="practice-options" hidden={!!problem && hidePicker}>
      <header className="heading"><div><PlatformMark header/><h1>下一題，練哪裡？</h1><p>從上次卡住的地方出發，用一道題驗證自己的理解。</p></div>
        <span className="badge">{data.ai.connected ? "ChatGPT 已連結" : "本機模式"}</span></header>
      <div className="row adaptive-controls">
        <label className="check"><input type="checkbox" checked={adaptive} onChange={e => {
          setAdaptive(e.target.checked);
          localStorage.setItem("practice:auto", e.target.checked ? "on" : "off");
          setSelection(empty);
        }}/> 自動調整難度</label>
        <strong>{judge === "cf" ? "Codeforces" : judge === "lc" ? "LeetCode" : "跨平台"} 建議 {judge === "cf" ?
          (data.suggested?.cf ?? 800) + " 分" : stars(data.suggested?.[judge] ?? 2)}</strong>
        <small className="muted">已同步 LeetCode {data.lc_synced} 題 · Codeforces {data.synced} 題</small>
        <small>{judge === "cf" ? data.cf_catalog : judge === "lc" ? data.lc_catalog : data.cf_catalog + data.lc_catalog} 道快取題目</small>
      </div>
      <form className="filters panel" onSubmit={e => { e.preventDefault(); recommend(); }}>
        <Select label="程式語言" options={data.languages.map(l => [l, l])} value={language} change={setLanguage}/>
        <Select label="主題" options={[["random", "隨機主題"], ...Object.entries(data.topics).map(([id, tag]): [string, string] => [id, tag.name + " · " + tag.slug])]} value={topic} change={value=>{ setTopic(value); setSelection(empty); }}/>
        <Select label="平台" options={[["all", "全部平台"], ...Object.entries(platform)]} value={judge} change={changeJudge} disabled={!!busy}/>
        {judge === "cf"
          ? <Select label="Codeforces 難度" options={codeforcesDifficulties} value={adaptive ? String(data.suggested?.cf ?? 800) : rating} change={value => { setRating(value); chooseManual(); }}/>
          : <Select label="指定難度" options={(judge === "lc" ? [2,5,8] : Array.from({length:9},(_,i)=>i+1)).map(n => [String(n), stars(n)])}
              value={adaptive ? String(data.suggested?.[judge] ?? 2) : judge === "lc" ? String(2 + 3*Math.floor((Number(level)-1)/3)) : level} change={value => { setLevel(value); chooseManual(); }}/>}
        <button className="primary" disabled={!!busy}>推薦下一題</button>
        <small className="muted">{adaptive ? "依完成紀錄與近期筆記調整" : "嚴格符合指定難度"}</small>
        {data.ai.connected && <label className="check"><input type="checkbox" checked={aiPick} onChange={e => setAiPick(e.target.checked)}/> 讓 AI 參考近期筆記選題</label>}
      </form>
      <div className="problem-lookup">
        {catalogStatus && <small role="status" className="catalog-status">{catalogStatus}</small>}
        <section className="panel problem-search">
          <form className="problem-search-fields" onSubmit={e => {
            e.preventDefault();
            void run("正在搜尋題目…", async () => {
              setSearchResults(undefined);
              const scope = /leetcode\.(?:com|cn)\//i.test(problemQuery) ? "lc" :
                /codeforces\.com\/|^(?:cf:?)?\d+\/?[a-z]\d*$/i.test(problemQuery.trim()) ? "cf" : judge;
              await updateCatalog(scope);
              setSearchResults(await command<Problem[]>("search_problems", { query: problemQuery, platform: scope }));
            });
          }}>
            <label className="field">搜尋題目<input type="search" value={problemQuery} maxLength={500}
              placeholder="題目名稱、網址或 Codeforces 題號（如 474B）" disabled={!!busy}
              onChange={e => { setProblemQuery(e.target.value); setSearchResults(undefined); }}/></label>
            <button disabled={!!busy || !problemQuery.trim()}>搜尋</button>
          </form>
          {searchResults?.map(p => <button key={p.id} type="button" className="candidate" disabled={!!busy}
            onClick={async () => {
              if (p.id === problem?.id) setShowNote(true);
              else if (await confirmSwitch()) await startProblemNote(p).catch(error);
            }}>
            <span>{p.title}</span><small>{platform[p.platform]} · 記下這次練習</small>
          </button>)}
          {searchResults?.length === 0 && <>
            <p className="muted">{/^https?:\/\//i.test(problemQuery)
              ? "題庫沒有這道題。填寫題名和主題即可新增筆記。"
              : "沒有符合的題目。可以貼上 LeetCode 或 Codeforces 的原題網址。"}</p>
            {/^https?:\/\//i.test(problemQuery) && <form className="problem-search-fields" onSubmit={async e => {
              e.preventDefault();
              if (!await confirmSwitch()) return;
              void run("正在加入題目…", async () => {
                const next = await payload<Problem>("add_linked_problem", {
                  link: problemQuery, title: linkedTitle, topic: linkedTopic,
                });
                await startProblemNote(next);
              });
            }}>
              <label className="field">題目名稱<input value={linkedTitle} maxLength={200}
                onChange={e => setLinkedTitle(e.target.value)}/></label>
              <Select label="主題" options={Object.entries(data.topics).map(([id, tag]) => [id, tag.name])}
                value={linkedTopic} change={setLinkedTopic}/>
              <button disabled={!!busy || !linkedTitle.trim()}>加入並寫筆記</button>
            </form>}
          </>}
        </section>
        {selection.eligible != null && <small role="status">{judge === "cf" ? selection.target + " 分" : stars(selection.target ?? 2)} · 符合條件且尚未完成 {selection.eligible} 題</small>}
        <details className="panel shortlist" open={shortlistOpen} onToggle={e => setShortlistOpen(e.currentTarget.open)}>
          <summary>推薦題目{selection.items.length > 0 && `（${selection.items.length}）`}</summary>{revealTopic && <p className="reason">{selection.reason}</p>}
          <div className="practice-candidates">
            {selection.items.map(p => <button key={p.id} type="button" className="candidate" aria-pressed={p.id === problem?.id}
              disabled={!!busy} onClick={async () => { if (p.id !== problem?.id && await confirmSwitch()) await openPracticeProblem(p, practiceLanguage, practiceTopic).catch(error); }}>
              <span>{p.title}</span><small>{platform[p.platform]} · {p.rating ?? stars(p.level)}{revealTopic && " · " + data.focuses[p.focus]}</small>
            </button>)}
          </div>
          <div className="row action-row">
            {judge !== "cf" && topic !== "random" && <button type="button" onClick={() => void run("正在開啟題庫…", () => openJudge("lc", "catalog", topic))}>LeetCode 主題題庫 ↗</button>}
            {judge !== "lc" && <button type="button" disabled={!!busy} onClick={() => void run("正在更新 Codeforces 題庫…", async () => {
              const count = await command<number>("refresh_codeforces_catalog");
              await refresh();
              notify("已更新 Codeforces 題庫：" + count + " 道可推薦題。請再點一次「推薦下一題」。");
            })}>更新 Codeforces 題庫</button>}
          </div>
        </details>
      </div>
    </div>
    {problem && <section className="panel workspace">
        <div className="row title-row"><div><h2>{problem.title}</h2>
          <p className="muted">{platform[problem.platform]} · {problem.rating ?? stars(problem.level)} · {practiceLanguage} · <button type="button" className="text-button" aria-expanded={revealTopic} onClick={() => setRevealTopic(value => !value)}>
            {revealTopic ? "隱藏主題" : "顯示主題"}</button>
            {revealTopic && <span> {data.topics[practiceTopic === "random" ? problem.topic : practiceTopic]?.name ?? problem.topic} · {data.focuses[problem.focus]}</span>}</p></div>
          <div className="row">
            <button type="button" aria-controls="practice-options" aria-expanded={!hidePicker}
              onClick={() => setHidePicker(value => !value)}>{hidePicker ? "展開選題" : "收合選題"}</button>
            <button className="text-button" onClick={() => void run("正在開啟原題…", () => command("open_problem", { id: problem.id }))}>開啟原題 ↗</button>
          </div>
        </div>
        <div className="practice-actions">
          <PracticeTimer key={problem.id} id={problem.id}/>
          <div className="row mode-row"><div className="segment" aria-label="教練模式">
            <button aria-pressed={mode === "hint"} disabled={!!busy} onClick={() => setMode("hint")}>思路模式</button>
            <button aria-pressed={mode === "solution"} disabled={!!busy || !data.ai.connected} onClick={() => setMode("solution")}>解答模式</button>
          </div><small>{mode === "hint" ? (data.ai.connected ? "接續討論，提示下一步" : "目前使用內建提示") : "直接解答，明確要求時才給完整程式碼"}</small></div>
        </div>
        <details className="section"><summary>補充題意與 AI 程式碼審閱</summary>
          <label className="field">題意、限制或函式簽名<textarea rows={3} value={statement} maxLength={10000} onChange={e => setStatement(e.target.value)}/></label>

          <button disabled={!!busy || !data.ai.connected || !code.trim()} onClick={() => coach("review")}>審閱程式碼</button>
        </details>
        <section className="section practice-tools">
          <small role="status">{saveStatus}</small>
          <div className="judge-layout">
            <>
              <article className="official-problem">
                <div className="row title-row"><h3>{platform[problem.platform]} 題面</h3>
                  <button onClick={() => setSampleRetry(n => n + 1)}>重新載入</button>
                </div>
                <small role="status">{sampleStatus}</small>
                {official && <Statement key={problem.id + sampleRetry} content={official} connected={data.ai.connected} renderMarkdown={value => <Markdown text={value}/>}/>}
              </article>
              <ResizeBar axis="width"/>
            </>
            <PracticeEditor key={problem.id} code={code} change={setCode} cases={cases} language={practiceLanguage}
              languages={data.languages} changeLanguage={switchLanguage} leetcode={problem.platform === "lc" ? official : undefined}/>
          </div>
          <details><summary>範例與手動測資（{cases.length}）</summary>

            {cases.length > 0 && fetchedCases.length > 0 && JSON.stringify(cases) !== JSON.stringify(fetchedCases) &&
              <button type="button" onClick={() => {
                if (confirm("以原題範例取代目前的測資？")) setCases(fetchedCases);
              }}>還原題目範例</button>}
            {cases.length === 0 && <button type="button" onClick={() => setSampleRetry(n => n + 1)}>重新匯入範例</button>}
            {cases.map((test, i) => <div className="section" key={i}>
              <label className="field">測資 {i + 1} 輸入<textarea rows={3} value={test.input} maxLength={16000}
                onChange={e => setCases(rows => rows.map((row, j) => j === i ? { ...row, input: e.target.value } : row))}/></label>
              <label className="field">預期輸出（留空只執行）<textarea rows={2} value={test.expected ?? ""} maxLength={16000}
                onChange={e => setCases(rows => rows.map((row, j) => j === i ? { ...row, expected: e.target.value || null } : row))}/></label>
              <button type="button" onClick={() => setCases(rows => rows.filter((_, j) => j !== i))}>移除測資</button>
            </div>)}
            <div className="row action-row">
              <button type="button" disabled={cases.length >= 12}
                onClick={() => setCases(rows => [...rows, { input: "", expected: null }])}>新增測資</button>
              <label className="field">匯入測資檔
                <input type="file" disabled={cases.length >= 12} onChange={async e => {
                  const file = e.currentTarget.files?.[0];
                  e.currentTarget.value = "";
                  if (!file) return;
                  if (file.size > 64000) { error("測資檔不可超過 64 KB。"); return; }
                  const current = session.current;
                  try {
                    const input = await file.text();
                    if (session.current === current) setCases(rows => rows.length >= 12 ? rows : [...rows, { input, expected: null }]);
                  } catch (reason) { error(reason); }
                }}/></label>
            </div>
          </details>
          <details open={!!graph}><summary>圖形視覺化</summary>
            <Select label="輸入格式" options={[["edges", "邊列表（u v [w]）"], ["counted", "n m + 邊列表"],
              ["matrix", "鄰接矩陣（0 無邊）"], ["adjacency", "鄰接串列（u: v w）"]]}
              value={graphFormat} change={value => setGraphFormat(value as GraphFormat)}/>
            <label><input type="checkbox" checked={directed} onChange={e => setDirected(e.target.checked)}/> 有向圖</label>
            <textarea aria-label="圖資料" rows={4} value={graph} maxLength={16000} onChange={e => setGraph(e.target.value)}/>
            {cases.length > 0 && <button type="button" onClick={() => setGraph(cases[0].input)}>載入第一組測資</button>}
            <Graph text={graph} format={graphFormat} directed={directed}/>
          </details>
        </section>
        <form className="section" onSubmit={e => { e.preventDefault(); coach("chat"); }}>
          {data.ai.connected && <small>使用 ChatGPT 訂閱用量
            {conversation.count > 0 && (conversation.limited
              ? " · 對話較長，帶入本題最近 " + conversation.count + " 輪，部分內容省略"
              : " · 接續本題 " + conversation.count + " 輪對話")}
          </small>}
          <label className="field">問AI問題<textarea placeholder={data.ai.connected && exchanges.length ? "接著問，例如：剛才的提示可以用第一組範例說明嗎？" : "例如：我的搜尋區間什麼時候應該停止？"} rows={2}
            value={question} maxLength={6000} onChange={e => setQuestion(e.target.value)}/></label>
          <div className="row action-row">
            <button className="primary" disabled={!!busy || !question.trim()}>{"送出問題"}</button>
            <span className="question-status" role="status">{busy?.location === "question" && busy.label}</span>
            {!showNote && <button type="button" onClick={() => setShowNote(true)}>記下這次練習</button>}
          </div>
        </form>
        {showNote && <form className="section" onSubmit={e => { e.preventDefault(); saveNote(); }}>
          <h3>記下這次練習</h3>
          <div className="note-grid"><Select label="練習結果" options={data.results} value={result} change={setResult}/>
            <Select label="要驗證的觀念" options={Object.entries(data.focuses)} value={focus} change={setFocus}/></div>
          <label className="field note-editor">學習觀察<textarea autoFocus rows={4} value={observation} maxLength={6000}
            placeholder="我在哪一步卡住？下一題想驗證什麼？" onChange={e => setObservation(e.target.value)}/></label>
          <div className="row action-row"><button className="primary" disabled={!!busy || !hasContent}>儲存 Markdown</button>
            <button type="button" disabled={!data.ai.connected || !!busy || !exchanges.length} onClick={() => coach("draft")}>用討論草擬</button>
            <button type="button" onClick={() => setShowNote(false)}>取消</button></div>
        </form>}
        <div className="chat" role="log" aria-label="對話紀錄，最新問答在上方">
          {exchanges.length > 0 && <div className="row title-row"><h3>AI 說明與圖示</h3>
            <button type="button" disabled={!!busy} onClick={() => {
              if (window.confirm("清除這道題的所有 AI 對話？")) setExchanges([]);
            }}>清除全部對話</button></div>}
          {exchanges.slice().reverse().map((exchange, index) =>
            <article className="exchange" key={exchanges.length - 1 - index}>
              <div className="turn user"><div className="row title-row"><strong>你</strong>
                <button type="button" disabled={!!busy} onClick={() =>
                  setExchanges(previous => previous.filter((_, i) => i !== exchanges.length - 1 - index))
                }>刪除此筆對話</button></div><Markdown text={exchange.question}/></div>
              <div className="turn"><strong>{exchange.source}</strong><Markdown text={exchange.reply}/></div>
            </article>
          )}
        </div>
      </section>}
  </div>;

  if (data && page === "notes") {
    const notes = data.notes.filter(([, n]) => {
      const p = data.problems.find(p => p.id === n.problem);
      return [p?.title, n.problem, n.observation, data.focuses[n.focus], n.language].join(" ").toLowerCase().includes(find.trim().toLowerCase());
    });
    const current = notes.find(([file]) => file === viewNote) || notes[0];
    content = <><header className="heading"><div><PlatformMark header/><h1>練習筆記</h1><p className="path">{data.path}</p></div></header>
      <div className="row" role="group" aria-label="歷史紀錄操作">
        <button type="button" disabled={!!busy} onClick={importBackup}>匯入 JSON 備份</button>
        <button type="button" disabled={!!busy} onClick={exportBackup}>匯出個人歷史題庫</button>
        <button type="button" disabled={!!busy} onClick={syncLeetcode}>{importListLabel("lc")}</button>
        <button type="button" disabled={!!busy} onClick={() => importPlatform("cf")}>{importListLabel("cf")}</button>
        <button type="button" disabled={!!busy} onClick={() => void run("正在開啟資料夾…", () => command("open_notes"))}>開啟資料夾 ↗</button>
      </div>
      <div className="practice-grid"><section className="panel">
        <label className="field">搜尋筆記<input value={find} onChange={e => setFind(e.target.value)} placeholder="題目、語言或卡點"/></label>
        {!notes.length && <p className="muted">{data.notes.length ? "沒有符合的筆記。" : "還沒有練習筆記。"}</p>}
        {notes.map(([file, n]) => <button key={file} className="candidate" aria-pressed={file === current?.[0]} onClick={() => setViewNote(file)}>
          <span>{data.problems.find(p => p.id === n.problem)?.title ?? n.problem}</span><small>{n.date.slice(0, 10)} · {data.focuses[n.focus] ?? n.focus}</small></button>)}
      </section>
      {current && <article className="panel"><div className="row title-row">
        <h2>{data.problems.find(p => p.id === current[1].problem)?.title ?? current[1].problem}</h2>
        <button type="button" disabled={!!busy} onClick={() => void resumeNote(...current)}>接續練習</button>
        <button type="button" className="danger" disabled={!!busy} onClick={() => deleteNote(current[0])}>刪除筆記</button>
        </div>
        <p className="muted">{current[1].language} · {data.results.find(([id]) => id === current[1].result)?.[1]}</p>
        <Markdown text={current[1].observation}/>
        {current[1].workspace?.graph && <Graph text={current[1].workspace.graph}
          format={current[1].workspace.graphFormat} directed={current[1].workspace.directed}/>}
        {current[1].workspace?.exchanges.map((exchange, i) => <details key={i}><summary>{exchange.question}</summary>
          <Markdown text={exchange.reply}/></details>)}</article>}</div></>;
  }

  if (data && page === "settings") content = <>
    <header className="heading"><div><PlatformMark header/><h1>設定</h1><p>自訂外觀、個人檔案與練習環境。</p></div></header>
    <div className="settings-grid">
      <Appearance changed={()=>repaint(n=>n+1)}/>
      <ProfilesPanel persist={persistNote} preferences={{ topic, platform: judge, language, level: Number(level), rating: Number(rating), aiPick }}/>
      <Toolchains/>
      <form className="panel" onSubmit={e => { e.preventDefault(); void run("正在儲存設定…", async () => {
        await persistNote();
        await payload("save_settings", { lc, cf, notes: notesPath });
        const updated = await command<AppState>("app_state");
        if (updated.path !== data.path) {
          noteFile.current = "";
          setSaveStatus("已儲存於原筆記資料夾");
        }
        setData(updated);
        notify("設定已儲存。");
      }); }}>
        <h2>刷題平台與筆記</h2>
        <label className="field">LeetCode 使用者名稱<input value={lc} onChange={e => setLc(e.target.value)} maxLength={50}/></label>
        <div className="row action-row">
          <button type="button" onClick={() => void run("正在開啟 LeetCode…", () => command("leetcode_login"))}>登入 LeetCode ↗</button>
          <button type="button" disabled={!data.lc} onClick={() => void run("正在開啟個人頁…", () => openJudge("lc", "profile"))}>開啟已儲存的個人頁 ↗</button>
          <button type="button" disabled={!!busy} onClick={syncLeetcode}>{importListLabel("lc")}</button>
        </div>
        <p className="muted">已記錄 {data.lc_synced} 道完成題。{"首次完整同步請在 App 登入 LeetCode。之後按一下即可同步。"}</p>
        <button className="text-button" type="button" onClick={openLeetcodeImport}>從檔案或文字匯入</button>
        <label className="field">Codeforces handle<input value={cf} onChange={e => setCf(e.target.value)} maxLength={50}/></label>
        <div className="row action-row">
          <button type="button" onClick={() => void run("正在開啟 Codeforces…", () => openJudge("cf", "account"))}>登入 Codeforces ↗</button>
          <button type="button" disabled={!data.cf} onClick={() => void run("正在開啟個人頁…", () => openJudge("cf", "profile"))}>開啟已儲存的個人頁 ↗</button>
          <button type="button" disabled={!!busy} onClick={() => importPlatform("cf")}>{importListLabel("cf")}</button>
        </div>
        <p className="muted">已記錄 {data.synced} 道已完成題。匿名題庫快取 {data.cf_catalog} 題。</p>
        <label className="field">Markdown 資料夾<input value={notesPath} onChange={e => setNotesPath(e.target.value)} placeholder="留空使用預設位置"/></label>
        <p className="muted">可直接選擇舊版 notes/ 或 Obsidian vault。切換位置後會讀取該處的筆記。</p>
        <div className="row action-row"><button className="primary" disabled={!!busy}>儲存設定</button>
          <button type="button" disabled={!!busy} onClick={() => void run("正在選擇資料夾…", async () => {
            const path = await open({ directory: true, title: "選擇 Markdown 筆記資料夾" });
            if (typeof path === "string") setNotesPath(path);
          })}>瀏覽…</button></div>
      </form>
      <section className="panel">
        <h2>ChatGPT 訂閱</h2>
        <p className="muted">{data.ai.connected ? "已連結 " + (data.ai.email || "ChatGPT 帳號") : "在系統瀏覽器登入並授權使用訂閱額度。"}</p>
        {data.ai.connected && <Select label="模型" options={data.ai.models.map(m => [m.slug, m.name])}
          value={data.ai.selected} change={model => void run("正在更新模型…", async () => {
            await command("chatgpt_model", { model });
            await refresh();
          })}/>}
        <div className="row action-row">
          {!data.ai.connected && <button data-oai-siwc-button className="primary" disabled={!!busy} onClick={() => void run("請在瀏覽器完成 ChatGPT 登入…", () => signIn(false))}>Continue with ChatGPT</button>}
          {data.ai.registered && <button disabled={!!busy} onClick={() => void run("請在瀏覽器選擇 ChatGPT 帳號…", () => signIn(true))}>使用其他 ChatGPT 帳號</button>}
          {data.ai.connected && <button disabled={!!busy} onClick={() => void run("正在登出 ChatGPT…", async () => {
            const revoked = await command<boolean>("chatgpt_sign_out");
            setMode("hint");
            await refresh();
            notify(revoked ? "已登出 ChatGPT。" : "已登出本機。未能確認遠端撤銷，可到 ChatGPT 設定管理授權。");
          })}>登出</button>}
          <button disabled={!!busy} onClick={() => void run("正在開啟 ChatGPT…", () => openJudge("chatgpt", "usage"))}>管理用量 ↗</button>
        </div>
        <p className="muted">登入續期憑證保存在系統憑證庫，重開時會自動恢復登入。AI 功能會把相關題目、對話或筆記送到 OpenAI。</p>
      </section>
    </div></>;

  const feedback = (busy?.location === "page" && busy.label) || (status && <span className={status.error ? "error" : "success"}>{status.text}</span>);
  return <div className="app" onPointerDownCapture={()=>{interacted.current=true}} onKeyDownCapture={()=>{interacted.current=true}}>
    <aside className="sidebar"><PlatformMark/><div className="brand"><span className="logo" aria-hidden="true"><PlatformMark logo/>Q</span><span>Quantum<br/>Algorithm</span></div>
      <nav aria-label="工作區">{pages.map(([id, icon, name]) => <button key={id} aria-current={page === id ? "page" : undefined}
        onClick={async () => {
          if (id !== "practice" && !await confirmSwitch()) return;
          if (id === "notes") await refresh().catch(error);
          if (id === "practice") setHidePicker(false);
          setPage(id);
        }}><span aria-hidden="true">{icon}</span>{name}</button>)}</nav>
      <InterfaceZoom/>
      {browser && <button className="text-button" type="button" disabled={!!busy} onClick={()=>void run("正在結束練習…",async()=>{
        await persistNote();
        await command("exit_web");
        document.getElementById("root")!.textContent="進度已儲存。可關閉這個分頁，或雙擊 Web 啟動檔再次進入。";
      })}>結束網頁版</button>}
      <TemplateLibrary/>
    </aside>
    <main>{!durableStorage() && <p role="alert" className="panel">瀏覽器禁止本機儲存，請在關閉前至設定下載進度檔。若要切換個人檔案，請先允許儲存。</p>}
      <div ref={pageStatus} className="status" aria-live="polite">{feedback}</div>
      {content}</main>
    <dialog className="panel import-dialog" ref={leetcodeDialog} aria-labelledby="leetcode-title">
      <div className="row title-row"><h2 id="leetcode-title">匯入 LeetCode 題單</h2>
        <button type="button" onClick={() => leetcodeDialog.current?.close()}>關閉</button>
      </div>
      <p>帳號 <strong>{data?.lc}</strong> · 已記錄 {data?.lc_synced} 道已完成題</p>
      <div className="status" aria-live="polite">{feedback}</div>
      <p className="muted">已有備份時，可從檔案或文字匯入。</p>
      <div className="row action-row">
        <button type="button" disabled={!!busy} onClick={() => importLeetcodeSnapshot()}>選取題單檔案</button>
        <button type="button" disabled={!!busy} onClick={() => importPlatform("lc")}>同步近期公開題單</button>
      </div>

      <details className="section">
        <summary>貼上題單 JSON</summary>
        <form onSubmit={event => { event.preventDefault(); importLeetcodeSnapshot(leetcodeSnapshotText); }}>
          <label className="field">複製題目資料頁上從大括號開始的完整 JSON
            <textarea rows={4} value={leetcodeSnapshotText} onChange={event => setLeetcodeSnapshotText(event.target.value)} spellCheck={false} />
          </label>
          <button disabled={!!busy || !leetcodeSnapshotText.trim()}>匯入貼上的題單</button>
        </form>
      </details>
      <details className="section">
        <summary>貼上已完成題目網址</summary>
        <form onSubmit={event => { event.preventDefault(); importPlatform("lc", leetcodeList); }}>
          <label className="field">每行貼上一個已完成題目的網址或 slug
            <textarea rows={4} value={leetcodeList} onChange={event => setLeetcodeList(event.target.value)}
              placeholder="https://leetcode.com/problems/two-sum/" spellCheck={false} />
          </label>
          <button disabled={!!busy || !leetcodeList.trim()}>匯入題單</button>
        </form>
      </details>
    </dialog>
    {planWelcome && <div className="modal-backdrop"><section className="panel plan-dialog" role="dialog" aria-modal="true" aria-labelledby="plan-title">
      <h2 id="plan-title">已連結 ChatGPT 訂閱</h2>
      <p>符合資格的 AI 請求會使用你的 ChatGPT 訂閱用量，可在 ChatGPT 設定查看和管理授權。</p>
      <button autoFocus className="primary" onClick={() => {
        localStorage.setItem("quantum-chatgpt-plan-intro", "1");
        setPlanWelcome(false);
      }}>知道了</button>
    </section></div>}
  </div>;
}

async function start() {
  useProfile(await invoke<string>("active_profile"));
  await initializeAppearance();
  createRoot(document.getElementById("root")!).render(<App/>);
}
void start().catch(reason=>{
  document.getElementById("root")!.textContent = "啟動失敗。"+String(reason);
});
