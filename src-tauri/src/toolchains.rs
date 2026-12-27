use crate::{io_error, Result};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    io::Write,
    path::{Path, PathBuf},
    process::Command,
    sync::{LazyLock, Mutex},
    time::Duration,
};

// Only the embedded catalog can specify URLs, archive names and checksums.
#[derive(serde::Deserialize)]
struct Package {
    language: String,
    version: String,
    url: String,
    sha256: String,
    bytes: u64,
    folder: String,
    program: String,
    os: String,
    arch: String,
}

static PACKAGES: LazyLock<Vec<Package>> = LazyLock::new(|| {
    let catalog: Vec<Package> = serde_json::from_str(include_str!("../toolchains.json"))
        .expect("invalid toolchain catalog");
    catalog.into_iter().filter(|p| p.os == std::env::consts::OS && p.arch == std::env::consts::ARCH).collect()
});

fn install_dir(exe: &Path) -> Result<PathBuf> {
    let parent = exe.parent().ok_or("找不到應用程式目錄。")?;
    let project = parent.ancestors().find(|dir| {
        dir.join("src-tauri/tauri.conf.json").is_file() && dir.join("package.json").is_file()
    });
    // Keep portable installs outside the signed macOS application bundle.
    let bundle = parent.ancestors().find(|dir| dir.extension().is_some_and(|ext| ext == "app"));
    let base = project.or_else(|| bundle.and_then(Path::parent)).unwrap_or(parent);
    Ok(base.join(".toolchains"))
}

pub(crate) fn root() -> Result<PathBuf> {
    install_dir(&std::env::current_exe().map_err(io_error)?)
}

impl Package {
    fn bin(&self, home: &Path) -> PathBuf {
        match (self.os.as_str(), self.language.as_str()) {
            ("windows", "Python") => home.to_owned(),
            ("macos", "Java") => home.join("Contents/Home/bin"),
            _ => home.join("bin"),
        }
    }

    fn ready(&self, home: &Path) -> bool {
        let bin = self.bin(home);
        if !bin.join(format!("{}{}", self.program, std::env::consts::EXE_SUFFIX)).is_file() {
            return false;
        }
        match self.language.as_str() {
            "Java" => bin.join(format!("java{}", std::env::consts::EXE_SUFFIX)).is_file()
                && bin.parent().unwrap().join("lib/modules").is_file(),
            "Python" if cfg!(windows) => {
                let v = self.version.split_whitespace().last().unwrap_or_default();
                let digits = v.split('.').take(2).collect::<String>();
                bin.join(format!("python{digits}.zip")).is_file()
            }
            "C++" if self.program == "g++" => home.join("include/c++").is_dir(),
            _ => true,
        }
    }

    fn local(&self, root: &Path) -> Option<PathBuf> {
        let home = root.join(&self.folder);
        self.ready(&home).then_some(home)
    }
}

fn selection_path(root: &Path, language: &str) -> PathBuf {
    root.join(match language {
        "C++" => "active-cpp",
        "Java" => "active-java",
        _ => "active-python",
    })
}

fn selected(root: &Path, language: &str) -> Option<&'static Package> {
    let key = fs::read_to_string(selection_path(root, language)).unwrap_or_default();
    let available = || PACKAGES.iter().filter(|p| p.language == language && p.local(root).is_some());
    available().find(|p| p.folder == key).or_else(|| available().next())
}

/// LLVM-MinGW ships clangd next to clang++. GCC distributions may not include it.
pub fn clangd(root: &Path) -> Option<PathBuf> {
    let active = selected(root, "C++");
    active.into_iter().chain(PACKAGES.iter().filter(|p| p.language == "C++"))
        .map(|p| p.bin(&root.join(&p.folder)).join(format!("clangd{}", std::env::consts::EXE_SUFFIX)))
        .find(|path| path.is_file())
}

// Absolute paths and child-only overrides isolate compilers without mutating the desktop environment.
pub fn command(language: &str, name: &str) -> Option<Command> {
    let root = root().ok()?;
    let package = selected(&root, language)?;
    let bin = package.bin(&root.join(&package.folder));
    let executable = if language == "Java" { name } else { &package.program };
    let mut cmd = Command::new(bin.join(format!("{executable}{}", std::env::consts::EXE_SUFFIX)));
    #[cfg(windows)]
    cmd.env("PATH", &bin);
    #[cfg(unix)]
    cmd.env("PATH", std::env::join_paths([bin.as_path(), Path::new("/usr/bin"), Path::new("/bin")]).ok()?);
    match language {
        "Java" => {
            cmd.env("JAVA_HOME", bin.parent()?);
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
    let mut groups = Vec::new();
    for language in ["C++", "Python", "Java"] {
        let current = selected(&root, language);
        let versions: Vec<_> = PACKAGES.iter().filter(|p| p.language == language).map(|p| {
            json!({"id": &p.folder, "version": &p.version, "bytes": p.bytes, "installed": p.local(&root).is_some(),
                "url":&p.url,"sha256":&p.sha256})
        }).collect();
        groups.push(json!({"language":language,"active":current.map(|p| &p.folder),"versions":versions}));
    }
    let active = ACTIVE.lock().unwrap().clone();
    Ok(json!({"root":root, "packages":groups, "active":active,
        "platform": format!("{} · {}",std::env::consts::OS,std::env::consts::ARCH)}))
}

fn progress(stage: &'static str, received: u64) {
    if let Some(active) = ACTIVE.lock().unwrap().as_mut() {
        active.stage = stage;
        active.received = received;
    }
}

fn verify(package: &Package, bytes: u64, digest: Sha256) -> Result<()> {
    if bytes != package.bytes || format!("{:x}", digest.finalize()) != package.sha256 {
        return Err("下載檔案長度或 SHA-256 不符，已中止安裝。".into());
    }
    Ok(())
}

// Ask Windows Attachment Services to apply the user's Internet download policy.
// Only the archive is submitted for inspection. Nothing from it is executed.
#[cfg(windows)]
fn inspect_download(path: &Path, source: &str) -> Result<()> {
    use windows::{core::HSTRING, Win32::{System::Com::*, UI::Shell::{AttachmentServices, IAttachmentExecute}}};
    fn inspect(path: &Path, source: &str) -> windows::core::Result<()> {
        // A dedicated worker thread owns this COM apartment and all its COM references.
        unsafe {
            CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
            let result = (|| {
                let service: IAttachmentExecute = CoCreateInstance(&AttachmentServices, None, CLSCTX_INPROC_SERVER)?;
                service.SetLocalPath(&HSTRING::from(path.as_os_str()))?;
                service.SetSource(&HSTRING::from(source))?;
                service.Save()
            })();
            CoUninitialize();
            result
        }
    }
    std::thread::scope(|scope| scope.spawn(|| inspect(path, source)).join())
        .map_err(|_| "Windows 附件檢查無法完成。")?
        .map_err(|e| format!("Windows 無法核准這份下載，請檢查防毒通知。{e}"))
}

async fn download(package: &Package, path: &Path) -> Result<()> {
    let mut file = File::create_new(path).map_err(io_error)?;
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(20))
        .timeout(Duration::from_secs(900))
        .user_agent("Quantum-Algorithm-Desktop")
        .https_only(true)
        .build().map_err(|e| e.to_string())?;
    let mut response = client.get(&package.url).send().await
        .and_then(|r| r.error_for_status())
        .map_err(|e| format!("無法下載 {}：{e}", package.version))?;
    let mut received = 0;
    let mut digest = Sha256::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "下載中斷，請重試。")? {
        received += chunk.len() as u64;
        if received > package.bytes { return Err("下載檔案超出預期大小。".into()); }
        file.write_all(&chunk).map_err(io_error)?;
        digest.update(&chunk);
        progress("下載中", received);
    }
    verify(package, received, digest)
}
fn unpack(package: &Package, mut file: File, temp: &Path, dest: &Path) -> Result<()> {
    use std::io::Seek;
    let mut digest = Sha256::new();
    let bytes = std::io::copy(&mut file, &mut digest).map_err(io_error)?;
    verify(package, bytes, digest)?;
    file.rewind().map_err(io_error)?;
    let extracted = temp.join("files");
    if package.url.ends_with(".zip") {
        let mut archive = zip::ZipArchive::new(file).map_err(|e| format!("無法讀取 ZIP：{e}"))?;
        archive.extract(&extracted).map_err(|e| format!("無法解壓縮：{e}"))?;
    } else {
        #[cfg(unix)]
        tar::Archive::new(flate2::read::GzDecoder::new(file)).unpack(&extracted).map_err(io_error)?;
        #[cfg(not(unix))]
        return Err("這個平台不支援此封裝格式。".into());
    }
    let mut home = extracted;
    if !package.ready(&home) {
        let entries = fs::read_dir(&home).map_err(io_error)?;
        home = entries.flatten().map(|e| e.path()).find(|dir| dir.is_dir() && package.ready(dir))
            .ok_or_else(|| format!("{} 缺少必要檔案，請查看防毒紀錄與下載來源。", package.version))?;
    }
    fs::rename(home, dest).map_err(io_error)
}

async fn install(package: &'static Package, root: PathBuf) -> Result<()> {
    let dest = root.join(&package.folder);
    if !package.ready(&dest) {
        if dest.exists() {
            return Err(format!("工具鏈不完整，請檢查防毒紀錄與資料夾 {}", dest.display()));
        }
        fs::create_dir_all(&root).map_err(io_error)?;
        let temp = tempfile::tempdir_in(&root).map_err(io_error)?;
        let archive = temp.path().join(package.url.rsplit('/').next().unwrap());
        download(package, &archive).await?;
        progress("系統檢查與解壓縮", package.bytes);
        tauri::async_runtime::spawn_blocking(move || {
            #[cfg(windows)]
            inspect_download(&archive, &package.url)?;
            let file = File::open(&archive).map_err(io_error)?;
            unpack(package, file, temp.path(), &dest)
        }).await.map_err(|e| e.to_string())??;
    }
    crate::write_atomic(&selection_path(&root, &package.language), &package.folder)
}

#[tauri::command]
pub async fn install_toolchain(id: String) -> Result<()> {
    let package = PACKAGES.iter().find(|p| p.folder == id).ok_or("這個版本不支援目前平台。")?;
    let root = root()?;
    {
        let mut active = ACTIVE.lock().unwrap();
        if active.is_some() {
            return Err("另一個工具鏈正在安裝中。".into());
        }
        *active = Some(Progress { language: package.language.clone(), received: 0, stage:"準備中" });
    }
    let result = install(package, root).await;
    *ACTIVE.lock().unwrap() = None;
    result.map_err(|e| format!("{} 安裝失敗。{e} 若防毒軟體已隔離檔案，請先查看該次通知。", package.version))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_has_per_platform_versions_and_pinned_archives() {
        let all: Vec<Package> = serde_json::from_str(include_str!("../toolchains.json")).unwrap();
        for os in ["windows","macos","linux"] {
            for arch in ["x86_64","aarch64"] {
                for language in ["C++","Python","Java"] {
                    let packages: Vec<_> = all.iter().filter(|p| p.language == language && p.os == os && p.arch == arch).collect();
                    assert!(!packages.is_empty());
                    if language == "C++" && (os == "linux" || (os == "windows" && arch == "x86_64")) {
                        assert_eq!(packages[0].program, "g++");
                    }
                    for p in packages {
                        assert!(p.url.starts_with("https://"));
                        assert_eq!(p.url.ends_with(".zip"), os == "windows");
                        assert_eq!(p.sha256.len(),64);
                        assert!(p.bytes > 0 && !p.folder.contains(['/', '\\']));
                    }
                }
            }
        }
    }

    #[test]
    fn portable_and_dev_directories() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join(".toolchains");
        assert_eq!(install_dir(&dir.path().join("app.exe")).unwrap(), target);
        assert_eq!(install_dir(&dir.path().join("Test.app/Contents/MacOS/app")).unwrap(), target);
        fs::create_dir(dir.path().join("src-tauri")).unwrap();
        fs::write(dir.path().join("src-tauri/tauri.conf.json"), "{}").unwrap();
        fs::write(dir.path().join("package.json"), "{}").unwrap();
        assert_eq!(install_dir(&dir.path().join("release/dev/app.exe")).unwrap(), target);
        assert!(!target.exists());
    }

    #[test]
    fn invalid_archive_is_not_published() {
        let p = &PACKAGES[0];
        assert!(verify(p, p.bytes, Sha256::new()).is_err());
        let dir = tempfile::tempdir().unwrap();
        let dest = dir.path().join(&p.folder);
        let file = tempfile::tempfile_in(dir.path()).unwrap();
        assert!(unpack(p, file, dir.path(), &dest).is_err());
        assert!(!dest.exists());
    }

    #[test]
    #[ignore = "downloads Python into a temporary directory"]
    fn download_and_verify_python() {
        let dir = tempfile::tempdir().unwrap();
        let p = PACKAGES.iter().find(|p| p.language == "Python").unwrap();
        tauri::async_runtime::block_on(install(p, dir.path().to_owned())).unwrap();
        assert_eq!(selected(dir.path(), "Python").unwrap().folder, p.folder);
    }
}
