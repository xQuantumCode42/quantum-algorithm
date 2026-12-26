import { Channel, invoke } from "@tauri-apps/api/core";
import { autocompletion } from "@codemirror/autocomplete";
import { LSPClient, serverCompletionSource, type Transport } from "@codemirror/lsp-client";
import { Compartment } from "@codemirror/state";
import { EditorView } from "@codemirror/view";

type Server = {
  id: string;
  name: string;
  languageId: string;
  rootUri: string;
  fileUri: string;
};
export type CompletionStatus = { label: string; retry?: boolean };

// Keep CodeMirror's native dialect packages for SQL. All other editors use
// the completion provider from the server attached to the current document.
export function attachServer(view: EditorView, slot: Compartment, language: string,
  status: (state: CompletionStatus) => void,
) {
  const events = new Channel<string | null>();
  let client: LSPClient | undefined;
  let session: Server | undefined;
  let stopped = false;
  let receive: ((json: string) => void) | undefined;
  let queue = Promise.resolve();
  let syncTimer: number | undefined;

  function close() {
    if (stopped) return;
    stopped = true;
    window.clearTimeout(syncTimer);
    client?.disconnect();
    if (session) void invoke("stop_language_server", { id: session.id }).catch(() => {});
  }
  function fail(message: unknown) {
    if (stopped) return;
    close();
    view.dispatch({ effects: slot.reconfigure(autocompletion({ override: [] })) });
    status({ label: String(message), retry: true });
  }

  async function start() {
    status({ label: "連線中…" });
    const server = await invoke<Server>("start_language_server", {language, events});
    if (!server) throw new Error("未收到語言伺服器的連線資訊。");
    if (stopped) {
      await invoke("stop_language_server", { id: server.id });
      return;
    }
    session = server;
    status({ label: server.name + " 啟動中…" });
    const transport: Transport = {
      subscribe(fn) { receive = fn; },
      unsubscribe(fn) { if (receive === fn) receive = undefined; },
      send(body) {
        // A completion request must never overtake its didOpen or didChange.
        queue = queue.then(async () => {
          if (!stopped) await invoke("language_server_send", { id: server.id, body });
        }).catch(fail);
      },
    };
    events.onmessage = message => {
      if (stopped) return;
      if (message == null) { fail(server.name + " 已停止"); return; }
      try {
        const packet = JSON.parse(message);
        // These are workspace requests, not document completion requests.
        if (packet.id != null && packet.method) {
          const configuration = packet.method === "workspace/configuration";
          const register = packet.method === "client/registerCapability";
          const folders = packet.method === "workspace/workspaceFolders";
          if (configuration || register || folders) {
            const result = configuration ? packet.params.items.map(() => null)
              : folders ? [{name:"Practice", uri:server.rootUri}] : null;
            transport.send(JSON.stringify({jsonrpc:"2.0", id:packet.id, result}));
            return;
          }
        }
        receive?.(message);
      } catch { fail(server.name + " 回傳的訊息無法讀取"); }
    };
    const connection = new LSPClient({
      rootUri: server.rootUri,
      initializationOptions: server.name === "typescript-language-server"
        ? { disableAutomaticTypingAcquisition: true }
        : undefined,
      timeout: 30000,
      // Completion documentation is untrusted, even when the server is local.
      sanitizeHTML: html => html.replace(/</g, "&lt;"),
    });
    client = connection;
    connection.connect(transport);
    await connection.initializing;
    if (stopped) return;
    if (!connection.serverCapabilities?.completionProvider) {
      fail(server.name + " 未提供補全功能");
      return;
    }
    view.dispatch({ effects: slot.reconfigure([
      connection.plugin(server.fileUri, server.languageId),
      // Sync after pasting a template too, so the server can parse headers
      // before the first completion request. The client also syncs on demand.
      EditorView.updateListener.of(update => {
        if (!update.docChanged) return;
        window.clearTimeout(syncTimer);
        syncTimer = window.setTimeout(() => connection.sync(), 150);
      }),
      autocompletion({ override: [serverCompletionSource] }),
    ]) });
    status({ label: server.name });
  }
  void start().catch(reason => fail(session ? session.name + " 啟動失敗，請確認版本與安裝位置。" : String(reason)));
  return close;
}
