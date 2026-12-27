use super::{
    external, fail, io_error, judges, parse_note, write_atomic, App, Result, Settings, LANGUAGES,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, BTreeSet, HashSet},
    fs,
    io::Write,
    path::{Path, PathBuf},
    time::Duration,
};
use tauri::State;

const FORMAT: &str = "quantum-algorithm-backup";
const VERSION: u32 = 2;

#[derive(Clone, Deserialize)]
struct LegacySubmission {
    problem: String,
    verdict: Option<String>,
}

pub(crate) type SolvedProblems = BTreeSet<String>;
pub(crate) type Accounts = BTreeMap<String, SolvedProblems>;

#[derive(Clone, Default, Deserialize)]
#[serde(default)]
pub(crate) struct LegacyHistory {
    cf_solved: SolvedProblems,
    submissions: BTreeMap<String, BTreeMap<String, LegacySubmission>>,
}

impl LegacyHistory {
    pub(crate) fn migrate(&mut self, cf: &str, solved_problems: &mut Accounts) -> bool {
        let old = std::mem::take(self);
        let migrated = !old.cf_solved.is_empty() || !old.submissions.is_empty();
        if !old.cf_solved.is_empty() {
            solved_problems
                .entry(account("cf", cf))
                .or_default()
                .extend(old.cf_solved);
        }
        for (key, submissions) in old.submissions {
            solved_problems.entry(key).or_default().extend(
                submissions
                    .into_values()
                    .filter(|row| row.verdict.as_deref() == Some("Accepted"))
                    .map(|row| row.problem),
            );
        }
        migrated
    }
}

fn account(platform: &str, handle: &str) -> String {
    format!("{platform}:{}", handle.to_ascii_lowercase())
}

pub(crate) fn solved<'a>(settings: &'a Settings, platform: &str) -> Option<&'a SolvedProblems> {
    let handle = if platform == "cf" {
        &settings.cf
    } else {
        &settings.lc
    };
    settings.solved_problems.get(&account(platform, handle))
}

fn codeforces_problem(row: &Value) -> Option<String> {
    if row["verdict"] != "OK" {
        return None;
    }
    let problem = &row["problem"];
    let index = problem["index"]
        .as_str()
        .filter(|s| judges::identifier(s))?;
    let contest = problem["contestId"]
        .as_u64()
        .or_else(|| row["contestId"].as_u64());
    let set = match contest {
        Some(contest) => contest.to_string(),
        None => problem["problemsetName"]
            .as_str()
            .filter(|s| judges::identifier(s))?
            .into(),
    };
    Some(format!("cf:{set}/{index}"))
}

async fn fetch_codeforces(app: &App, handle: &str) -> Result<SolvedProblems> {
    const PAGE_SIZE: usize = 500;
    let mut problems = SolvedProblems::new();
    let mut from = 1;
    let mut previous_oldest = u64::MAX;
    loop {
        let response = external(
            app.http
                .get("https://codeforces.com/api/user.status")
                .query(&[
                    ("handle", handle),
                    ("from", &from.to_string()),
                    ("count", &PAGE_SIZE.to_string()),
                ]),
        )
        .await?;
        let page = response["result"]
            .as_array()
            .filter(|_| response["status"] == "OK")
            .ok_or("Codeforces 無法讀取這個帳號。")?;
        if page.is_empty() {
            return Ok(problems);
        }
        let oldest = page
            .last()
            .and_then(|row| row["id"].as_u64())
            .ok_or("Codeforces 回傳的分頁資料不完整。")?;
        problems.extend(page.iter().filter_map(codeforces_problem));
        if oldest >= previous_oldest {
            return fail("Codeforces 分頁沒有向前推進，請稍後再試。");
        }
        if page.len() < PAGE_SIZE {
            return Ok(problems);
        }
        previous_oldest = oldest;
        from += page.len();
        tokio::time::sleep(Duration::from_millis(2100)).await;
    }
}

fn leetcode_problem(slug: &str) -> Option<String> {
    if slug.is_empty()
        || slug.len() > 150
        || !slug.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
    {
        return None;
    }
    Some(format!("lc:{}", slug.to_ascii_lowercase()))
}

async fn fetch_leetcode(app: &App, handle: &str) -> Result<SolvedProblems> {
    let query = "query ($username: String!) { matchedUser(username: $username) { username } recentAcSubmissionList(username: $username, limit: 20) { titleSlug } }";
    let variables = json!({ "username": handle }).to_string();
    let response = external(
        app.http
            .get("https://leetcode.com/graphql")
            .query(&[("query", query), ("variables", variables.as_str())]),
    )
    .await?;
    if response["data"]["matchedUser"]["username"]
        .as_str()
        .is_none()
    {
        return fail("LeetCode 無法讀取這個公開帳號。");
    }
    let recent = response["data"]["recentAcSubmissionList"]
        .as_array()
        .ok_or("LeetCode 無法提供近期公開已完成題目。")?;
    recent
        .iter()
        .map(|row| {
            row["titleSlug"]
                .as_str()
                .and_then(leetcode_problem)
                .ok_or_else(|| "LeetCode 題目識別碼格式不符。".into())
        })
        .collect()
}

#[tauri::command]
pub(crate) async fn import_platform(app: State<'_, App>, platform: String) -> Result<usize> {
    let handle = {
        let settings = app.settings.lock().unwrap();
        let handle = match platform.as_str() {
            "cf" => &settings.cf,
            "lc" => &settings.lc,
            _ => return fail("不支援的平台。"),
        };
        if !judges::identifier(handle) {
            return fail("請先儲存有效的平台使用者名稱。");
        }
        handle.clone()
    };
    let problems = if platform == "cf" {
        fetch_codeforces(&app, &handle).await?
    } else {
        fetch_leetcode(&app, &handle).await?
    };
    save_solved_problems(&app, &platform, &handle, problems)
}

fn parse_leetcode_list(list: &str) -> Result<SolvedProblems> {
    list.split_whitespace()
        .map(|entry| {
            let slug = entry.strip_prefix("lc:").unwrap_or(entry);
            let problem = if let Ok(url) = reqwest::Url::parse(entry) {
                if url.scheme() == "https"
                    && matches!(url.host_str(), Some("leetcode.com" | "www.leetcode.com"))
                {
                    url.path()
                        .strip_prefix("/problems/")
                        .and_then(|path| path.split('/').next())
                        .and_then(leetcode_problem)
                } else {
                    leetcode_problem(slug)
                }
            } else {
                leetcode_problem(slug)
            };
            problem.ok_or_else(|| {
                format!(
                    "無法辨識 LeetCode 題目：{}",
                    entry.chars().take(100).collect::<String>()
                )
            })
        })
        .collect()
}

#[tauri::command]
pub(crate) fn import_leetcode_list(app: State<App>, list: String) -> Result<usize> {
    let handle = app.settings.lock().unwrap().lc.clone();
    if !judges::identifier(&handle) {
        return fail("請先儲存有效的 LeetCode 使用者名稱。");
    }
    let problems = parse_leetcode_list(&list)?;
    if problems.is_empty() {
        return fail("請貼上至少一道已完成的 LeetCode 題目。");
    }
    save_solved_problems(&app, "lc", &handle, problems)
}

pub(crate) fn leetcode_snapshot(data: &Value, handle: &str) -> Result<SolvedProblems> {
    let rows = data["stat_status_pairs"]
        .as_array()
        .ok_or("這份資料沒有 LeetCode 題目的完成狀態。")?;
    let username = data["user_name"]
        .as_str()
        .filter(|name| !name.is_empty())
        .ok_or("檔案沒有登入帳號的題目狀態。請登入 LeetCode 後重新儲存題目資料。")?;
    if !username.eq_ignore_ascii_case(handle) {
        return fail("檔案的 LeetCode 帳號與 App 中儲存的使用者名稱不同。");
    }
    let problems: SolvedProblems = rows
        .iter()
        .filter(|row| row["status"] == "ac")
        .map(|row| {
            row["stat"]["question__title_slug"]
                .as_str()
                .and_then(leetcode_problem)
                .ok_or("LeetCode 題目資料中有已完成的題目缺少有效識別碼。")
        })
        .collect::<std::result::Result<_, _>>()?;
    match data["num_solved"].as_u64() {
        Some(count) if count == problems.len() as u64 => Ok(problems),
        Some(count) => Err(format!(
            "檔案列出 {} 道已完成題，但 LeetCode 標示有 {count} 道。請重新儲存完整的題目資料。",
            problems.len()
        )),
        None => fail("檔案缺少 LeetCode 的已完成題數。"),
    }
}

fn decode_leetcode_snapshot(input: &str) -> Result<Value> {
    let input = input.trim_start_matches('\u{feff}').trim();
    if let Ok(data) = serde_json::from_str(input) {
        return Ok(data);
    }
    if input.starts_with('<') {
        let document = dom_query::Document::from(input);
        for node in document
            .select("pre, textarea, script[type='application/json'], body")
            .iter()
        {
            if let Ok(data) = serde_json::from_str::<Value>(node.text().trim()) {
                if data["stat_status_pairs"].is_array() {
                    return Ok(data);
                }
            }
        }
        return fail("這份 HTML 裡沒有 LeetCode 題單。請先在瀏覽器完成登入或驗證，再重新開啟題目資料，或貼上頁面顯示的 JSON。");
    }
    fail("無法讀取題單資料。請選取從 LeetCode 題目資料頁儲存的檔案，或貼上完整 JSON。")
}

#[tauri::command]
pub(crate) fn import_leetcode_snapshot(
    app: State<App>,
    path: Option<PathBuf>,
    text: Option<String>,
) -> Result<usize> {
    let handle = app.settings.lock().unwrap().lc.clone();
    if !judges::identifier(&handle) {
        return fail("請先在設定儲存 LeetCode 使用者名稱。");
    }
    let input = match (path, text) {
        (Some(path), None) => fs::read_to_string(path).map_err(io_error)?,
        (None, Some(text)) => text,
        _ => return fail("請選取一個題單檔案，或貼上題單 JSON。"),
    };
    let data = decode_leetcode_snapshot(&input)?;
    let problems = leetcode_snapshot(&data, &handle)?;
    save_solved_problems(&app, "lc", &handle, problems)
}

pub(crate) fn save_solved_problems(
    app: &App,
    platform: &str,
    handle: &str,
    problems: SolvedProblems,
) -> Result<usize> {
    let mut settings = app.settings.lock().unwrap();
    let current = if platform == "cf" {
        &settings.cf
    } else {
        &settings.lc
    };
    if !current.eq_ignore_ascii_case(handle) {
        return fail("帳號已更換，請重新匯入。");
    }
    let mut next = settings.clone();
    let saved = next
        .solved_problems
        .entry(account(platform, handle))
        .or_default();
    let updated = problems.difference(saved).count();
    if updated == 0 {
        return Ok(0);
    }
    saved.extend(problems);
    app.persist(&next)?;
    *settings = next;
    Ok(updated)
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Preferences {
    topic: String,
    platform: String,
    language: String,
    level: u8,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    rating: Option<u16>,
    ai_pick: bool,
}

impl Preferences {
    fn validate(&self, app: &App) -> Result<()> {
        if (self.topic == "random" || app.catalog.topics.contains_key(&self.topic))
            && ["all", "lc", "cf"].contains(&self.platform.as_str())
            && LANGUAGES.contains(&self.language.as_str())
            && (1..=9).contains(&self.level)
            && self.rating.is_none_or(|rating| (800..=3000).contains(&rating) && rating % 100 == 0)
        {
            return Ok(());
        }
        fail("備份的推薦偏好格式不符。")
    }
}

#[derive(Deserialize, Serialize)]
struct Backup {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    workspace_settings: Option<BTreeMap<String, String>>,
    #[serde(default)]
    linked_problems: Vec<super::Problem>,
    format: String,
    version: u32,
    preferences: Preferences,
    lc: String,
    cf: String,
    #[serde(default)]
    solved_problems: Accounts,
    #[serde(flatten, skip_serializing)]
    legacy_history: LegacyHistory,
    notes: BTreeMap<String, String>,
    codeforces_catalog: Vec<Value>,
}

fn note_filename(name: &str) -> bool {
    name.starts_with("qa-")
        && name.ends_with(".md")
        && !name
            .chars()
            .any(|ch| ch.is_control() || "<>:\"/\\|?*".contains(ch))
}

fn read_notes(dir: &Path) -> Result<BTreeMap<String, String>> {
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(BTreeMap::new()),
        Err(e) => return Err(io_error(e)),
    };
    let mut notes = BTreeMap::new();
    for entry in entries {
        let entry = entry.map_err(io_error)?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if !note_filename(&name) || !entry.file_type().map_err(io_error)?.is_file() {
            continue;
        }
        let content = fs::read_to_string(entry.path()).map_err(io_error)?;
        if parse_note(&content).is_some() {
            notes.insert(name, content);
        }
    }
    Ok(notes)
}

#[tauri::command]
pub(crate) fn export_backup(
    app: State<App>,
    path: PathBuf,
    preferences: Preferences,
    workspace_settings: Option<BTreeMap<String, String>>,
    expected_digest: Option<String>,
) -> Result<String> {
    preferences.validate(&app)?;
    let _history = app.history_io.lock().unwrap();
    let notes = read_notes(&app.notes_path())?;
    let codeforces_catalog = judges::read_cache(&app.dir)?;
    let settings = app.settings.lock().unwrap();
    let backup = Backup {
        workspace_settings,
        linked_problems: app.added.lock().unwrap().clone(),
        format: FORMAT.into(),
        version: VERSION,
        preferences,
        lc: settings.lc.clone(),
        cf: settings.cf.clone(),
        solved_problems: settings.solved_problems.clone(),
        legacy_history: LegacyHistory::default(),
        notes,
        codeforces_catalog,
    };
    let contents = serde_json::to_string_pretty(&backup).map_err(|e| e.to_string())?;
    if let Some(expected) = expected_digest {
        let bytes = fs::read(&path).map_err(io_error)?;
        if format!("{:x}", Sha256::digest(bytes)) != expected {
            return fail("雲端檔案已有更新。請先載入再上傳。");
        }
    }
    write_atomic(&path, &contents)?;
    Ok(format!("{:x}", Sha256::digest(contents.as_bytes())))
}

fn read_backup(app: &App, path: &Path) -> Result<(Backup, String)> {
    let bytes = fs::read(path).map_err(io_error)?;
    let document: Value = serde_json::from_slice(&bytes).map_err(|_| "這不是有效的 JSON 檔案。")?;
    if document["format"] != FORMAT || !matches!(document["version"].as_u64(), Some(1 | 2)) {
        return fail("這個檔案的驗算法備份格式或版本不受支援。");
    }
    let mut backup: Backup =
        serde_json::from_value(document).map_err(|_| "備份內容不完整或格式不符。")?;
    backup
        .legacy_history
        .migrate(&backup.cf, &mut backup.solved_problems);
    backup.preferences.validate(app)?;
    for p in &backup.linked_problems {
        if !super::problem_link(&p.url).is_some_and(|(id, platform, _)| id == p.id && platform == p.platform)
            || !app.catalog.topics.contains_key(&p.topic)
            || p.title.len() > 800 || p.id.len() > 150
        {
            return fail("備份包含無效的自訂題目。");
        }
    }
    if [&backup.lc, &backup.cf]
        .into_iter()
        .any(|handle| !handle.is_empty() && !judges::identifier(handle))
    {
        return fail("備份包含無效的平台使用者名稱。");
    }
    let mut filenames = HashSet::new();
    if backup.notes.iter().any(|(name, contents)| {
        !note_filename(name)
            || !filenames.insert(name.to_lowercase())
            || parse_note(contents).is_none()
    }) {
        return fail("備份包含無效的筆記。");
    }
    Ok((backup, format!("{:x}", Sha256::digest(bytes))))
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Summary {
    new_notes: usize,
    duplicate_notes: usize,
    conflicting_notes: usize,
    new_solved_problems: usize,
    duplicate_solved_problems: usize,
}

fn note_matches(path: &Path, contents: &str) -> Result<Option<bool>> {
    match path.symlink_metadata() {
        Ok(meta) if meta.is_file() => Ok(Some(
            fs::read(path).map_err(io_error)? == contents.as_bytes(),
        )),
        Ok(_) => Ok(Some(false)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(io_error(e)),
    }
}

fn plan_notes<'a>(
    dir: &Path,
    backup: &'a Backup,
    summary: &mut Summary,
) -> Result<Vec<(PathBuf, &'a str)>> {
    let mut writes = Vec::new();
    for (name, contents) in &backup.notes {
        let path = dir.join(name);
        match note_matches(&path, contents)? {
            None => {
                summary.new_notes += 1;
                writes.push((path, contents.as_str()));
            }
            Some(true) => summary.duplicate_notes += 1,
            Some(false) => {
                let mut hash = Sha256::new();
                hash.update(name.as_bytes());
                hash.update([0]);
                hash.update(contents.as_bytes());
                let path = dir.join(format!("qa-import-{:x}.md", hash.finalize()));
                match note_matches(&path, contents)? {
                    None => {
                        summary.conflicting_notes += 1;
                        writes.push((path, contents.as_str()));
                    }
                    Some(true) => summary.duplicate_notes += 1,
                    Some(false) => return fail("筆記衝突副本的檔名已被使用。"),
                }
            }
        }
    }
    Ok(writes)
}

fn merge_settings(settings: &Settings, backup: &Backup, summary: &mut Summary) -> Settings {
    let mut next = settings.clone();
    if next.lc.is_empty() {
        next.lc.clone_from(&backup.lc);
    }
    if next.cf.is_empty() {
        next.cf.clone_from(&backup.cf);
    }
    for (account, problems) in &backup.solved_problems {
        let local = next.solved_problems.entry(account.clone()).or_default();
        let added = problems.difference(local).count();
        summary.new_solved_problems += added;
        summary.duplicate_solved_problems += problems.len() - added;
        local.extend(problems.iter().cloned());
    }
    next
}

#[tauri::command]
pub(crate) fn preview_backup(app: State<App>, path: PathBuf) -> Result<Value> {
    let (backup, digest) = read_backup(&app, &path)?;
    let _history = app.history_io.lock().unwrap();
    let mut summary = Summary::default();
    plan_notes(&app.notes_path(), &backup, &mut summary)?;
    merge_settings(&app.settings.lock().unwrap(), &backup, &mut summary);
    Ok(json!({ "digest": digest, "summary": summary }))
}

#[tauri::command]
pub(crate) fn import_backup(app: State<App>, path: PathBuf, digest: String) -> Result<Value> {
    let (backup, current) = read_backup(&app, &path)?;
    if current != digest {
        return fail("備份檔已變更，請重新預覽。");
    }
    let _history = app.history_io.lock().unwrap();
    let dir = app.notes_path();
    let mut summary = Summary::default();
    let writes = plan_notes(&dir, &backup, &mut summary)?;
    let mut settings = app.settings.lock().unwrap();
    let next = merge_settings(&settings, &backup, &mut summary);
    if !backup.codeforces_catalog.is_empty() {
        judges::restore_cache(&app, &backup.codeforces_catalog)?;
    }
    if !writes.is_empty() {
        fs::create_dir_all(&dir).map_err(io_error)?;
        for (path, content) in writes {
            let mut file = tempfile::NamedTempFile::new_in(&dir).map_err(io_error)?;
            file.write_all(content.as_bytes()).map_err(io_error)?;
            file.persist_noclobber(path)
                .map_err(|e| io_error(e.error))?;
        }
    }
    if !backup.linked_problems.is_empty() {
        let mut added = app.added.lock().unwrap();
        let mut combined = added.clone();
        for problem in backup.linked_problems {
            if !combined.iter().any(|p| p.id == problem.id) { combined.push(problem); }
        }
        write_atomic(&app.dir.join("added-problems.json"), &serde_json::to_string(&combined).map_err(|e| e.to_string())?)?;
        *added = combined;
    }
    app.persist(&next)?;
    *settings = next;
    Ok(json!({ "summary": summary, "preferences": backup.preferences, "workspaceSettings": backup.workspace_settings }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture(dir: &Path) -> App {
        App {
            dir: dir.to_owned(),
            settings: std::sync::Mutex::new(Settings {
                cf: "MikeMirzayanov".into(),
                lc: "lee215".into(),
                ..Settings::default()
            }),
            catalog: serde_json::from_str(include_str!("../catalog.json")).unwrap(),
            history_io: Default::default(),
            chatgpt: Default::default(),
            chatgpt_restore_attempted: Default::default(),
            remote: Default::default(),
            added: Default::default(),
            http: reqwest::Client::builder().timeout(Duration::from_secs(40)).build().unwrap(),
        }
    }

    #[test]
    fn workspace_preferences_round_trip_and_older_backups_still_load() {
        let temp = tempfile::tempdir().unwrap();
        let app = fixture(temp.path());
        let mut data = backup();
        data.preferences.topic = "random".into();
        data.workspace_settings = Some(BTreeMap::from([("practice:appearance".into(), "{}".into())]));
        let path = temp.path().join("progress.json");
        fs::write(&path, serde_json::to_vec(&data).unwrap()).unwrap();
        let (restored, digest) = read_backup(&app, &path).unwrap();
        assert_eq!(digest.len(), 64);
        assert_eq!(restored.workspace_settings, data.workspace_settings);
        let mut previous = serde_json::to_value(data).unwrap();
        previous.as_object_mut().unwrap().remove("workspace_settings");
        previous.as_object_mut().unwrap().remove("linked_problems");
        fs::write(&path, previous.to_string()).unwrap();
        let (old, _) = read_backup(&app, &path).unwrap();
        assert!(old.workspace_settings.is_none());
        assert!(old.linked_problems.is_empty());
    }

    #[test]
    #[ignore = "requires public LeetCode and Codeforces API access"]
    fn live_platform_imports_persist_unique_problems() {
        let temp = tempfile::tempdir().unwrap();
        let app = fixture(temp.path());
        tauri::async_runtime::block_on(async {
            let cf = fetch_codeforces(&app, "MikeMirzayanov").await.unwrap();
            let lc = fetch_leetcode(&app, "lee215").await.unwrap();
            for (judge, handle, problems) in [("cf", "MikeMirzayanov", cf), ("lc", "lee215", lc)] {
                assert!(!problems.is_empty());
                assert!(problems.iter().all(|id| id.starts_with(&format!("{judge}:"))));
                let count = save_solved_problems(&app, judge, handle, problems.clone()).unwrap();
                assert_eq!(count, problems.len());
                assert_eq!(save_solved_problems(&app, judge, handle, problems.clone()).unwrap(), 0);
                let saved: Settings = serde_json::from_slice(&fs::read(temp.path().join(".quantum-settings.json")).unwrap()).unwrap();
                assert_eq!(solved(&saved, judge), Some(&problems));
                println!("{judge}: {count} unique solved problems, 0 duplicates added on re-import");
            }
        });
    }

    fn backup() -> Backup {
        Backup {
            workspace_settings: None,
            linked_problems: Vec::new(),
            format: FORMAT.into(),
            version: VERSION,
            preferences: Preferences {
                topic: "binary".into(),
                platform: "all".into(),
                language: "Python3".into(),
                level: 2,
                rating: None,
                ai_pick: false,
            },
            lc: "learner".into(),
            cf: "learner".into(),
            solved_problems: BTreeMap::from([
                (
                    "lc:learner".into(),
                    BTreeSet::from(["lc:binary-search".into()]),
                ),
                ("cf:learner".into(), BTreeSet::from(["cf:100/AA".into()])),
            ]),
            legacy_history: LegacyHistory::default(),
            notes: BTreeMap::new(),
            codeforces_catalog: Vec::new(),
        }
    }

    #[test]
    fn restores_platform_history_and_merges_repeated_imports() {
        let backup = backup();
        let mut summary = Summary::default();
        let settings = merge_settings(&Settings::default(), &backup, &mut summary);
        assert_eq!(summary.new_solved_problems, 2);
        assert!(solved(&settings, "lc")
            .unwrap()
            .contains("lc:binary-search"));
        assert!(solved(&settings, "cf").unwrap().contains("cf:100/AA"));

        let mut summary = Summary::default();
        let mut settings = merge_settings(&settings, &backup, &mut summary);
        assert_eq!(summary.new_solved_problems, 0);
        assert_eq!(summary.duplicate_solved_problems, 2);
        settings.lc = "other".into();
        assert!(solved(&settings, "lc").is_none());
    }

    #[test]
    fn legacy_records_migrate_to_unique_solved_problems_in_settings_and_backups() {
        let legacy_fields = json!({
            "lc": "learner",
            "cf": "Learner",
            "cf_solved": ["cf:100/AA"],
            "submissions": {"lc:learner": {
                "1": {"problem": "lc:binary-search", "title": "Binary Search", "verdict": "Accepted"},
                "2": {"problem": "lc:binary-search", "timestamp": 1, "verdict": "Accepted"},
                "3": {"problem": "lc:two-sum", "verdict": "WRONG_ANSWER"}
            }, "cf:learner": {"4": {"problem": "cf:100/AA", "verdict": "Accepted"}}}
        });
        let mut settings: Settings = serde_json::from_value(legacy_fields.clone()).unwrap();
        assert!(settings
            .legacy_history
            .migrate(&settings.cf, &mut settings.solved_problems));
        assert_eq!(settings.solved_problems, backup().solved_problems);
        let encoded = serde_json::to_value(&settings).unwrap();
        assert!(encoded.get("submissions").is_none());
        assert!(encoded.get("cf_solved").is_none());

        let mut v1 = serde_json::to_value(backup()).unwrap();
        let fields = v1.as_object_mut().unwrap();
        fields.remove("solved_problems");
        fields.extend(legacy_fields.as_object().unwrap().clone());
        fields.insert("version".into(), json!(1));
        let mut decoded: Backup = serde_json::from_value(v1).unwrap();
        decoded
            .legacy_history
            .migrate(&decoded.cf, &mut decoded.solved_problems);
        assert_eq!(decoded.solved_problems, settings.solved_problems);
        assert!(serde_json::to_value(decoded)
            .unwrap()
            .get("submissions")
            .is_none());
    }

    #[test]
    fn platform_sources_collapse_duplicate_solves_and_ignore_non_accepted_codeforces_rows() {
        let row = json!({"verdict": "OK", "problem": {"contestId": 100, "index": "A"}});
        let failed =
            json!({"verdict": "WRONG_ANSWER", "problem": {"contestId": 100, "index": "B"}});
        let solved: SolvedProblems = [row.clone(), failed, row]
            .iter()
            .filter_map(codeforces_problem)
            .collect();
        assert_eq!(solved, BTreeSet::from(["cf:100/A".into()]));
        let list = "Binary-Search\nhttps://leetcode.com/problems/binary-search/description/\nhttps://leetcode.com/problems/two-sum/?x=1";
        assert_eq!(
            parse_leetcode_list(list).unwrap(),
            BTreeSet::from(["lc:binary-search".into(), "lc:two-sum".into()])
        );
        assert!(parse_leetcode_list("https://other.test/problems/two-sum/").is_err());
    }

    #[test]
    fn leetcode_snapshot_imports_more_than_the_public_window_and_validates_account_and_count() {
        let mut rows: Vec<_> = (1..=50)
            .map(|id| {
                json!({
                    "status": "ac", "stat": {"question__title_slug": format!("example-{id}")}
                })
            })
            .collect();
        rows.push(rows[0].clone());
        rows.push(json!({"status": "notac", "stat": {"question__title_slug": "tried"}}));
        let mut snapshot =
            json!({"user_name": "Learner", "num_solved": 50, "stat_status_pairs": rows});
        let problems = leetcode_snapshot(&snapshot, "learner").unwrap();
        assert_eq!(problems.len(), 50);
        assert!(!problems.contains("lc:tried"));
        assert!(leetcode_snapshot(&snapshot, "different-account").is_err());
        snapshot["num_solved"] = json!(51);
        assert!(leetcode_snapshot(&snapshot, "learner").is_err());
        snapshot["user_name"] = json!("");
        assert!(leetcode_snapshot(&snapshot, "learner").is_err());
    }

    #[test]
    fn leetcode_snapshot_reads_browser_saved_html_and_rejects_pages_without_a_snapshot() {
        let raw = r#"{"user_name":"learner","num_solved":1,"stat_status_pairs":[{"status":"ac","stat":{"question__title_slug":"two-sum"}}]}"#;
        let html = format!(
            "<!doctype html><html><body><label>Pretty print</label><pre>{}</pre></body></html>",
            raw.replace('"', "&quot;")
        );
        let parsed = decode_leetcode_snapshot(&html).unwrap();
        assert_eq!(parsed, decode_leetcode_snapshot(raw).unwrap());
        assert_eq!(
            leetcode_snapshot(&parsed, "learner").unwrap(),
            BTreeSet::from(["lc:two-sum".into()])
        );
        assert!(decode_leetcode_snapshot("<html><body><h1>Sign in</h1></body></html>").is_err());
    }

    #[test]
    fn repeated_import_of_conflicting_markdown_reuses_copy() {
        let dir = tempfile::tempdir().unwrap();
        let mut backup = backup();
        let name = "qa-筆記 1.md";
        assert!(note_filename(name));
        assert!(!note_filename("qa-../escape.md"));
        backup.notes.insert(name.into(), "# Backup".into());
        fs::write(dir.path().join(name), "# Local").unwrap();
        let mut summary = Summary::default();
        let writes = plan_notes(dir.path(), &backup, &mut summary).unwrap();
        assert_eq!(summary.conflicting_notes, 1);
        assert_ne!(writes[0].0, dir.path().join(name));
        fs::write(&writes[0].0, writes[0].1).unwrap();

        let mut summary = Summary::default();
        assert!(plan_notes(dir.path(), &backup, &mut summary)
            .unwrap()
            .is_empty());
        assert_eq!(summary.duplicate_notes, 1);
        assert_eq!(
            fs::read_to_string(dir.path().join(name)).unwrap(),
            "# Local"
        );
    }
}
