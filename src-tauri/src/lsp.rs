//! Stdio transport for CodeMirror's language client. Only the bundled server
//! catalog chooses the program, arguments and scratch filename.
use crate::{io_error, toolchains, Result};
use serde::Serialize;
use std::{
    collections::HashMap,
    fs,
    io::{self, BufRead, BufReader, Read, Write},
    path::Path,
    process::{Child, Command, Stdio},
    sync::{mpsc, Mutex},
};
use tauri::{ipc::Channel, State, Url};

struct Provider {
    name: &'static str,
    language: &'static str,
    filename: &'static str,
    args: &'static [&'static str],
    node_script: Option<&'static str>,
}

fn provider(language: &str) -> Option<Provider> {
    let (name, id, filename, args, node_script): (_, _, _, &[&str], _) = match language {
        "C++" | "C" => (
            "clangd",
            if language == "C" { "c" } else { "cpp" },
            if language == "C" {
                "main.c"
            } else {
                "main.cpp"
            },
            &[
                "--completion-parse=always",
                "--background-index=0",
                "--header-insertion=never",
                "--enable-config=0",
                "--log=error",
            ],
            None,
        ),
        "Java" => ("jdtls", "java", "Solution.java", &[], None),
        "Python" | "Python3" | "Pandas" => (
            "pyright-langserver",
            "python",
            "solution.py",
            &["--stdio"],
            Some("pyright/langserver.index.js"),
        ),
        "JavaScript" | "Vanilla JS" | "TypeScript" | "React" => {
            let (id, file) = match language {
                "TypeScript" => ("typescript", "solution.ts"),
                "React" => ("javascriptreact", "solution.jsx"),
                _ => ("javascript", "solution.js"),
            };
            (
                "typescript-language-server",
                id,
                file,
                &["--stdio"],
                Some("typescript-language-server/lib/cli.mjs"),
            )
        }
        "Bash" => (
            "bash-language-server",
            "shellscript",
            "solution.sh",
            &["start"],
            Some("bash-language-server/out/cli.js"),
        ),
        "C#" => ("csharp-ls", "csharp", "Solution.cs", &[], None),
        "Ruby" => ("ruby-lsp", "ruby", "solution.rb", &[], None),
        "Swift" => ("sourcekit-lsp", "swift", "solution.swift", &[], None),
        "Go" => ("gopls", "go", "solution.go", &[], None),
        "Scala" => ("metals", "scala", "Solution.scala", &[], None),
        "Kotlin" => ("kotlin-language-server", "kotlin", "Solution.kt", &[], None),
        "Rust" => ("rust-analyzer", "rust", "main.rs", &[], None),
        "PHP" => (
            "intelephense",
            "php",
            "solution.php",
            &["--stdio"],
            Some("intelephense/lib/intelephense.js"),
        ),
        "Racket" => (
            "racket",
            "racket",
            "solution.rkt",
            &["-l", "racket-langserver"],
            None,
        ),
        "Erlang" => ("erlang_ls", "erlang", "solution.erl", &[], None),
        "Elixir" => ("elixir-ls", "elixir", "solution.exs", &[], None),
        "Dart" => (
            "dart",
            "dart",
            "solution.dart",
            &["language-server", "--protocol=lsp"],
            None,
        ),
        _ => return None,
    };
    Some(Provider {
        name,
        language: id,
        filename,
        args,
        node_script,
    })
}

// The official Eclipse distributions also provide a platform-specific
// wrapper. Use the Equinox launcher directly when a portable JVM is selected.
fn jdtls(home: &Path, workspace: &Path) -> Option<Command> {
    let config = match std::env::consts::OS {
        "windows" => "config_win",
        "macos" => "config_mac",
        _ => "config_linux",
    };
    let launcher = fs::read_dir(home.join("plugins"))
        .ok()?
        .flatten()
        .find(|p| {
            p.file_name()
                .to_string_lossy()
                .starts_with("org.eclipse.equinox.launcher_")
                && p.path().extension().is_some_and(|ext| ext == "jar")
        })?;
    let portable = home
        .parent()?
        .join("runtime/bin")
        .join(format!("java{}", std::env::consts::EXE_SUFFIX));
    let mut java = toolchains::command("Java", "java").unwrap_or_else(|| {
        if portable.is_file() {
            Command::new(portable)
        } else {
            Command::new("java")
        }
    });
    java.args([
        "-Declipse.application=org.eclipse.jdt.ls.core.id1",
        "-Dosgi.bundles.defaultStartLevel=4",
        "-Declipse.product=org.eclipse.jdt.ls.core.product",
        "-Dosgi.sharedConfiguration.area.readOnly=true",
        "-Dosgi.configuration.cascaded=true",
        "--add-modules=ALL-SYSTEM",
        "--add-opens",
        "java.base/java.util=ALL-UNNAMED",
        "--add-opens",
        "java.base/java.lang=ALL-UNNAMED",
    ])
    .arg(format!(
        "-Dosgi.sharedConfiguration.area={}",
        home.join(config).display()
    ))
    .arg("-jar")
    .arg(launcher.path())
    .arg("-configuration")
    .arg(workspace.join("config"))
    .arg("-data")
    .arg(workspace.join("data"));
    Some(java)
}

fn program(server: &Provider, root: &Path, work: &Path) -> Command {
    let local = root.join("lsp");
    let executable = |name: &str| {
        let local_bin = local.join("bin");
        let path = std::env::var_os("PATH").unwrap_or_default();
        let dirs = std::iter::once(local_bin).chain(std::env::split_paths(&path));
        #[cfg(windows)]
        let extensions = [".exe", ".cmd", ".bat"];
        #[cfg(not(windows))]
        let extensions = [""];
        for dir in dirs.filter(|dir| dir.is_absolute()) {
            for suffix in extensions {
                let file = dir.join(format!("{name}{suffix}"));
                if file.is_file() {
                    return Command::new(file);
                }
            }
        }
        Command::new(name)
    };
    if server.name == "jdtls" {
        if let Some(java) = jdtls(&local.join("jdtls"), work) {
            return java;
        }
    }
    if server.name == "clangd" {
        if let Some(path) = toolchains::clangd(root) {
            return Command::new(path);
        }
    }
    if let Some(script) = server.node_script {
        let file = local.join("node_modules").join(script);
        if file.is_file() {
            let mut cmd = executable("node");
            cmd.arg(file);
            return cmd;
        }
    }
    executable(server.name)
}

const MAX_MESSAGE: usize = 8 * 1024 * 1024;

fn read_message(input: &mut impl BufRead) -> io::Result<String> {
    let mut length = None;
    let mut header_bytes = 0;
    let mut header = String::new();
    loop {
        header.clear();
        if input.take(4096).read_line(&mut header)? == 0 {
            return Err(io::ErrorKind::UnexpectedEof.into());
        }
        header_bytes += header.len();
        if header_bytes > 8192 {
            return Err(io::ErrorKind::InvalidData.into());
        }
        if header == "\r\n" {
            break;
        }
        if !header.ends_with("\r\n") {
            return Err(io::ErrorKind::InvalidData.into());
        }
        let (key, value) = header.split_once(':').ok_or(io::ErrorKind::InvalidData)?;
        if key.eq_ignore_ascii_case("Content-Length") {
            length = value
                .trim()
                .parse::<usize>()
                .ok()
                .filter(|n| *n <= MAX_MESSAGE);
        }
    }
    let mut bytes = vec![0; length.ok_or(io::ErrorKind::InvalidData)?];
    input.read_exact(&mut bytes)?;
    String::from_utf8(bytes).map_err(|_| io::ErrorKind::InvalidData.into())
}

fn write_message(output: &mut impl Write, body: &str) -> io::Result<()> {
    write!(output, "Content-Length: {}\r\n\r\n{}", body.len(), body)?;
    output.flush()
}

struct Session {
    child: Child,
    input: mpsc::SyncSender<String>,
    _workspace: tempfile::TempDir,
}

impl Drop for Session {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[derive(Default)]
pub struct Servers(Mutex<HashMap<String, Session>>);

impl Servers {
    pub fn clear(&self) {
        let running = std::mem::take(&mut *self.0.lock().unwrap());
        drop(running);
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Connection {
    pub(crate) id: String,
    name: String,
    language_id: String,
    root_uri: String,
    file_uri: String,
}

#[tauri::command]
pub fn start_language_server(
    language: String,
    events: Channel<Option<String>>,
    servers: State<Servers>,
) -> Result<Connection> {
    launch(&language, events, &servers)
}

fn launch(
    language: &str,
    events: Channel<Option<String>>,
    servers: &Servers,
) -> Result<Connection> {
    let server = provider(language).ok_or("未設定此語言的語言伺服器。")?;
    let root = toolchains::root()?;
    let workspace = tempfile::tempdir().map_err(io_error)?;
    // Windows Temp may use an 8.3 username, which confuses TypeScript file watchers.
    let path = dunce::canonicalize(workspace.path()).map_err(io_error)?;
    let dir = path.as_path();
    if server.language == "cpp" {
        // Match the judge's language standard and bits/stdc++.h fallback on libc++.
        fs::create_dir_all(dir.join("compat/bits")).map_err(io_error)?;
        fs::write(
            dir.join("compat/bits/stdc++.h"),
            include_bytes!("cpp/bits/stdc++.h"),
        )
        .map_err(io_error)?;
        fs::write(
            dir.join("compile_flags.txt"),
            "-std=c++20\n-idirafter\ncompat\n",
        )
        .map_err(io_error)?;
    }
    let file = dir.join(server.filename);
    fs::write(&file, "").map_err(io_error)?;
    let uri = Url::from_directory_path(dir).map_err(|_| "無法建立語言伺服器路徑。")?;
    let connection = Connection {
        id: uuid::Uuid::new_v4().to_string(),
        name: server.name.into(),
        language_id: server.language.into(),
        root_uri: uri.to_string(),
        file_uri: Url::from_file_path(file)
            .map_err(|_| "程式碼路徑無效。")?
            .to_string(),
    };
    let mut command = program(&server, &root, dir);
    if server.name == "typescript-language-server" {
        command
            .env("TSC_WATCHFILE", "PriorityPollingInterval")
            .env("TSC_WATCHDIRECTORY", "FixedPollingInterval");
    }
    crate::practice::hide_console(&mut command);
    let mut child = command
        .args(server.args)
        .current_dir(dir)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| format!("找不到或無法啟動 {}，請安裝後重試。", server.name))?;
    // Keep pipe IO off the desktop event loop, including during server startup.
    let mut stdin = child.stdin.take().unwrap();
    let mut stdout = BufReader::new(child.stdout.take().unwrap());
    let (input, requests) = mpsc::sync_channel::<String>(64);
    std::thread::spawn(move || {
        for body in requests {
            if write_message(&mut stdin, &body).is_err() {
                break;
            }
        }
    });
    std::thread::spawn(move || {
        while let Ok(body) = read_message(&mut stdout) {
            if events.send(Some(body)).is_err() {
                break;
            }
        }
        let _ = events.send(None);
    });
    servers.0.lock().unwrap().insert(
        connection.id.clone(),
        Session {
            child,
            input,
            _workspace: workspace,
        },
    );
    Ok(connection)
}

#[tauri::command]
pub fn language_server_send(id: String, body: String, servers: State<Servers>) -> Result<()> {
    if body.len() > MAX_MESSAGE {
        return Err("補全要求太長。".into());
    }
    let sessions = servers.0.lock().unwrap();
    let session = sessions.get(&id).ok_or("語言伺服器已關閉。")?;
    session
        .input
        .try_send(body)
        .map_err(|_| "語言伺服器未回應。".into())
}

#[tauri::command]
pub fn stop_language_server(id: String, servers: State<Servers>) {
    let session = servers.0.lock().unwrap().remove(&id);
    drop(session);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    #[test]
    fn framing_counts_utf8_bytes_and_preserves_message_boundaries() {
        let mut bytes = Vec::new();
        write_message(&mut bytes, "程式碼 🎯").unwrap();
        write_message(&mut bytes, "next").unwrap();
        let mut reader = Cursor::new(bytes);
        assert_eq!(read_message(&mut reader).unwrap(), "程式碼 🎯");
        assert_eq!(read_message(&mut reader).unwrap(), "next");
        for malformed in [
            "Content-Length: 900000000\r\n\r\n",
            "Content-Length: 4\r\n\r\n{}",
            "bad\r\n\r\n",
        ] {
            assert!(read_message(&mut Cursor::new(malformed)).is_err());
        }
    }

    #[test]
    #[ignore = "requires clangd with C++ standard headers"]
    fn clangd_resolves_ios_and_user_defined_members() {
        use serde_json::{json, Value};
        let (sender, responses) = mpsc::channel();
        let events = Channel::new(move |body| {
            if let tauri::ipc::InvokeResponseBody::Json(raw) = body {
                if let Some(message) = serde_json::from_str::<Option<String>>(&raw).unwrap() {
                    let _ = sender.send(serde_json::from_str::<Value>(&message).unwrap());
                }
            }
            Ok(())
        });
        let servers = Servers::default();
        let server = launch("C++", events, &servers).unwrap();
        let send = |v: Value| {
            servers.0.lock().unwrap()[&server.id]
                .input
                .send(v.to_string())
                .unwrap();
        };
        let response = |id: i32| loop {
            let packet = responses
                .recv_timeout(std::time::Duration::from_secs(30))
                .unwrap();
            if packet["id"] == id {
                break packet["result"].clone();
            }
        };
        send(
            json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{
                "processId":null,"rootUri":server.root_uri,"capabilities":{}
            }}),
        );
        assert!(response(1)["capabilities"]["completionProvider"].is_object());
        send(json!({"jsonrpc":"2.0","method":"initialized","params":{}}));
        let source = "#include <bits/stdc++.h>\nusing namespace std;\nstruct Score { int total; void clearHistory(); };\nint main(){\n  ios::\n  Score s; s.\n}";
        send(
            json!({"jsonrpc":"2.0","method":"textDocument/didOpen","params":{"textDocument":{
                "uri":server.file_uri,"version":1,"languageId":server.language_id,"text":source
            }}}),
        );
        let complete = |id: i32, doc: &str, line: usize| {
            let column = doc.lines().nth(line).unwrap().encode_utf16().count();
            send(
                json!({"jsonrpc":"2.0","id":id,"method":"textDocument/completion","params":{
                    "textDocument":{"uri":server.file_uri},"position":{"line":line,"character":column}
                }}),
            );
            let result = response(id);
            let items = result["items"].as_array().unwrap();
            items
                .iter()
                .map(|item| item["label"].as_str().unwrap().trim().to_owned())
                .collect::<Vec<_>>()
        };
        let ios = complete(2, source, 4);
        assert!(ios.iter().any(|item| item.starts_with("sync_with_stdio")));
        assert!(!ios.iter().any(|item| item.starts_with("push_back")));
        let updated = source.replace("ios::", "ios::sync_with_stdio(false);");
        send(
            json!({"jsonrpc":"2.0","method":"textDocument/didChange","params":{
                "textDocument":{"uri":server.file_uri,"version":2},"contentChanges":[{"text":updated}]
            }}),
        );
        assert!(complete(3, &updated, 5)
            .iter()
            .any(|item| item.starts_with("clearHistory")));
    }

    #[test]
    fn catalog_covers_the_editor_languages_and_rejects_unknown_commands() {
        for &language in crate::LANGUAGES {
            // These dialects have an in-process CodeMirror SQL provider.
            if !["MySQL", "MS SQL Server", "Oracle", "PostgreSQL"].contains(&language) {
                assert!(
                    provider(language).is_some(),
                    "missing provider for {language}"
                );
            }
        }
        assert!(provider("../unknown").is_none());
    }
}
