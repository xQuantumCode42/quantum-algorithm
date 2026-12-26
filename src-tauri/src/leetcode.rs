use crate::{external, history, write_atomic, App, Problem, Result};
use serde_json::{json,Value};
use std::{collections::HashSet,fs, path::Path, time::Duration};
use tauri::{Manager, State};

const CATALOG: &str = "leetcode-catalog.json";
const GRAPHQL: &str = "https://leetcode.com/graphql";
const LIST: &str = "https://leetcode.com/api/problems/all/";

pub fn load(dir: &Path) -> Vec<Problem> {
    fs::read(dir.join(CATALOG)).ok().and_then(|bytes|serde_json::from_slice(&bytes).ok()).unwrap_or_default()
}

fn question(app: &App, row: &Value) -> Option<Problem> {
    if row["paidOnly"] == true { return None; }
    let slug = row["titleSlug"].as_str()?;
    let url = format!("https://leetcode.com/problems/{slug}/");
    let (id, _, url) = crate::problem_link(&url)?;
    let level = match row["difficulty"].as_str()?.to_uppercase().as_str() {
        "EASY" => 2, "MEDIUM" => 5, "HARD" => 8, _ => return None,
    };
    let tags: Vec<_> = app.catalog.topics.iter()
        .filter(|(_, topic)| row["topicTags"].as_array().is_some_and(|list| list.iter().any(|t| t["slug"] == topic.slug)))
        .map(|(key,_)| key.clone()).collect();
    let topic = tags.first().cloned().unwrap_or_else(|| "unclassified".into());
    Some(Problem {
        id, platform: "lc".into(), title: row["title"].as_str()?.into(), topic, level, tags,
        url, rating: None, focus:"implementation".into(), hint: String::new(),
    })
}

pub async fn graphql(app: &App, host: &str, query: &str, vars: Value) -> Result<Value> {
    let endpoint = if host.ends_with(".cn") { "https://leetcode.cn/graphql/" } else { GRAPHQL };
    let request = app.http.get(endpoint).query(&[("query",query),("variables",&vars.to_string())]);
    let response = external(request).await?;
    if response["data"].is_null() {
        return Err("LeetCode 未提供可用的題目資料。".into());
    }
    Ok(response["data"].clone())
}

pub async fn refresh(app: &App) -> Result<usize> {
    let mut offset = 0;
    let mut seen = HashSet::new();
    let mut items = Vec::new();
    // The public question list caps a page at 100 rows. Request four contiguous pages
    // together and validate every page before publishing a new snapshot.
    loop {
        let pages: Vec<_> = (0..4).map(|i| {
            let skip = offset + i * 100;
            format!("p{i}:problemsetQuestionListV2(limit:100,skip:{skip}){{totalLength questions{{title titleSlug difficulty topicTags{{slug}} paidOnly}}}}")
        }).collect();
        let response = graphql(app, "leetcode.com", &format!("query {{ {} }}",pages.join(" ")), json!({})).await?;
        for i in 0..4 {
            let list = &response[format!("p{i}")];
            let total = list["totalLength"].as_u64().ok_or("LeetCode 沒有提供題庫總數。")? as usize;
            let rows = list["questions"].as_array().ok_or("LeetCode 沒有提供題庫。")?;
            if total > 15000 || total == 0 || rows.len() != 100.min(total.saturating_sub(offset)) {
                return Err("LeetCode 題庫分頁不完整，請重試。".into());
            }
            for row in rows {
                let slug = row["titleSlug"].as_str().ok_or("LeetCode 缺少題目網址。")?;
                if !seen.insert(slug.to_string()) { return Err("LeetCode 題庫分頁重複，請重試。".into()); }
                if let Some(p) = question(app,row) { items.push(p); }
            }
            offset += rows.len();
            if offset == total { break; }
        }
        if response["p0"]["totalLength"].as_u64() == Some(offset as u64) { break; }
    }
    if items.is_empty() { return Err("LeetCode 題庫沒有可用題目。".into()); }
    let count = items.len();
    let _io = app.history_io.lock().unwrap();
    write_atomic(&app.dir.join(CATALOG), &serde_json::to_string(&items).map_err(|e|e.to_string())?)?;
    let mut remote = app.remote.lock().unwrap();
    remote.retain(|p| p.platform != "lc");
    remote.extend(items);
    Ok(count)
}

#[tauri::command]
pub async fn refresh_catalog(app: State<'_, App>, handle: tauri::AppHandle, platform: String) -> Result<Vec<String>> {
    let mut failures = Vec::new();
    match platform.as_str() {
        "lc" => { if let Err(e) = refresh(&app).await { failures.push(format!("LeetCode：{e}")); } }
        "cf" => { if let Err(e) = crate::judges::sync_cf(&app).await { failures.push(format!("Codeforces：{e}")); } }
        "all" => {
            let shared = handle.clone();
            let request = tauri::async_runtime::spawn(async move { crate::judges::sync_cf(&shared.state::<App>()).await });
            let lc = refresh(&app).await;
            let cf = request.await.map_err(|e|e.to_string())?;
            if let Err(e) = cf { failures.push(format!("Codeforces：{e}")); }
            if let Err(e) = lc { failures.push(format!("LeetCode：{e}")); }
        }
        _ => return Err("不支援的平台".into()),
    }
    Ok(failures)
}

// This login window has its own label, no access to the main window's Tauri commands,
// and shares the application's persistent first-party WebView profile.
fn login_window(app: &tauri::AppHandle) -> Result<tauri::WebviewWindow> {
    if let Some(existing) = app.get_webview_window("leetcode-account") {
        existing.set_focus().map_err(|e| e.to_string())?;
        return Ok(existing);
    }
    let login = "https://leetcode.com/accounts/login/?next=/problemset/".parse().unwrap();
    tauri::WebviewWindowBuilder::new(app,"leetcode-account",tauri::WebviewUrl::External(login))
        .title("LeetCode · 登入完成後將自動同步")
        .inner_size(880.,750.)
        .build().map_err(|e|e.to_string())
}

#[tauri::command]
pub async fn leetcode_login(window: tauri::AppHandle) -> Result<()> {
    login_window(&window).map(|_| ())
}

async fn snapshot(webview: &tauri::WebviewWindow) -> Result<Option<Value>> {
    let url = reqwest::Url::parse(LIST).unwrap();
    let cookies = webview.cookies_for_url(url.clone()).map_err(|_| "無法確認 LeetCode 登入狀態。")?;
    let Some(session) = cookies.iter().find(|c| c.name()=="LEETCODE_SESSION") else {return Ok(None)};
    // Only the LeetCode origin receives its session, never persist it in settings or logs.
    let client = reqwest::Client::builder().timeout(Duration::from_secs(35))
        .redirect(reqwest::redirect::Policy::none()).build().map_err(|e|e.to_string())?;
    let response = client.get(url).header(reqwest::header::COOKIE,format!("LEETCODE_SESSION={}",session.value()))
        .send().await.map_err(|_| "LeetCode 題單連線失敗。")?;
    if response.status().as_u16()==401 {return Ok(None);}
    if !response.status().is_success() {return Err(format!("LeetCode 題單回傳 HTTP {}，請確認登入狀態。",response.status().as_u16()));}
    let data: Value = response.json().await.map_err(|_| "無法讀取 LeetCode 題單資料。")?;
    if data["user_name"].as_str().is_none_or(str::is_empty) {return Ok(None);}
    Ok(Some(data))
}

#[tauri::command]
pub async fn sync_leetcode(app: State<'_, App>, window: tauri::WebviewWindow, handle: String) -> Result<usize> {
    if !crate::judges::identifier(&handle) || !app.settings.lock().unwrap().lc.eq_ignore_ascii_case(&handle) {
        return Err("請先儲存 LeetCode 使用者名稱。".into());
    }
    let data = if let Some(value) = snapshot(&window).await? {
        value
    } else {
        let login = login_window(window.app_handle())?;
        let mut snapshot_data = None;
        for _ in 0..120 {
            tokio::time::sleep(Duration::from_secs(2)).await;
            if window.app_handle().get_webview_window("leetcode-account").is_none() {
                return Err("已取消登入，原本的完成紀錄已保留。".into());
            }
            if let Some(value) = snapshot(&login).await? {
                snapshot_data = Some(value);
                break;
            }
        }
        let _ = login.close();
        snapshot_data.ok_or("等待 LeetCode 登入逾時，請重試。")?
    };
    let ids = history::leetcode_snapshot(&data, &handle)?;
    history::save_solved_problems(&app, "lc", &handle, ids)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Settings;

    #[test]
    #[ignore="requires live public catalog and question data"]
    fn read_catalog_and_two_sum() {
        let temp=tempfile::tempdir().unwrap();
        let mut app = App {
            dir: temp.path().to_owned(),
            settings: Default::default(),
            catalog: serde_json::from_str(include_str!("../catalog.json")).unwrap(),
            history_io: Default::default(),
            chatgpt: Default::default(),
            chatgpt_restore_attempted: Default::default(),
            remote: Default::default(),
            added: Default::default(),
            http: reqwest::Client::builder().timeout(Duration::from_secs(40)).build().unwrap(),
        };
        tauri::async_runtime::block_on(async {
            app.catalog.topics = serde_json::from_str(include_str!("../topics.json")).unwrap();
            let total = refresh(&app).await.unwrap();
            assert!(total>100);
            let problem = app.problem("lc:two-sum").unwrap();
            let info = crate::practice::leetcode_content(&app,&problem).await.unwrap();
            assert!(info["statement"].as_str().unwrap().contains("target"));
            assert_eq!(info["signature"]["name"], "twoSum");
            assert_eq!(info["cases"][0]["expected"], "[0,1]", "{:?}",info["cases"]);
            assert!(info["cases"][0]["input"].as_str().unwrap().contains("2,7,11,15"));
            for level in [2,5,8] {
                let picks = crate::recommend_from_catalog(&app,json!({"topic":"random","platform":"lc","language":"Java","level":level,"auto":false})).await.unwrap();
                let candidates = picks["items"].as_array().unwrap();
                assert!(!candidates.is_empty());
                assert!(candidates.iter().all(|row| row["platform"]=="lc" && row["level"]==level));
            }
            println!("LeetCode: {total} free problems; two-sum inputs validated");
        });
    }
    #[test]
    #[ignore = "requires public Codeforces problem set API"]
    fn live_rating_selection() {
        let temp = tempfile::tempdir().unwrap();
        let mut app = App {
            dir: temp.path().to_owned(),
            settings: Default::default(),
            catalog: serde_json::from_str(include_str!("../catalog.json")).unwrap(),
            history_io: Default::default(),
            chatgpt: Default::default(),
            chatgpt_restore_attempted: Default::default(),
            remote: Default::default(),
            added: Default::default(),
            http: reqwest::Client::builder().timeout(Duration::from_secs(40)).build().unwrap(),
        };
        app.catalog.topics = serde_json::from_str(include_str!("../topics.json")).unwrap();
        tauri::async_runtime::block_on(async {
            let n = crate::judges::sync_cf(&app).await.unwrap();
            let ids: Vec<_> = app.remote.lock().unwrap().iter()
                .filter(|p| p.rating == Some(2000)).take(12).map(|p| p.id.clone()).collect();
            let mut config = Settings::default();
            config.cf = "fixture".into();
            config.solved_problems.insert("cf:fixture".into(), ids.iter().cloned().collect());
            let passed = history::solved(&config, "cf");
            *app.settings.lock().unwrap() = config.clone();
            let options = json!({"topic":"random","platform":"cf","language":"Python3","level":2000,"auto":false});
            let rows = app.remote.lock().unwrap().iter().filter(|p| p.rating==Some(2000) && !passed.is_some_and(|all|all.contains(&p.id))).count();
            assert!(rows>20);
            for _ in 0..24 {
                let picks = crate::recommend_from_catalog(&app,options.clone()).await.unwrap();
                assert_eq!(picks["eligible"],rows);
                assert!(picks["items"].as_array().unwrap().iter().all(|p| !ids.contains(&p["id"].as_str().unwrap().to_owned())));
                let items = picks["items"].as_array().unwrap();
                assert!(!items.is_empty());
                assert!(items.iter().all(|p|p["platform"]=="cf" && p["rating"]==2000));
            }
            println!("CF rated: {n}; 2000: {rows}; 24 exact recommendations");
        });
    }
}
