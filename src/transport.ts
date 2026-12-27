// One command interface for every feature. The browser POSTs to the Rust
// process that served this page. Only the desktop WebView uses Tauri IPC.
import { Channel, invoke as nativeInvoke } from "@tauri-apps/api/core";
import { open as nativeOpen, save as nativeSave } from "@tauri-apps/plugin-dialog";

export const browser = !("__TAURI_INTERNALS__" in window);
const tokenKey = "qa-browser-session";
function sessionKey() {
  const key = location.hash.slice(1);
  if (/^[0-9a-f]{64}$/.test(key)) {
    sessionStorage.setItem(tokenKey,key);
    history.replaceState(null, "", location.pathname);
    return key;
  }
  return sessionStorage.getItem(tokenKey);
}
const key=browser ? sessionKey() : null;
if(browser && key){
  // A session ends when the browser stops renewing its lease.
  setInterval(()=>void invoke("heartbeat").catch(()=>{}),30_000);
}

export async function invoke<T>(command:string,args:Record<string,unknown>={}):Promise<T> {
  if (!browser) return nativeInvoke<T>(command,args);
  if (!key) throw Error("請開啟 Quantum Algorithm Web 啟動檔，從自動開啟的分頁進入。");
  const response=await fetch("/command", {
    method:"POST",
    headers:{"Content-Type":"application/json", Authorization:"Bearer "+key},
    body:JSON.stringify({command,args}),cache:"no-store",keepalive:command==="save_note" && document.hidden,
  }).catch(()=>{throw Error("本機服務已停止。請重新開啟 Web 啟動檔。")});
  if(response.status===403) throw Error("本機連線已過期，請使用 Web 啟動檔開啟的新分頁。");
  if(!response.ok) throw Error("服務請求失敗（HTTP "+response.status+"）");
  const reply=await response.json();
  if (reply.error!==undefined) throw reply.error;
  return reply.data;
}

export const open:typeof nativeOpen = options => browser ? invoke("choose_file",{options}) : nativeOpen(options);
export const save:typeof nativeSave = options => browser ? invoke("choose_destination",{options}) : nativeSave(options);

type Events={onmessage:(message:string|null)=>void};
export function connectLanguage<T extends {id:string}>(language:string,events:Events):Promise<T>{
  if(!browser) {
    const channel = new Channel<string|null>();
    channel.onmessage=message=>events.onmessage(message);
    return nativeInvoke<T>("start_language_server",{language,events:channel});
  }
  return invoke<T>("start_language_server",{language}).then(session=>{
    // The editor installs its message handler after the server starts.
    setTimeout(async ()=>{
      try {
        for (;;) {
          const messages = await invoke<(string|null)[]>("language_server_events",{id:session.id});
          for (const message of messages) {
            events.onmessage(message);
            if(message===null)return;
          }
        }
      } catch { events.onmessage(null); }
    },0);
    return session;
  });
}
