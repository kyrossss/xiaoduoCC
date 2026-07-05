use crate::core::models::CoreError;
use std::path::Path;

const FEATURES_HEADER: &str = "[features]";
const IMAGE_GENERATION_KEY: &str = "image_generation";

#[derive(Debug, Clone, PartialEq)]
pub struct ImageGenerationFeatureState {
    pub value: Option<bool>,
    pub disabled: bool,
}

pub fn load_image_generation_feature(path: &Path) -> Result<ImageGenerationFeatureState, CoreError> {
    let text = load_config_text(path)?;
    let value = parse_image_generation_value(&text);
    Ok(ImageGenerationFeatureState {
        value,
        disabled: value == Some(false),
    })
}

pub fn ensure_image_generation_disabled(path: &Path) -> Result<bool, CoreError> {
    let original = load_config_text(path)?;
    let updated = set_image_generation_disabled(&original);
    if updated == original {
        return Ok(false);
    }
    save_config_text(path, &updated)?;
    Ok(true)
}

fn parse_image_generation_value(text: &str) -> Option<bool> {
    let lines: Vec<&str> = text.lines().collect();
    let (start, end) = find_features_section(&lines)?;
    lines[start + 1..end]
        .iter()
        .find_map(|line| parse_bool_assignment(line, IMAGE_GENERATION_KEY))
}

fn set_image_generation_disabled(text: &str) -> String {
    let mut lines: Vec<String> = text.lines().map(ToString::to_string).collect();
    let Some((start, end)) = find_features_section_str(&lines) else {
        if !lines.is_empty() && lines.last().is_some_and(|line| !line.trim().is_empty()) {
            lines.push(String::new());
        }
        lines.push(FEATURES_HEADER.to_string());
        lines.push(format!("{IMAGE_GENERATION_KEY} = false"));
        return normalize_lines(lines);
    };

    for line in &mut lines[start + 1..end] {
        if parse_bool_assignment(line, IMAGE_GENERATION_KEY).is_some() {
            let indent = line
                .chars()
                .take_while(|ch| ch.is_whitespace())
                .collect::<String>();
            *line = format!("{indent}{IMAGE_GENERATION_KEY} = false");
            return normalize_lines(lines);
        }
    }

    lines.insert(start + 1, format!("{IMAGE_GENERATION_KEY} = false"));
    normalize_lines(lines)
}

fn find_features_section(lines: &[&str]) -> Option<(usize, usize)> {
    let start = lines.iter().position(|line| is_section_header(line, "features"))?;
    let end = lines[start + 1..]
        .iter()
        .position(|line| is_any_section_header(line))
        .map(|offset| start + 1 + offset)
        .unwrap_or(lines.len());
    Some((start, end))
}

fn find_features_section_str(lines: &[String]) -> Option<(usize, usize)> {
    let start = lines.iter().position(|line| is_section_header(line, "features"))?;
    let end = lines[start + 1..]
        .iter()
        .position(|line| is_any_section_header(line))
        .map(|offset| start + 1 + offset)
        .unwrap_or(lines.len());
    Some((start, end))
}

fn parse_bool_assignment(line: &str, key: &str) -> Option<bool> {
    let trimmed = strip_toml_comment(line).trim();
    let (left, right) = trimmed.split_once('=')?;
    if left.trim() != key {
        return None;
    }
    match right.trim() {
        "true" => Some(true),
        "false" => Some(false),
        _ => None,
    }
}

fn is_section_header(line: &str, section: &str) -> bool {
    strip_toml_comment(line).trim() == format!("[{section}]")
}

fn is_any_section_header(line: &str) -> bool {
    let trimmed = strip_toml_comment(line).trim();
    trimmed.starts_with('[') && trimmed.ends_with(']')
}

fn strip_toml_comment(line: &str) -> &str {
    let mut in_quotes = false;
    let mut escaped = false;
    for (i, ch) in line.char_indices() {
        if escaped {
            escaped = false;
            continue;
        }
        if ch == '\\' {
            escaped = true;
            continue;
        }
        if ch == '"' {
            in_quotes = !in_quotes;
            continue;
        }
        if ch == '#' && !in_quotes {
            return &line[..i];
        }
    }
    line
}

fn normalize_lines(lines: Vec<String>) -> String {
    if lines.is_empty() {
        String::new()
    } else {
        format!("{}\n", lines.join("\n"))
    }
}

fn load_config_text(path: &Path) -> Result<String, CoreError> {
    if !path.exists() {
        return Ok(String::new());
    }
    Ok(std::fs::read_to_string(path)?)
}

fn save_config_text(path: &Path, text: &str) -> Result<(), CoreError> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, text.as_bytes())?;
    std::fs::rename(&tmp, path)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_config_path(test_name: &str) -> std::path::PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        std::env::temp_dir().join(format!(
            "xiaoduo-cc-features-{test_name}-{}-{nanos}.toml",
            std::process::id()
        ))
    }

    #[test]
    fn inserts_features_section_when_missing() {
        let updated = set_image_generation_disabled("model = \"gpt-5\"\n");
        assert!(updated.contains("[features]\nimage_generation = false\n"));
        assert_eq!(parse_image_generation_value(&updated), Some(false));
    }

    #[test]
    fn flips_existing_true_value() {
        let updated = set_image_generation_disabled(
            "[features]\nimage_generation = true\nweb_search = true\n",
        );
        assert!(updated.contains("image_generation = false"));
        assert!(updated.contains("web_search = true"));
        assert_eq!(parse_image_generation_value(&updated), Some(false));
    }

    #[test]
    fn preserves_following_sections() {
        let updated = set_image_generation_disabled("[features]\n\n[profiles.default]\nmodel = \"x\"\n");
        assert_eq!(
            updated,
            "[features]\nimage_generation = false\n\n[profiles.default]\nmodel = \"x\"\n"
        );
    }

    #[test]
    fn ensure_is_idempotent() {
        let path = temp_config_path("idempotent");
        std::fs::write(&path, "[features]\nimage_generation = false\n").unwrap();
        let changed = ensure_image_generation_disabled(&path).unwrap();
        assert!(!changed);
        let _ = std::fs::remove_file(path);
    }
}
