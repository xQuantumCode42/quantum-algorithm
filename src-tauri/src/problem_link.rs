pub(crate) fn problem_link(input: &str) -> Option<(String, &'static str, String)> {
    let url = reqwest::Url::parse(input.trim()).ok()?;
    if !matches!(url.scheme(), "https" | "http") { return None; }
    let parts: Vec<_> = url.path_segments()?.filter(|part| !part.is_empty()).collect();
    let host = url.host_str()?;
    if matches!(host, "leetcode.com" | "www.leetcode.com" | "leetcode.cn" | "www.leetcode.cn") {
        let ["problems", slug, ..] = parts.as_slice() else { return None; };
        if slug.is_empty() || !slug.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') { return None; }
        return Some((format!("lc:{slug}"), "lc", format!("https://{host}/problems/{slug}/")));
    }
    if !matches!(host, "codeforces.com" | "www.codeforces.com") { return None; }
    let (contest, index) = match parts.as_slice() {
        ["problemset", "problem", contest, index] | ["contest", contest, "problem", index] => (contest, index),
        _ => return None,
    };
    let contest = contest.parse::<u64>().ok()?;
    if !index.bytes().all(|b| b.is_ascii_alphanumeric()) { return None; }
    let index = index.to_ascii_uppercase();
    Some((format!("cf:{contest}/{index}"), "cf", format!("https://codeforces.com/problemset/problem/{contest}/{index}/")))
}
