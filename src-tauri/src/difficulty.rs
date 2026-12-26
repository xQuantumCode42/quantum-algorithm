use crate::{history, Note, Problem, Settings};
use std::collections::HashSet;

pub fn difficulty(p: &Problem, cf: bool) -> u64 {
    if cf { p.rating.unwrap_or_default() } else { u64::from(p.level) }
}

pub fn suggested<'a>(
    problems: impl Iterator<Item = &'a Problem>, settings: &Settings, notes: &[(String, Note)], platform: &str,
) -> u64 {
    let cf = platform == "cf";
    let mut seen = HashSet::new();
    let mut recent = Vec::new();
    let mut levels = Vec::new();
    let mut known = std::collections::HashMap::new();
    for p in problems {
        if platform != "all" && p.platform != platform { continue; }
        let value = difficulty(p, cf);
        if value == 0 || known.insert(p.id.as_str(), value).is_some() { continue; }
        if history::solved(settings, &p.platform).is_some_and(|set| set.contains(&p.id)) {
            levels.push(value);
        }
    }
    for (_, note) in notes {
        if let Some(&value) = known.get(note.problem.as_str()) {
            if seen.insert(&note.problem) { recent.push((value, note.result.as_str())); }
        }
    }
    // Use an actual solved difficulty rather than converting stars to a contest rating.
    levels.sort_unstable();
    let step = if cf { 100 } else { 1 };
    let base = levels.get(levels.len() * 2 / 3).copied()
        .map(|n| n + step).or_else(|| recent.first().map(|r| r.0))
        .unwrap_or(if cf { 800 } else { 2 });
    let target = match recent.as_slice() {
        [(a, "solo"), (b, "solo"), ..] => base.max((*a).min(*b) + step),
        [(a, "stuck"), ..] => base.min(a.saturating_sub(step)),
        _ => base,
    };
    match platform {
        "cf" => target.clamp(800, 3000),
        // The public LeetCode feed has three official bands on our nine-star scale.
        "lc" => match target { 0..=3 => 2, 4..=6 => 5, _ => 8 },
        _ => target.clamp(1, 9),
    }
}

// Apply the target across all eligible topics before sampling a topic or asking the coach.
pub fn narrow(items: &mut Vec<Problem>, cf: bool, target: u64, auto: bool) {
    let distance = |p: &Problem| difficulty(p, cf).abs_diff(target);
    let best = if auto { items.iter().map(distance).min().unwrap_or(0) } else { 0 };
    items.retain(|p| distance(p) == best);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn problem(platform: &str, value: u64) -> Problem {
        Problem { id: format!("{platform}:{value}"), platform: platform.into(), title:"Example".into(),
            topic:"array".into(), level:if platform == "cf" { 5 } else { value as u8 },
            focus:"implementation".into(), hint:String::new(), url:String::new(),
            tags:vec![], rating:(platform == "cf").then_some(value) }
    }

    #[test]
    fn synced_histories_are_scoped_to_their_platform() {
        let mut config = Settings { cf:"demo".into(), lc:"demo".into(), ..Default::default() };
        let pool = [problem("cf",1200),problem("cf",1400),problem("cf",1800),problem("lc",5)];
        config.solved_problems.insert("cf:demo".into(), pool[..3].iter().map(|p|p.id.clone()).collect());
        config.solved_problems.insert("lc:demo".into(), [pool[3].id.clone()].into_iter().collect());
        assert_eq!(suggested(pool.iter(),&config,&[],"cf"),1900);
        assert_eq!(suggested(pool.iter(),&config,&[],"lc"),5);
        config.cf = "someone-else".into();
        assert_eq!(suggested(pool.iter(),&config,&[],"cf"),800);
    }

    #[test]
    fn manual_filters_never_substitute_a_different_difficulty() {
        for (platform, levels) in [("cf", vec![1400, 2000, 2100]), ("lc", vec![2, 3, 4])] {
            let mut pool: Vec<_> = levels.iter().map(|&n| problem(platform,n)).collect();
            narrow(&mut pool, platform=="cf", levels[1], false);
            assert_eq!(pool.len(),1);
            assert_eq!(difficulty(&pool[0], platform=="cf"),levels[1]);
            narrow(&mut pool, platform=="cf", levels[2], false);
            assert!(pool.is_empty());
        }
    }
}
