use crate::{io_error, Result};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    io::Write,
    path::{Path, PathBuf},
    process::Command,
    sync::Mutex,
    time::Duration,
};

// Windows x64 portable archives. Pin each publisher's SHA-256 before extracting any files.
struct Package {
    language: &'static str,
    version: &'static str,
    url: &'static str,
    sha256: &'static str,
    bytes: u64,
    folder: &'static str,
    required: &'static [&'static str],
}

const CPP: Package = Package {
    language: "C++",
    version: "LLVM-MinGW 20261215",
    url: "https://github.com/mstorsjo/llvm-mingw/releases/download/20261215/llvm-mingw-20261215-ucrt-x86_64.zip",
    sha256: "3a8a99a53ba23f48e8f9c41214e3170a97aeb1b0b7d9dd2eb4e2c514669a2797",
    bytes: 190743735,
    folder: "llvm-mingw-20261215-ucrt-x86_64",
    required: &["bin/clang++.exe", "bin/clang.exe", "bin/ld.lld.exe"],
};

const PYTHON: Package = Package {
    language: "Python",
    version: "CPython 3.14.11",
    url: "https://www.python.org/ftp/python/3.14.11/python-3.14.11-embed-amd64.zip",
    sha256: "52b9775fe08eb7344068fb2ea161482cd78fdccbbe921603271cd60aaaec5964",
    bytes: 12663205,
    folder: "python-3.14.11-embed-amd64",
    required: &["python.exe", "python314.zip"],
};

const JAVA: Package = Package {
    language: "Java",
    version: "Temurin JDK 17.0.21.1+2",
    url: "https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.21.1%2B2/OpenJDK17U-jdk_x64_windows_hotspot_17.0.21.1_2.zip",
    sha256: "eafba0944f777abdc74d5aad16049c9b5a1275b6ce99e2939ba9f7f3e6f08c87",
    bytes: 191150540,
    folder: "jdk-17.0.21.1+2",
    required: &["bin/javac.exe", "bin/java.exe", "lib/modules"],
};

const PACKAGES: [&Package; 3] = [&CPP, &PYTHON, &JAVA];

fn install_dir(exe: &Path) -> Result<PathBuf> {
    let parent = exe.parent().ok_or("找不到應用程式目錄。")?;
    // Dev binaries may live under src-tauri/target or release/<version>.
    let project = parent.ancestors().find(|dir| {
        dir.join("src-tauri/tauri.conf.json").is_file() && dir.join("package.json").is_file()
    });
    Ok(project.unwrap_or(parent).join(".toolchains"))
}

fn root() -> Result<PathBuf> {
    install_dir(&std::env::current_exe().map_err(io_error)?)
}

impl Package {
    fn ready(&self, home: &Path) -> bool {
        self.required.iter().all(|file| home.join(file).is_file())
    }

    fn local(&self, root: &Path) -> Option<PathBuf> {
        let home = root.join(self.folder);
        self.ready(&home).then_some(home)
    }
}

// Absolute executables and child-only environment overrides keep each compiler and
// its helper processes together. Existing system tools remain a fallback.
pub fn command(language: &str, name: &str) -> Option<Command> {
    if !cfg!(all(target_os = "windows", target_arch = "x86_64")) {
        return None;
    }
    let package = PACKAGES.iter().find(|p| p.language == language)?;
    let home = package.local(&root().ok()?)?;
    let bin = if language == "Python" { home.clone() } else { home.join("bin") };
    let mut cmd = Command::new(bin.join(format!("{name}.exe")));
    cmd.env("PATH", &bin);
    match language {
        "Java" => {
            cmd.env("JAVA_HOME", home);
            for key in ["CLASSPATH", "_JAVA_OPTIONS", "JDK_JAVA_OPTIONS", "JAVA_TOOL_OPTIONS", "JDK_JAVAC_OPTIONS"] {
                cmd.env_remove(key);
            }
        }
        "C++" => {
            for key in ["CPATH", "CPLUS_INCLUDE_PATH", "LIBRARY_PATH", "COMPILER_PATH", "GCC_EXEC_PREFIX", "INCLUDE", "LIB"] {
                cmd.env_remove(key);
            }
        }
        _ => {}
    }
    Some(cmd)
}

#[derive(Clone, serde::Serialize)]
struct Progress {
    language: String,
    received: u64,
    stage: &'static str,
}

static ACTIVE: Mutex<Option<Progress>> = Mutex::new(None);

#[tauri::command]
pub fn toolchain_status() -> Result<Value> {
    let root = root()?;
    let packages: Vec<_> = PACKAGES.iter().map(|p| {
        json!({
            "language":p.language, "version":p.version, "bytes":p.bytes,
            "installed":p.local(&root).is_some(),
        })
    }).collect();
    let active = ACTIVE.lock().unwrap().clone();
    Ok(json!({"root":root,"packages":packages,"active":active,
        "supported":cfg!(all(target_os = "windows", target_arch = "x86_64"))}))
}

fn progress(stage: &'static str, received: u64) {
    if let Some(active) = ACTIVE.lock().unwrap().as_mut() {
        active.stage = stage;
        active.received = received;
    }
}

async fn download(package: &Package, mut file: File) -> Result<File> {
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(20))
        .timeout(Duration::from_secs(900))
        .user_agent("Quantum-Algorithm-Desktop")
        .https_only(true)
        .build()
        .map_err(|e| e.to_string())?;
    let mut response = client.get(package.url).send().await
        .and_then(|r| r.error_for_status())
        .map_err(|e| format!("無法下載 {}：{e}", package.version))?;
    let mut received = 0;
    let mut digest = Sha256::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "下載中斷，請重試。")? {
        received += chunk.len() as u64;
        if received > package.bytes {
            return Err("下載檔案超出預期大小。".into());
        }
        file.write_all(&chunk).map_err(io_error)?;
        digest.update(&chunk);
        progress("下載中", received);
    }
    verify(package, received, digest)?;
    Ok(file)
}

fn verify(package: &Package, bytes: u64, digest: Sha256) -> Result<()> {
    if bytes != package.bytes || format!("{:x}", digest.finalize()) != package.sha256 {
        return Err("下載檔案不完整或 SHA-256 驗證失敗，請重新安裝。".into());
    }
    Ok(())
}

fn unpack(package: &Package, file: File, temp: &Path, dest: &Path) -> Result<()> {
    let mut archive = zip::ZipArchive::new(file).map_err(|e| format!("無法讀取 ZIP：{e}"))?;
    let extracted = temp.join("files");
    archive.extract(&extracted).map_err(|e| format!("無法解壓縮：{e}"))?;
    let home = if package.language == "Python" { extracted } else { extracted.join(package.folder) };
    if !package.ready(&home) {
        return Err(format!("{} 缺少必要檔案，請重新安裝。", package.version));
    }
    // Only make this version visible once the complete archive is verified and extracted.
    fs::rename(home, dest).map_err(io_error)
}

async fn install(package: &'static Package, root: PathBuf) -> Result<()> {
    let dest = root.join(package.folder);
    if package.ready(&dest) {
        return Ok(());
    }
    if dest.exists() {
        return Err(format!("已有不完整的工具鏈，請先移走 {} 再試一次。", dest.display()));
    }
    fs::create_dir_all(&root).map_err(io_error)?;
    let temp = tempfile::tempdir_in(&root).map_err(io_error)?;
    let archive = tempfile::tempfile_in(temp.path()).map_err(io_error)?;
    let file = download(package, archive).await?;
    progress("校驗完成，正在解壓縮", package.bytes);
    tauri::async_runtime::spawn_blocking(move || unpack(package, file, temp.path(), &dest))
        .await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn install_toolchain(language: String) -> Result<()> {
    if !cfg!(all(target_os = "windows", target_arch = "x86_64")) {
        return Err("目前自動安裝支援 Windows x64。".into());
    }
    let package = PACKAGES.iter().copied().find(|p| p.language == language)
        .ok_or("無此工具鏈。")?;
    let root = root()?;
    {
        let mut active = ACTIVE.lock().unwrap();
        if active.is_some() {
            return Err("另一個工具鏈正在安裝中。".into());
        }
        *active = Some(Progress { language, received: 0, stage: "準備下載" });
    }
    let result = install(package, root).await;
    *ACTIVE.lock().unwrap() = None;
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn project_and_portable_paths_are_relative_to_the_binary() {
        let dir = tempfile::tempdir().unwrap();
        let exe = dir.path().join("app.exe");
        assert_eq!(install_dir(&exe).unwrap(), dir.path().join(".toolchains"));
        fs::create_dir(dir.path().join("src-tauri")).unwrap();
        fs::write(dir.path().join("src-tauri/tauri.conf.json"), "{}").unwrap();
        fs::write(dir.path().join("package.json"), "{}").unwrap();
        let built = dir.path().join("release/dev/app.exe");
        fs::create_dir_all(built.parent().unwrap()).unwrap();
        assert_eq!(install_dir(&built).unwrap(), dir.path().join(".toolchains"));
        assert!(!dir.path().join(".toolchains").exists());
    }

    #[test]
    fn incorrect_size_or_digest_fails_verification() {
        assert!(verify(&CPP, CPP.bytes - 1, Sha256::new()).is_err());
        assert!(verify(&CPP, CPP.bytes, Sha256::new()).is_err());
    }

    #[test]
    fn invalid_archive_is_not_published() {
        let dir = tempfile::tempdir().unwrap();
        let dest = dir.path().join(PYTHON.folder);
        let file = tempfile::tempfile_in(dir.path()).unwrap();
        assert!(unpack(&PYTHON, file, dir.path(), &dest).is_err());
        assert!(!dest.exists());
    }

    #[test]
    #[ignore = "downloads the Windows x64 Python distribution into a temporary directory"]
    fn download_and_verify_python() {
        let dir = tempfile::tempdir().unwrap();
        tauri::async_runtime::block_on(install(&PYTHON, dir.path().to_owned())).unwrap();
        assert!(PYTHON.local(dir.path()).is_some());
    }
}
