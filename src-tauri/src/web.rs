//! Browser transport for the same commands registered in main.rs.
//! Each run gets a new launch secret. Never bind this service to a public interface.
use super::*;
use http_body_util::{BodyExt, Full, Limited};
use hyper::{
    body::{Bytes, Incoming},
    header::{AUTHORIZATION, CONTENT_TYPE, HOST, ORIGIN},
    server::conn::http1,
    service::service_fn,
    Method, Request, Response, StatusCode,
};
use hyper_util::rt::TokioIo;
use std::{
    collections::HashMap,
    convert::Infallible,
    net::TcpListener,
    sync::Arc,
    time::{Duration, Instant},
};
use tauri_plugin_dialog::DialogExt;
use tokio::sync::{mpsc, Mutex as AsyncMutex};

type ResponseBody = Response<Full<Bytes>>;
type Events = mpsc::Receiver<Option<String>>;
type EventQueues = Mutex<HashMap<String, Arc<AsyncMutex<Events>>>>;

struct Service {
    app: tauri::AppHandle,
    authority: String,
    token: String,
    channels: EventQueues,
    last_seen: Mutex<Instant>,
    // Kept only until the first authenticated request in --no-open mode.
    entry: Mutex<Option<tempfile::TempPath>>,
}

#[derive(Deserialize)]
struct Call {
    command: String,
    #[serde(default)]
    args: Value,
}

fn arg<T: serde::de::DeserializeOwned>(args: &Value, name: &str) -> Result<T> {
    serde_json::from_value(args[name].clone()).map_err(|_| format!("無效的參數：{name}"))
}
fn as_json(item: impl Serialize) -> Result<Value> {
    serde_json::to_value(item).map_err(|err| err.to_string())
}

async fn choose(handle: tauri::AppHandle, options: Value, save: bool) -> Result<Value> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut picker = handle.dialog().file();
        if let Some(title) = options["title"].as_str() {
            picker = picker.set_title(title);
        }
        if let Some(name) = options["defaultPath"].as_str() {
            picker = picker.set_file_name(name);
        }
        if let Some(filters) = options["filters"].as_array() {
            for filter in filters {
                let extensions: Vec<_> = filter["extensions"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(Value::as_str)
                    .collect();
                picker = picker.add_filter(filter["name"].as_str().unwrap_or("Files"), &extensions);
            }
        }
        let path = if save {
            picker.blocking_save_file()
        } else if options["directory"] == true {
            picker.blocking_pick_folder()
        } else {
            picker.blocking_pick_file()
        };
        path.map(|file| file.into_path().map_err(|e| e.to_string()))
            .transpose()
            .and_then(as_json)
    })
    .await
    .map_err(|e| e.to_string())?
}

impl Service {
    async fn dispatch(&self, call: Call) -> Result<Value> {
        let h = &self.app;
        let app = h.state::<App>();
        let a = &call.args;
        let data = || a["data"].clone();
        let handle = || h.clone();
        let main = || h.get_webview_window("main").ok_or("無法開啟授權視窗。");
        // The names and argument types here correspond to generate_handler! in main.rs.
        // State<T>, AppHandle and the login WebView come from this process, never from JSON.
        match call.command.as_str() {
            "active_profile" => as_json(active_profile(h.state())),
            "switch_profile" => as_json(switch_profile(h.state(), handle(), arg(a, "id")?)?),
            "app_state" => app_state(app).await,
            "save_settings" => as_json(save_settings(app, data())?),
            "search_problems" => as_json(search_problems(app, arg(a, "query")?, arg(a, "platform")?)),
            "add_linked_problem" => as_json(add_linked_problem(app, data())?),
            "recommend" => recommend(app, data()).await,
            "coach" => coach(app, data()).await,
            "reopen_problem" => as_json(reopen_problem(app, arg(a, "id")?)?),
            "save_note" => as_json(save_note(app, data())?),
            "delete_note" => as_json(delete_note(app, arg(a, "file")?)?),
            "open_problem" => as_json(open_problem(handle(), app, arg(a, "id")?)?),
            "open_notes" => as_json(open_notes(handle(), app)?),
            "choose_file" | "choose_destination" => {
                choose(
                    handle(),
                    a["options"].clone(),
                    call.command == "choose_destination",
                )
                .await
            }
            "export_backup" => as_json(history::export_backup(
                app,
                arg(a, "path")?,
                arg(a, "preferences")?,
                arg(a, "workspaceSettings")?,
                arg(a, "expectedDigest")?,
            )?),
            "preview_backup" => history::preview_backup(app, arg(a, "path")?),
            "import_backup" => history::import_backup(app, arg(a, "path")?, arg(a, "digest")?),
            "import_platform" => as_json(history::import_platform(app, arg(a, "platform")?).await?),
            "import_leetcode_list" => as_json(history::import_leetcode_list(app, arg(a, "list")?)?),
            "import_leetcode_snapshot" => as_json(history::import_leetcode_snapshot(
                app,
                arg(a, "path")?,
                arg(a, "text")?,
            )?),
            "open_judge" => as_json(judges::open_judge(
                handle(),
                app,
                arg(a, "platform")?,
                arg(a, "action")?,
                arg(a, "topic")?,
            )?),
            "refresh_codeforces_catalog" => as_json(judges::refresh_codeforces_catalog(app).await?),
            "check_solution" => {
                practice::check_solution(arg(a, "language")?, arg(a, "code")?, arg(a, "cases")?).await
            }
            "practice_content" => practice::practice_content(app, arg(a, "id")?).await,
            "translate_problem" => as_json(practice::translate_problem(app, arg(a, "parts")?).await?),
            "sync_leetcode" => as_json(leetcode::sync_leetcode(app, main()?, arg(a, "handle")?).await?),
            "refresh_catalog" => {
                as_json(leetcode::refresh_catalog(app, handle(), arg(a, "platform")?).await?)
            }
            "leetcode_login" => as_json(leetcode::leetcode_login(handle()).await?),
            "toolchain_status" => toolchains::toolchain_status(),
            "install_toolchain" => as_json(toolchains::install_toolchain(arg(a, "id")?).await?),
            "chatgpt_sign_in" => {
                as_json(chatgpt::chatgpt_sign_in(handle(), app, arg(a, "newAccount")?).await?)
            }
            "chatgpt_sign_out" => as_json(chatgpt::chatgpt_sign_out(app).await?),
            "chatgpt_model" => as_json(chatgpt::chatgpt_model(app, arg(a, "model")?).await?),
            "start_language_server" => self.start_server(arg(a, "language")?),
            "language_server_events" => self.events(arg(a, "id")?).await,
            "language_server_send" => as_json(lsp::language_server_send(
                arg(a, "id")?,
                arg(a, "body")?,
                h.state(),
            )?),
            "stop_language_server" => {
                self.stop(arg(a, "id")?);
                Ok(Value::Null)
            }
            "heartbeat" => Ok(Value::Null),
            "exit_web" => {
                let app = h.clone();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(Duration::from_millis(250)).await;
                    app.exit(0);
                });
                Ok(Value::Null)
            }
            _ => fail("未知的應用程式操作。"),
        }
    }

    fn start_server(&self, language: String) -> Result<Value> {
        let (tx, rx) = mpsc::channel(128);
        let events = tauri::ipc::Channel::new(move |packet| {
            let tauri::ipc::InvokeResponseBody::Json(text) = packet else {
                return Err(std::io::Error::other("invalid server packet").into());
            };
            let body = serde_json::from_str::<Option<String>>(&text)?;
            tx.try_send(body)
                .map_err(|_| std::io::Error::other("language session closed"))?;
            Ok(())
        });
        let session = lsp::start_language_server(language, events, self.app.state())?;
        let response = as_json(session)?;
        self.channels
            .lock()
            .unwrap()
            .insert(arg(&response, "id")?, Arc::new(AsyncMutex::new(rx)));
        Ok(response)
    }

    async fn events(&self, id: String) -> Result<Value> {
        let channel = self.channels.lock().unwrap().get(&id).cloned();
        let Some(channel) = channel else {
            return Ok(json!([null]));
        };
        let mut receiver = channel.lock().await;
        let mut batch = Vec::new();
        match tokio::time::timeout(Duration::from_secs(20), receiver.recv()).await {
            Err(_) => return Ok(json!([])),
            Ok(first) => batch.push(first.flatten()),
        }
        while batch.len() < 32 && batch.last().is_some_and(Option::is_some) {
            match receiver.try_recv() {
                Ok(next) => batch.push(next),
                Err(_) => break,
            }
        }
        if batch.last().is_some_and(Option::is_none) {
            self.stop(id);
        }
        as_json(batch)
    }

    fn stop(&self, id: String) {
        self.channels.lock().unwrap().remove(&id);
        lsp::stop_language_server(id, self.app.state());
    }
}

fn response(status: StatusCode, kind: &str, body: impl Into<Bytes>) -> ResponseBody {
    Response::builder()
        .status(status)
        .header(CONTENT_TYPE,kind)
        .header("Cache-Control","no-store")
        .header("X-Content-Type-Options","nosniff")
        .header("Referrer-Policy","no-referrer")
        .header("Cross-Origin-Resource-Policy","same-origin")
        .header("Content-Security-Policy","default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; font-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'")
        .body(Full::new(body.into())).unwrap()
}

fn allowed<T>(req: &Request<T>, authority: &str, token: &str) -> bool {
    let headers = req.headers();
    headers
        .get(ORIGIN)
        .is_some_and(|x| x == format!("http://{authority}").as_str())
        && headers.get(CONTENT_TYPE).is_some_and(|x| x == "application/json")
        && headers.get(AUTHORIZATION).is_some_and(|x| x == token)
}

async fn respond(server: Arc<Service>, req: Request<Incoming>) -> ResponseBody {
    let reject = |status| response(status, "text/plain", "Request rejected");
    if req
        .headers()
        .get(HOST)
        .is_none_or(|h| h != server.authority.as_str())
    {
        return reject(StatusCode::FORBIDDEN);
    }
    if req.method() == Method::GET {
        let path = match req.uri().path() {
            "/" => "index.html",
            "/favicon.ico" => return reject(StatusCode::NO_CONTENT),
            path => path.trim_start_matches('/'),
        };
        // Only embedded UI assets are exposed. Neither project files nor user data are static routes.
        if !path.contains('/')
            && !path.contains('\\')
            && (matches!(path, "index.html" | "app.css" | "app.js")
                || path.ends_with(".woff2")
                || path.ends_with(".woff")
                || path.ends_with(".ttf"))
        {
            if let Some(asset) = server.app.asset_resolver().get(path.into()) {
                return response(StatusCode::OK, asset.mime_type(), asset.bytes().to_vec());
            }
        }
        return reject(StatusCode::NOT_FOUND);
    }
    if req.method() != Method::POST
        || req.uri().path() != "/command"
        || !allowed(&req, &server.authority, &server.token)
    {
        return reject(StatusCode::FORBIDDEN);
    }
    let Ok(packet) = Limited::new(req.into_body(), 16 * 1024 * 1024).collect().await else {
        return reject(StatusCode::PAYLOAD_TOO_LARGE);
    };
    let Ok(call) = serde_json::from_slice::<Call>(&packet.to_bytes()) else {
        return reject(StatusCode::BAD_REQUEST);
    };
    server.entry.lock().unwrap().take();
    *server.last_seen.lock().unwrap() = Instant::now();
    let result = match server.dispatch(call).await {
        Ok(data) => json!({"data":data}),
        Err(error) => json!({"error":error}),
    };
    response(StatusCode::OK, "application/json", result.to_string())
}

/// Launch in the user's default browser. The fragment is consumed before
/// rendering and never sent in an HTTP request, referer, credential or log.
pub fn start(app: tauri::AppHandle) -> std::result::Result<(), Box<dyn std::error::Error>> {
    let listener = TcpListener::bind(("127.0.0.1", 47652)).or_else(|error| {
        if error.kind() == std::io::ErrorKind::AddrInUse {
            TcpListener::bind(("127.0.0.1", 0))
        } else {
            Err(error)
        }
    })?;
    listener.set_nonblocking(true)?;
    let authority = listener.local_addr()?.to_string();
    let token = format!(
        "{}{}",
        uuid::Uuid::new_v4().simple(),
        uuid::Uuid::new_v4().simple()
    );
    let url = format!("http://{authority}/#{token}");
    let manual = std::env::args_os().any(|a| a == "--no-open");
    let entry = if manual {
        // GUI builds on Windows do not always have a stdout handle. Give the user
        // a one-use, clickable entry in their local data directory instead.
        use std::io::Write;
        let dir = app.state::<App>().dir.clone();
        std::fs::create_dir_all(&dir)?;
        let mut link = tempfile::Builder::new()
            .prefix("open-web-")
            .suffix(".html")
            .tempfile_in(dir)?;
        writeln!(
            link,
            r#"<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta http-equiv="refresh" content="0;url={url}"><title>Quantum Algorithm</title>"#
        )?;
        Some(link.into_temp_path())
    } else {
        None
    };
    let state = Arc::new(Service {
        app: app.clone(),
        authority,
        entry: Mutex::new(entry),
        token: format!("Bearer {token}"),
        channels: Default::default(),
        last_seen: Mutex::new(Instant::now()),
    });
    tauri::async_runtime::spawn(async move {
        let Ok(listener) = tokio::net::TcpListener::from_std(listener) else {
            state.app.exit(1);
            return;
        };
        loop {
            let next = tokio::time::timeout(Duration::from_secs(20), listener.accept()).await;
            if state.last_seen.lock().unwrap().elapsed() > Duration::from_secs(300) {
                state.app.state::<lsp::Servers>().clear();
                state.app.exit(0);
                return;
            }
            if let Ok(Ok((tcp, _))) = next {
                let context = state.clone();
                tauri::async_runtime::spawn(async move {
                    let handler = service_fn(move |request| {
                        let host = context.clone();
                        async move { Ok::<_, Infallible>(respond(host, request).await) }
                    });
                    let _ = http1::Builder::new()
                        .serve_connection(TokioIo::new(tcp), handler)
                        .await;
                });
            }
        }
    });
    if !manual {
        app.opener().open_url(url, None::<&str>)?;
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn browser_dispatch_covers_the_desktop_registry() {
        // A new desktop feature must gain a browser route in the same change.
        let source = include_str!("main.rs");
        let registration = source
            .split_once("tauri::generate_handler![")
            .unwrap()
            .1
            .split_once(']')
            .unwrap()
            .0;
        let adapter = include_str!("web.rs")
            .split_once("match call.command.as_str()")
            .unwrap()
            .1
            .split_once("fn start_server(")
            .unwrap()
            .0;
        for entry in registration.split(',').map(str::trim).filter(|s| !s.is_empty()) {
            let name = entry.rsplit("::").next().unwrap();
            assert!(
                adapter.contains(&format!("\"{name}\"")),
                "missing HTTP adapter for {name}"
            );
        }
    }

    #[test]
    fn rust_calls_require_both_the_exact_origin_and_session() {
        let target = "127.0.0.1:45678";
        let token = "Bearer test";
        let valid = |origin: &str, key: &str, kind: &str| {
            let req = Request::builder()
                .header(ORIGIN, origin)
                .header(AUTHORIZATION, key)
                .header(CONTENT_TYPE, kind)
                .body(())
                .unwrap();
            allowed(&req, target, token)
        };
        let origin = "http://127.0.0.1:45678";
        assert!(valid(origin, token, "application/json"));
        assert!(!valid("null", token, "application/json"));
        assert!(!valid("https://example.org", token, "application/json"));
        assert!(!valid(origin, "Bearer old-session", "application/json"));
        assert!(!valid(origin, token, "text/plain"));
    }
}
