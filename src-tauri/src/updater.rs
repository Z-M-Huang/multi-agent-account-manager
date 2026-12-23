// Modified by Z-M-Huang for the independent Diehao fork.
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::AppHandle;
#[cfg(desktop)]
use tauri::Emitter;
use url::Url;

const GITHUB_LATEST_API_URL: &str =
  "https://api.github.com/repos/Z-M-Huang/multi-agent-account-manager/releases/latest";
const RELEASES_PAGE_URL: &str =
  "https://github.com/Z-M-Huang/multi-agent-account-manager/releases";
const RAW_SERVER_URL: &str = match option_env!("DIEHAO_SERVER_URL") {
  Some(v) => v,
  None => "",
};

fn is_allowed_http_loopback(url: &Url) -> bool {
  url.scheme() == "http"
    && url
      .host_str()
      .is_some_and(|h| h.eq_ignore_ascii_case("127.0.0.1") || h.eq_ignore_ascii_case("localhost"))
}

fn server_thanks_url() -> Option<String> {
  let clean = RAW_SERVER_URL.trim().trim_end_matches('/');
  let parsed = Url::parse(clean).ok()?;
  if parsed.scheme() == "https" || is_allowed_http_loopback(&parsed) {
    Some(format!("{clean}/v1/thanks/latest"))
  } else {
    None
  }
}

static UPDATE_IN_FLIGHT: AtomicBool = AtomicBool::new(false);

struct UpdateLockGuard;

impl UpdateLockGuard {
  fn try_acquire() -> Result<Self, String> {
    if UPDATE_IN_FLIGHT
      .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
      .is_err()
    {
      return Err("已有更新任务正在进行中".to_string());
    }
    Ok(Self)
  }
}

impl Drop for UpdateLockGuard {
  fn drop(&mut self) {
    UPDATE_IN_FLIGHT.store(false, Ordering::SeqCst);
  }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
  pub current_version: String,
  pub latest_version: String,
  pub has_update: bool,
  pub release_notes: String,
  pub pub_date: Option<String>,
  pub download_url: Option<String>,
  pub sha256: Option<String>,
  pub filename: Option<String>,
  pub size: Option<u64>,
  pub release_page_url: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallUpdateRequest {
  pub version: String,
  pub download_url: String,
  pub sha256: Option<String>,
  pub filename: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallUpdateOutcome {
  pub status: String,
  pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgressEvent {
  pub stage: String,
  pub downloaded: u64,
  pub total: Option<u64>,
  pub percent: Option<u8>,
  pub message: String,
}

const REPOSITORY: &str = "Z-M-Huang/multi-agent-account-manager";
const ANDROID_ID: &str = "io.github.z_m_huang.diehao";
const TARGETS: [(&str, &str, &str, &str); 6] = [
  ("windows", "account-manager-windows-x64-setup.exe", crate::WINDOWS_ID, "unsigned"),
  ("macos", "account-manager-macos-universal.app.tar.gz", crate::FORK_ID, "adhoc"),
  ("dmg", "account-manager-macos-universal.dmg", crate::FORK_ID, "unsigned"),
  ("ios", "account-manager-ios-unsigned.ipa", crate::FORK_ID, "self-sign"),
  ("android", "account-manager-android-universal-release.apk", ANDROID_ID, "production"),
  ("extension", "account-manager-browser-extension.zip", "browser-extension", "unsigned"),
];

#[derive(Debug, Deserialize)]
struct GithubRelease {
  tag_name: String,
  html_url: String,
  body: Option<String>,
  published_at: Option<String>,
  draft: bool,
  prerelease: bool,
  #[serde(default)]
  immutable: bool,
  assets: Vec<GithubAsset>,
}

#[derive(Debug, Deserialize)]
struct GithubAsset {
  name: String,
  browser_download_url: String,
  size: u64,
  #[serde(default, deserialize_with = "github_digest")]
  digest: String,
}

// GitHub can return null for unrelated files. asset() requires a valid
// SHA-256 for every selected package and every file in a signed release.
fn github_digest<'de, D: serde::Deserializer<'de>>(input: D) -> Result<String, D::Error> {
  Ok(Option::<String>::deserialize(input)?.unwrap_or_default())
}

#[derive(Debug, Deserialize, PartialEq)]
struct Package {
  platform: String,
  filename: String,
  size: u64,
  sha256: String,
  id: String,
  signing: String,
}

#[derive(Debug, Deserialize)]
struct Download {
  #[serde(flatten)]
  package: Package,
  url: String,
}

#[derive(Debug, Deserialize)]
struct LatestManifest {
  receipt_sha256: String,
  version: String,
  build: u64,
  tag: String,
  source: String,
  candidate: String,
  notes: String,
  pub_date: String,
  release_page_url: String,
  platforms: HashMap<String, Download>,
}

#[derive(Debug, Deserialize)]
struct Receipt {
  repository: String,
  tag: String,
  version: String,
  build: u64,
  source: String,
  verified: bool,
  certificate: String,
  files: Vec<Package>,
}

fn hex_id(value: &str, length: usize) -> bool {
  value.len() == length && value.bytes().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
}

fn stable_version(text: &str) -> Result<semver::Version, String> {
  let v = semver::Version::parse(text).map_err(|_| "Invalid stable version")?;
  if !v.pre.is_empty() || !v.build.is_empty() || v.to_string() != text {
    return Err("Expected canonical stable version".into());
  }
  Ok(v)
}

fn newer(current: &str, build: u64, latest: &str, next: u64) -> Result<bool, String> {
  Ok(stable_version(latest)?.cmp_precedence(&stable_version(current)?)
    .then_with(|| next.cmp(&build)).is_gt())
}

fn display_build(version: &str, build: u64) -> String {
  format!("{version}+build.{build}")
}

fn sha256(bytes: &[u8]) -> String {
  use sha2::{Digest, Sha256};
  format!("{:x}", Sha256::digest(bytes))
}

fn parse_metadata<T: serde::de::DeserializeOwned>(name: &str, raw: &str) -> Result<T, String> {
  serde_json::from_str(raw).map_err(|err| {
    let reason = if err.is_syntax() { "syntax" } else if err.is_eof() { "truncated" } else { "field/type" };
    let message = err.to_string();
    let missing = message.strip_prefix("missing field ").and_then(|s| s.split_once(" at line")).map(|x| x.0).unwrap_or("");
    let field = if !missing.is_empty() {
      missing.trim_matches('`')
    } else if err.is_data() {
      // Restrict diagnostic keys to the public schema, never echo values from serde.
      let line = raw.lines().nth(err.line().saturating_sub(1)).unwrap_or("");
      let prefix = line.get(..err.column()).unwrap_or("");
      ["receipt_sha256", "version", "build", "tag", "source", "candidate", "notes", "pub_date", "release_page_url",
       "platforms", "repository", "verified", "certificate", "files", "platform", "filename", "size",
       "sha256", "id", "signing", "url", "tag_name", "html_url", "draft", "prerelease", "immutable",
       "assets", "name", "browser_download_url", "digest"].into_iter()
        .filter_map(|key| prefix.rfind(&format!("\"{key}\"")).map(|i| (i, key)))
        .max().map(|(_,key)| key).unwrap_or("unknown")
    } else { "document" };
    format!("invalid {name} {reason} field={field} line={} column={} bytes={}. Correct release metadata before retry", err.line(), err.column(), raw.len())
  })
}

impl GithubRelease {
  fn published_here(&self) -> bool {
    !self.draft && !self.prerelease
      && self.html_url == format!("{RELEASES_PAGE_URL}/tag/{}", self.tag_name)
  }

  // Use the fork's package names for upstream's GitHub asset selection.
  // Prefer the macOS app archive over the DMG, regardless of upload order.
  fn github_asset(&self, platform: &str, version: &str) -> Result<Option<&GithubAsset>, String> {
    let prefix = format!("Diehao-{version}-");
    for (key, name, _, _) in TARGETS {
      if key != platform && !(platform == "macos" && key == "dmg") {
        continue;
      }
      let suffix = name.trim_start_matches("account-manager");
      let mut matches = self.assets.iter().filter(|a| {
        a.name == name || a.name.strip_prefix(&prefix).and_then(|s| s.strip_suffix(suffix))
          .is_some_and(|sha| (7..=40).contains(&sha.len()) && hex_id(sha, sha.len()))
      });
      if let Some(asset) = matches.next() {
        if matches.next().is_some() {
          return Err(format!("Ambiguous GitHub update package for {platform}"));
        }
        return self.asset(&asset.name).map(Some);
      }
    }
    Ok(None)
  }

  // A vX.Y.Z tag uses GitHub's own release metadata on every build. Never
  // fall back to it when validation of a signed fork-v release fails.
  fn github_update(&self, platform: &str, current: &str) -> Result<Option<UpdateCheckResult>, String> {
    let Some(version) = self.tag_name.strip_prefix('v') else {
      return Ok(None);
    };
    let has_update = stable_version(version)? > stable_version(current)?;
    if !self.published_here() {
      return Err("Expected a published GitHub release from this fork".into());
    }
    let asset = self.github_asset(platform, version)?;
    Ok(Some(UpdateCheckResult {
      current_version: current.to_owned(),
      latest_version: version.to_owned(),
      has_update,
      release_notes: self.body.clone().unwrap_or_default(),
      pub_date: self.published_at.clone(),
      download_url: asset.map(|a| a.browser_download_url.clone()),
      sha256: asset.and_then(|a| extract_sha256_digest(Some(&a.digest))),
      filename: asset.map(|a| a.name.clone()),
      size: asset.map(|a| a.size),
      release_page_url: self.html_url.clone(),
    }))
  }

  fn validate(&self) -> Result<&str, String> {
    let version = self.tag_name.strip_prefix("fork-v").ok_or("Wrong stable tag prefix")?;
    stable_version(version)?;
    if !self.immutable || !self.published_here() {
      return Err("Stable release must be immutable, published and owned by this fork".into());
    }
    if self.assets.len() != TARGETS.len() + 8 {
      return Err(format!("Invalid stable asset count {}", self.assets.len()));
    }
    for name in ["latest.json", "receipt.json", "latest.json.sig", "receipt.json.sig", "SHA256SUMS", "source.tar.gz", "notices.zip", "corresponding-source.zip"] {
      self.asset(name)?;
    }
    for (_, name, _, _) in TARGETS {
      self.asset(name)?;
    }
    Ok(version)
  }

  fn asset(&self, name: &str) -> Result<&GithubAsset, String> {
    let mut files = self.assets.iter().filter(|f| f.name == name);
    let f = files.next().ok_or_else(|| format!("Missing {name}"))?;
    if files.next().is_some() || f.size == 0 ||
      f.browser_download_url != format!("{RELEASES_PAGE_URL}/download/{}/{name}", self.tag_name) ||
      !f.digest.strip_prefix("sha256:").is_some_and(|s| hex_id(s, 64)) {
      return Err(format!("Invalid or duplicate stable asset {name}"));
    }
    Ok(f)
  }

  fn check_bytes(&self, name: &str, text: &str) -> Result<(), String> {
    let f = self.asset(name)?;
    let actual = sha256(text.as_bytes());
    if text.len() as u64 != f.size || format!("sha256:{actual}") != f.digest {
      return Err(format!("{name} expected {} bytes {} observed {} bytes {actual}", f.size, f.digest, text.len()));
    }
    Ok(())
  }
}

fn log_update(level: &str, op: &uuid::Uuid, message: &str) {
  crate::observability::log_event(level, "updater", &format!("op={op} {message}"));
}

const UPDATE_KEYS: &str = include_str!("../../scripts/release/update-keys.json");

#[derive(Deserialize)]
struct UpdateKeys {
  candidate: String,
  stable: String,
}

struct SignedMetadata {
  manifest: String,
  receipt: String,
  stable_signature: String,
  candidate_signature: String,
}

fn verify_metadata(release: &GithubRelease, docs: &SignedMetadata, pins: &str, op: &uuid::Uuid) -> Result<(), String> {
  use base64::{engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD}, Engine};
  use ed25519_dalek::{Signature, VerifyingKey};
  let keys: UpdateKeys = serde_json::from_str(pins).map_err(|_| "Invalid embedded update keys. Install a reviewed build.")?;
  if keys.stable == keys.candidate {
    return Err("Separate candidate and stable keys required. Install a configured build.".into());
  }
  for (role, pin, name, text, signature) in [
    ("stable", keys.stable, "latest.json", &docs.manifest, &docs.stable_signature),
    ("candidate", keys.candidate, "receipt.json", &docs.receipt, &docs.candidate_signature),
  ] {
    release.check_bytes(name,text)?;
    release.check_bytes(&format!("{name}.sig"),signature)?;
    let fail = || format!("stage=authenticate role={role} asset={name} invalid signature or key. Check pinned keys and signed release metadata.");
    let raw: [u8;32] = URL_SAFE_NO_PAD.decode(pin).map_err(|_| fail())?.try_into().map_err(|_| fail())?;
    let key = VerifyingKey::from_bytes(&raw).map_err(|_| fail())?;
    let sig = Signature::from_slice(&STANDARD.decode(signature).map_err(|_| fail())?).map_err(|_| fail())?;
    key.verify_strict(text.as_bytes(),&sig).map_err(|_| fail())?;
    log_update("INFO",op,&format!("stage=authenticate role={role} asset={name} signature verified"));
  }
  Ok(())
}

fn evaluate(
  release: &GithubRelease, docs: &SignedMetadata, pins: &str, platform: &str,
  current: &str, build: u64, op: &uuid::Uuid,
) -> Result<UpdateCheckResult, String> {
  let version = release.validate()?;
  verify_metadata(release,docs,pins,op)?;
  let m: LatestManifest = parse_metadata("latest.json", &docs.manifest)?;
  if m.receipt_sha256 != sha256(docs.receipt.as_bytes()) {
    return Err("Stable receipt digest mismatch. Check the promoted candidate.".into());
  }
  let r: Receipt = parse_metadata("receipt.json", &docs.receipt)?;
  let prefix = format!("{}-rc.", release.tag_name);
  let valid_rc = r.tag.strip_prefix(&prefix).is_some_and(|n| n.parse::<u64>().is_ok_and(|v| v.to_string() == n));
  if r.repository != REPOSITORY || !valid_rc || !r.verified || !hex_id(&r.certificate, 64)
    || m.tag != release.tag_name || m.candidate != r.tag || m.version != version || r.version != version
    || m.build < 10001 || m.build != r.build || !hex_id(&m.source, 40) || m.source != r.source
    || m.release_page_url != release.html_url || m.platforms.len() != TARGETS.len() || r.files.len() != TARGETS.len() + 4 {
    return Err(format!("Release/receipt mismatch tag={} build={} receipt_build={} verified={} candidate_valid={valid_rc}", release.tag_name, m.build, r.build, r.verified));
  }
  for name in ["SHA256SUMS", "source.tar.gz", "notices.zip", "corresponding-source.zip"] {
    let asset = release.asset(name)?;
    if !r.files.iter().any(|f| f.filename == name && f.size == asset.size && asset.digest == format!("sha256:{}", f.sha256)) {
      return Err(format!("Receipt mismatch for {name}"));
    }
  }
  for (key, name, id, signing) in TARGETS {
    let asset = release.asset(name)?;
    let d = m.platforms.get(key).ok_or_else(|| format!("Missing platform {key}"))?;
    let p = &d.package;
    if p.platform != key || p.filename != name || p.id != id || p.signing != signing || p.size != asset.size
      || d.url != asset.browser_download_url || format!("sha256:{}", p.sha256) != asset.digest || !r.files.contains(p) {
      return Err(format!("Package mismatch platform={key} expected={name} size={} actual_size={} expected_digest={}",asset.size,p.size,asset.digest));
    }
    log_update("INFO", op, &format!("platform={key} package={name} id={id} signing={signing} size={} sha256={}", p.size,p.sha256));
  }
  let offer = newer(current, build, version, m.build)?;
  let d = m.platforms.get(platform).ok_or("Unsupported fork platform")?;
  log_update("INFO", op, &format!("source={} candidate={} current={current}+{build} latest={version}+{} offer={offer}",m.source,m.candidate,m.build));
  Ok(UpdateCheckResult {
    current_version: display_build(current, build),
    latest_version: display_build(version, m.build),
    has_update: offer,
    release_notes: m.notes,
    pub_date: Some(m.pub_date),
    release_page_url: m.release_page_url,
    download_url: Some(d.url.clone()),
    filename: Some(d.package.filename.clone()),
    size: Some(d.package.size),
    sha256: Some(d.package.sha256.clone()),
  })
}

fn validate_selection(req: &InstallUpdateRequest, latest: &UpdateCheckResult) -> Result<(), String> {
  if !latest.has_update || req.version != latest.latest_version || Some(&req.download_url) != latest.download_url.as_ref()
    || req.sha256.is_none() || req.sha256 != latest.sha256 || req.filename.is_none() || req.filename != latest.filename {
    return Err("Stale or invalid selection. Refresh the update check.".into());
  }
  Ok(())
}

fn extract_sha256_digest(raw: Option<&str>) -> Option<String> {
  let clean = raw?.trim();
  if clean.is_empty() {
    return None;
  }
  let hex = clean
    .strip_prefix("sha256:")
    .or_else(|| clean.strip_prefix("SHA256:"))
    .unwrap_or(clean)
    .trim();
  if hex.len() == 64 && hex.chars().all(|c| c.is_ascii_hexdigit()) {
    Some(hex.to_ascii_lowercase())
  } else {
    None
  }
}

fn build_http_client(user_agent: &str, timeout_secs: u64) -> Result<reqwest::Client, String> {
  crate::platform::new_reqwest_client_builder()
    .user_agent(user_agent)
    .connect_timeout(std::time::Duration::from_secs(15))
    .timeout(std::time::Duration::from_secs(timeout_secs))
    .redirect(reqwest::redirect::Policy::limited(10))
    .build()
    .map_err(|e| format!("创建网络客户端失败: {e}"))
}

async fn fetch_text_with_status(
  app: &AppHandle,
  url: &str,
  user_agent: &str,
  accept: Option<&str>,
) -> Result<(u16, String), String> {
  #[cfg(desktop)]
  {
    let _ = app;
    let client = build_http_client(user_agent, 25)?;
    let mut req = client.get(url);
    if let Some(acc) = accept {
      req = req.header("Accept", acc);
    }
    let resp = req
      .send()
      .await
      .map_err(|e| format!("检查更新网络请求失败: {e}"))?;
    if resp.url().scheme() != "https" {
      return Err("更新响应重定向到了非 HTTPS 地址".to_string());
    }
    let status = resp.status().as_u16();
    let body = resp
      .text()
      .await
      .map_err(|e| format!("读取更新响应内容失败: {e}"))?;
    Ok((status, body))
  }

  #[cfg(mobile)]
  {
    let res = crate::platform::mobile::fetch_text(app, url, user_agent, accept).await?;
    Ok((res.status, res.body))
  }
}

async fn update_metadata(app: &AppHandle, url: &str, op: &uuid::Uuid) -> Result<(u16,String), String> {
  let start = std::time::Instant::now();
  log_update("INFO",op,&format!("GET {url} attempt=1 timeout=25s"));
  let (status, body) = tokio::time::timeout(std::time::Duration::from_secs(25),
    fetch_text_with_status(app,url,"Diehao",Some("application/json")))
    .await.map_err(|_| "Metadata timeout after 25s")?
    .map_err(|_| "Metadata transport failure. Check connectivity and TLS.")?;
  log_update("INFO",op,&format!("GET status={status} bytes={} ms={} omitted=headers,redirect,body",body.len(),start.elapsed().as_millis()));
  if body.len() > 2 * 1024 * 1024 {
    return Err("Metadata exceeds 2 MiB".into());
  }
  Ok((status,body))
}

fn release_from_api(status: u16, text: &str) -> Result<Option<GithubRelease>, String> {
  match status {
    404 => Ok(None),
    200 => parse_metadata("GitHub release",text).map(Some),
    _ => Err(format!("GitHub release HTTP {status}")),
  }
}

fn log_check_start(op: &uuid::Uuid, platform: &str, current: &str, build: u64) {
  log_update("INFO",op,&format!("stage=resolve platform={platform} version={current} build={build} channel=stable GET {GITHUB_LATEST_API_URL} deadline=25s"));
}

fn checked_response(op: &uuid::Uuid, status: u16, text: &str) -> Result<Option<GithubRelease>, String> {
  let release = release_from_api(status, text)?;
  if release.is_none() {
    log_update("WARN",op,"HTTP 404 no stable release published. Check again later");
  }
  Ok(release)
}

async fn resolve_stable(app: &AppHandle, op: &uuid::Uuid) -> Result<UpdateCheckResult, String> {
  let current = app.package_info().version.to_string();
  let build = option_env!("DIEHAO_BUILD").unwrap_or("0").parse::<u64>().map_err(|_| "Invalid embedded build")?;
  let platform = crate::platform::current_platform_name();
  log_check_start(op,platform,&current,build);
  let (status,text) = update_metadata(app,GITHUB_LATEST_API_URL,op).await?;
  let Some(release) = checked_response(op,status,&text)? else {
    return Ok(UpdateCheckResult {
      current_version: display_build(&current,build), latest_version: display_build(&current,build),
      has_update:false, release_notes:"No stable release yet.".into(), pub_date:None,
      download_url:None, sha256:None, filename:None, size:None, release_page_url:RELEASES_PAGE_URL.into(),
    });
  };
  if let Some(update) = release.github_update(platform, &current)? {
    log_update("INFO", op, &format!("channel=github tag={} platform={platform} offer={} package={}",
      release.tag_name, update.has_update, update.filename.as_deref().unwrap_or("none")));
    return Ok(update);
  }
  release.validate()?;
  let api = &release;
  let fetch = |name: &'static str| async move {
    let asset = api.asset(name)?;
    let (status,raw) = update_metadata(app,&asset.browser_download_url,op).await?;
    if status != 200 {
      return Err(format!("{name} HTTP {status}. Check release assets."));
    }
    Ok::<String,String>(raw)
  };
  let docs = SignedMetadata {
    manifest: fetch("latest.json").await?,
    receipt: fetch("receipt.json").await?,
    stable_signature: fetch("latest.json.sig").await?,
    candidate_signature: fetch("receipt.json.sig").await?,
  };
  evaluate(&release,&docs,UPDATE_KEYS,platform,&current,build,op)
}

fn record_outcome<T>(op: &uuid::Uuid, stage: &str, start: std::time::Instant, result: &Result<T,String>) {
  let elapsed = start.elapsed().as_millis();
  match result {
    Ok(_) => log_update("INFO",op,&format!("stage={stage} success ms={elapsed}")),
    Err(reason) => log_update("ERROR",op,&format!("stage={stage} failed ms={elapsed} reason={reason}")),
  }
}

pub async fn check_for_updates(app: &AppHandle) -> Result<UpdateCheckResult, String> {
  let op = uuid::Uuid::new_v4();
  let start = std::time::Instant::now();
  let result = resolve_stable(app,&op).await;
  record_outcome(&op,"check",start,&result);
  result
}

#[cfg(desktop)]
fn emit_progress(
  app: &AppHandle,
  stage: &str,
  downloaded: u64,
  total: Option<u64>,
  percent: Option<u8>,
  message: &str,
) {
  let _ = app.emit(
    "update-progress",
    UpdateProgressEvent {
      stage: stage.to_string(),
      downloaded,
      total,
      percent,
      message: message.to_string(),
    },
  );
}

#[cfg(desktop)]
async fn download_to_updates_cache(
  app: &AppHandle,
  url: &str,
  expected_sha256: Option<&str>,
  filename: &str,
  user_agent: &str,
) -> Result<(std::path::PathBuf, u64), String> {
  use sha2::{Digest, Sha256};
  use std::io::Write;
  use tauri::Manager;

  let cache_root = app
    .path()
    .app_cache_dir()
    .map_err(|e| format!("获取缓存目录失败: {e}"))?;
  let updates_dir = cache_root.join("updates");
  std::fs::create_dir_all(&updates_dir).map_err(|e| format!("创建更新目录失败: {e}"))?;

  let dest_path = updates_dir.join(filename);
  let expected_hex = extract_sha256_digest(expected_sha256);

  if let Some(ref want) = expected_hex {
    if dest_path.is_file() {
      if let Ok(actual) = compute_file_sha256_hex(&dest_path) {
        if actual == *want {
          let len = std::fs::metadata(&dest_path).map(|m| m.len()).unwrap_or(0);
          return Ok((dest_path, len));
        }
      }
    }
  }

  let part_path = updates_dir.join(format!("{filename}.part"));
  let _ = std::fs::remove_file(&part_path);

  emit_progress(app, "downloading", 0, None, Some(0), "正在连接下载服务器...");

  let client = build_http_client(user_agent, 600)?;
  let mut resp = client
    .get(url)
    .send()
    .await
    .map_err(|e| format!("下载更新包失败: {e}"))?;

  if resp.url().scheme() != "https" {
    return Err("下载响应重定向到了非 HTTPS 地址".to_string());
  }
  if !resp.status().is_success() {
    return Err(format!("下载更新包失败（HTTP {}）", resp.status().as_u16()));
  }

  let total = resp.content_length().filter(|&n| n > 0);
  let mut file =
    std::fs::File::create(&part_path).map_err(|e| format!("创建临时更新文件失败: {e}"))?;
  let mut hasher = Sha256::new();
  let mut downloaded: u64 = 0;
  let mut last_emit = std::time::Instant::now();
  let mut last_percent: Option<u8> = None;

  while let Some(chunk) = resp
    .chunk()
    .await
    .map_err(|e| {
      let _ = std::fs::remove_file(&part_path);
      format!("读取下载数据失败: {e}")
    })?
  {
    file.write_all(&chunk).map_err(|e| {
      let _ = std::fs::remove_file(&part_path);
      format!("写入临时更新文件失败: {e}")
    })?;
    hasher.update(&chunk);
    downloaded = downloaded.saturating_add(chunk.len() as u64);

    let pct = total.map(|t| ((downloaded.saturating_mul(100)) / t).min(100) as u8);
    if last_emit.elapsed() >= std::time::Duration::from_millis(150) || (pct.is_some() && pct != last_percent) {
      last_emit = std::time::Instant::now();
      last_percent = pct;
      emit_progress(app, "downloading", downloaded, total, pct, "正在下载更新包...");
    }
  }

  file.flush().map_err(|e| format!("刷新缓存失败: {e}"))?;
  drop(file);

  emit_progress(
    app,
    "verifying",
    downloaded,
    total.or(Some(downloaded)),
    Some(100),
    "正在校验更新包完整性...",
  );

  let actual_hex = format!("{:x}", hasher.finalize());
  if let Some(want) = expected_hex {
    if actual_hex != want {
      let _ = std::fs::remove_file(&part_path);
      return Err("更新包 SHA-256 校验失败，请重试".to_string());
    }
  }

  if dest_path.exists() {
    let _ = std::fs::remove_file(&dest_path);
  }
  std::fs::rename(&part_path, &dest_path).map_err(|e| {
    let _ = std::fs::remove_file(&part_path);
    format!("保存更新包失败: {e}")
  })?;

  if let Ok(entries) = std::fs::read_dir(&updates_dir) {
    for entry in entries.flatten() {
      let p = entry.path();
      if p != dest_path {
        if p.is_dir() {
          let _ = std::fs::remove_dir_all(&p);
        } else {
          let _ = std::fs::remove_file(&p);
        }
      }
    }
  }

  Ok((dest_path, downloaded))
}

#[cfg(desktop)]
fn compute_file_sha256_hex(path: &std::path::Path) -> Result<String, std::io::Error> {
  use sha2::{Digest, Sha256};
  use std::io::Read;

  let mut file = std::fs::File::open(path)?;
  let mut hasher = Sha256::new();
  let mut buf = [0u8; 16 * 1024];
  loop {
    let n = file.read(&mut buf)?;
    if n == 0 {
      break;
    }
    hasher.update(&buf[..n]);
  }
  Ok(format!("{:x}", hasher.finalize()))
}

#[cfg(target_os = "macos")]
fn require_fork_bundle(path: &std::path::Path) -> Result<(), String> {
  let op = uuid::Uuid::new_v4();
  let start = std::time::Instant::now();
  let result = inspect_bundle(path);
  let reason = result.as_ref().err().map(String::as_str).unwrap_or("verified");
  crate::observability::log_event(if result.is_ok() { "INFO" } else { "ERROR" }, "identity",
    &format!("op={op} stage=bundle expected={} result={reason} ms={}. Verify fork installation",crate::FORK_ID,start.elapsed().as_millis()));
  result
}

#[cfg(target_os = "macos")]
fn inspect_bundle(path: &std::path::Path) -> Result<(), String> {
  if path.is_symlink() || path.file_name() != Some(std::ffi::OsStr::new("Diehao.app")) {
    return Err("Unexpected fork bundle path".into());
  }
  let out = std::process::Command::new("/usr/bin/plutil")
    .args(["-extract", "CFBundleIdentifier", "raw", "-o", "-"])
    .arg(path.join("Contents/Info.plist")).output().map_err(|_| "Cannot read bundle identifier")?;
  if !out.status.success() || String::from_utf8_lossy(&out.stdout).trim() != crate::FORK_ID {
    return Err("Foreign bundle identifier".into());
  }
  Ok(())
}

#[cfg(target_os = "macos")]
fn find_current_app_bundle() -> Option<std::path::PathBuf> {
  let exe = std::env::current_exe().ok()?;
  let mut cur = exe.as_path();
  while let Some(parent) = cur.parent() {
    if parent
      .extension()
      .and_then(|s| s.to_str())
      .map(|ext| ext.eq_ignore_ascii_case("app"))
      .unwrap_or(false)
    {
      return Some(parent.to_path_buf());
    }
    cur = parent;
  }
  None
}

#[cfg(target_os = "macos")]
fn has_write_permission(dir: &std::path::Path) -> bool {
  let probe = dir.join(format!(".maam-write-probe-{}", std::process::id()));
  match std::fs::OpenOptions::new()
    .write(true)
    .create_new(true)
    .open(&probe)
  {
    Ok(_) => {
      let _ = std::fs::remove_file(&probe);
      true
    }
    Err(_) => false,
  }
}

#[cfg(target_os = "macos")]
async fn install_macos_update(
  app: &AppHandle,
  dest_path: &std::path::Path,
  downloaded: u64,
) -> Result<InstallUpdateOutcome, String> {
  let lower_name = dest_path
    .file_name()
    .and_then(|n| n.to_str())
    .unwrap_or("")
    .to_ascii_lowercase();

  if lower_name.ends_with(".dmg") {
    open::that_detached(dest_path).map_err(|e| format!("打开 DMG 安装包失败: {e}"))?;
    let msg = "已打开 DMG 镜像，请将应用拖入 Applications 完成覆盖安装";
    emit_progress(app, "ready", downloaded, Some(downloaded), Some(100), msg);
    return Ok(InstallUpdateOutcome {
      status: "installer_launched".to_string(),
      message: msg.to_string(),
    });
  }

  emit_progress(
    app,
    "installing",
    downloaded,
    Some(downloaded),
    Some(100),
    "正在解压新版本应用...",
  );

  let parent_dir = dest_path
    .parent()
    .ok_or_else(|| "更新包路径异常".to_string())?
    .to_path_buf();
  let extract_dir = parent_dir.join(format!(
    "extract-{}",
    std::time::SystemTime::now()
      .duration_since(std::time::UNIX_EPOCH)
      .map(|d| d.as_secs())
      .unwrap_or(0)
  ));
  let archive_path = dest_path.to_path_buf();
  let extract_dir_for_task = extract_dir.clone();

  let extracted_app = tokio::task::spawn_blocking(move || -> Result<std::path::PathBuf, String> {
    if extract_dir_for_task.exists() {
      let _ = std::fs::remove_dir_all(&extract_dir_for_task);
    }
    std::fs::create_dir_all(&extract_dir_for_task)
      .map_err(|e| format!("创建解压目录失败: {e}"))?;

    let status = std::process::Command::new("/usr/bin/tar")
      .arg("-xzf")
      .arg(&archive_path)
      .arg("-C")
      .arg(&extract_dir_for_task)
      .status()
      .map_err(|e| format!("调用 tar 解压失败: {e}"))?;

    if !status.success() {
      return Err("解压更新压缩包失败".to_string());
    }

    let entries = std::fs::read_dir(&extract_dir_for_task)
      .map_err(|_| "Cannot inspect update")?
      .collect::<Result<Vec<_>, _>>().map_err(|_| "Unreadable update entry")?;
    if entries.len() != 1 {
      return Err("Expected one fork bundle".into());
    }
    let app_bundle = entries[0].path();
    require_fork_bundle(&app_bundle)?;
    Ok(app_bundle)
  })
  .await
  .map_err(|e| format!("解压任务中断: {e}"))??;

  let current_app = find_current_app_bundle().ok_or("No installed fork bundle")?;
  require_fork_bundle(&current_app)?;
  let app_parent = current_app
    .parent()
    .ok_or_else(|| "无法定位当前应用所在目录".to_string())?;
  if !has_write_permission(app_parent) {
    open::that_detached(&extract_dir).map_err(|e| format!("打开新版本目录失败: {e}"))?;
    let msg = "当前应用目录无写入权限，已打开新版本所在目录，请手动拖入替换";
    emit_progress(app, "ready", downloaded, Some(downloaded), Some(100), msg);
    return Ok(InstallUpdateOutcome {
      status: "installer_launched".to_string(),
      message: msg.to_string(),
    });
  }

  let swap_script = r#"pid="$1"
src_app="$2"
dst_app="$3"
extract_dir="$4"
i=0
while kill -0 "$pid" 2>/dev/null && [ "$i" -lt 100 ]; do
  sleep 0.1
  i=$((i + 1))
done
backup="${dst_app}.maam-backup.$$"
[ ! -e "$backup" ] || exit 1
for app in "$src_app" "$dst_app"; do
  [ ! -L "$app" ] && [ "$(/usr/bin/plutil -extract CFBundleIdentifier raw -o - "$app/Contents/Info.plist")" = "io.github.z-m-huang.diehao" ] || exit 1
done
if [ -e "$dst_app" ]; then
  mv "$dst_app" "$backup" || exit 1
fi
if mv "$src_app" "$dst_app"; then
  rm -rf "$backup" "$extract_dir" 2>/dev/null || true
  /usr/bin/open -n "$dst_app"
else
  if [ -e "$backup" ] && [ ! -e "$dst_app" ]; then
    mv "$backup" "$dst_app" 2>/dev/null || true
  fi
  exit 1
fi"#;

  std::process::Command::new("/bin/sh")
    .arg("-c")
    .arg(swap_script)
    .arg("_")
    .arg(std::process::id().to_string())
    .arg(&extracted_app)
    .arg(&current_app)
    .arg(&extract_dir)
    .stdin(std::process::Stdio::null())
    .stdout(std::process::Stdio::null())
    .stderr(std::process::Stdio::null())
    .spawn()
    .map_err(|e| format!("启动覆盖更新进程失败: {e}"))?;

  let msg = "更新已就绪，正在重启应用...";
  emit_progress(app, "ready", downloaded, Some(downloaded), Some(100), msg);

  let app_clone = app.clone();
  tauri::async_runtime::spawn(async move {
    tokio::time::sleep(std::time::Duration::from_millis(350)).await;
    app_clone.exit(0);
  });

  Ok(InstallUpdateOutcome {
    status: "restarting".to_string(),
    message: msg.to_string(),
  })
}

#[cfg(windows)]
async fn install_windows_update(
  app: &AppHandle,
  dest_path: &std::path::Path,
  downloaded: u64,
) -> Result<InstallUpdateOutcome, String> {
  let lower_name = dest_path
    .file_name()
    .and_then(|n| n.to_str())
    .unwrap_or("")
    .to_ascii_lowercase();
  if !lower_name.ends_with(".exe") {
    return Err("不支持的 Windows 安装包格式".to_string());
  }

  emit_progress(
    app,
    "installing",
    downloaded,
    Some(downloaded),
    Some(100),
    "正在启动安装程序...",
  );

  std::process::Command::new(dest_path)
    .args(["/P", "/UPDATE", "/R"])
    .spawn()
    .map_err(|e| format!("启动安装程序失败: {e}"))?;

  let msg = "已启动安装程序，正在退出并完成替换...";
  emit_progress(app, "ready", downloaded, Some(downloaded), Some(100), msg);

  let app_clone = app.clone();
  tauri::async_runtime::spawn(async move {
    tokio::time::sleep(std::time::Duration::from_millis(350)).await;
    app_clone.exit(0);
  });

  Ok(InstallUpdateOutcome {
    status: "restarting".to_string(),
    message: msg.to_string(),
  })
}

pub async fn download_and_install_update(
  app: &AppHandle,
  req: InstallUpdateRequest,
) -> Result<InstallUpdateOutcome, String> {
  let op = uuid::Uuid::new_v4();
  let start = std::time::Instant::now();
  let result = install_selected(app, req, &op).await;
  record_outcome(&op, "install", start, &result);
  result
}

async fn install_selected(app: &AppHandle, req: InstallUpdateRequest, op: &uuid::Uuid)
  -> Result<InstallUpdateOutcome, String> {
  let _guard = UpdateLockGuard::try_acquire()?;
  let latest = resolve_stable(app, op).await?;
  validate_selection(&req, &latest).inspect_err(|reason| log_update("WARN", op, reason))?;
  let validated_url = Url::parse(&req.download_url).map_err(|_| "Invalid stable URL")?;
  let filename = req.filename.ok_or("Missing filename")?;
  let user_agent = format!("Diehao/{}", app.package_info().version);
  log_update("INFO", op, &format!("selected={} file={filename} size={:?} digest={:?} timeout=600s", req.version, latest.size, latest.sha256));
  hand_off(app, validated_url, filename, user_agent, req.sha256, latest.size).await
    .map_err(|err| {
      let stage = if err.contains("SHA-256") { "digest" } else if err.contains("bundle") { "bundle identity" }
        else if err.contains("size") { "size" } else { "download or installer" };
      format!("Failed {stage}. Verify package and retry. omitted=native_error bytes={}",err.len())
    })
}

async fn hand_off(app: &AppHandle, validated_url: Url, filename: String, user_agent: String,
  digest: Option<String>, expected_size: Option<u64>) -> Result<InstallUpdateOutcome, String> {
  #[cfg(target_os = "android")]
  {
    let sha = extract_sha256_digest(digest.as_deref());
    let res = crate::platform::mobile::download_and_install_apk(
      app,
      validated_url.as_str(),
      sha.as_deref(),
      &filename,
      &user_agent,
    )
    .await?;
    Ok(InstallUpdateOutcome {
      status: res.status,
      message: res.message,
    })
  }

  #[cfg(target_os = "ios")]
  {
    let _ = (filename, user_agent);
    crate::platform::mobile::open_external_url(app, validated_url.as_str()).await?;
    Ok(InstallUpdateOutcome {
      status: "installer_launched".to_string(),
      message: "已在 Safari 打开新版 IPA 下载地址，下载后请通过自签工具覆盖安装".to_string(),
    })
  }

  #[cfg(desktop)]
  {
    let (dest_path, downloaded) = match download_to_updates_cache(
      app,
      validated_url.as_str(),
      digest.as_deref(),
      &filename,
      &user_agent,
    )
    .await
    {
      Ok(pair) => pair,
      Err(err) => {
        emit_progress(app, "error", 0, None, None, &err);
        return Err(err);
      }
    };

    if Some(downloaded) != expected_size {
      return Err("Package size mismatch".into());
    }
    #[cfg(target_os = "macos")]
    {
      match install_macos_update(app, &dest_path, downloaded).await {
        Ok(outcome) => Ok(outcome),
        Err(err) => {
          emit_progress(app, "error", downloaded, Some(downloaded), None, &err);
          Err(err)
        }
      }
    }

    #[cfg(windows)]
    {
      match install_windows_update(app, &dest_path, downloaded).await {
        Ok(outcome) => Ok(outcome),
        Err(err) => {
          emit_progress(app, "error", downloaded, Some(downloaded), None, &err);
          Err(err)
        }
      }
    }

    #[cfg(all(not(target_os = "macos"), not(windows)))]
    {
      open::that_detached(&dest_path).map_err(|e| format!("打开更新文件失败: {e}"))?;
      let msg = "已下载更新包并打开文件";
      emit_progress(app, "ready", downloaded, Some(downloaded), Some(100), msg);
      Ok(InstallUpdateOutcome {
        status: "installer_launched".to_string(),
        message: msg.to_string(),
      })
    }
  }
}

pub async fn open_external_url(app: &AppHandle, raw_url: &str) -> Result<(), String> {
  let parsed = Url::parse(raw_url.trim()).map_err(|_| "无效的链接地址".to_string())?;
  if parsed.scheme() != "https" {
    return Err("仅支持打开 HTTPS 链接".to_string());
  }

  #[cfg(desktop)]
  {
    let _ = app;
    crate::platform::open_external_browser(parsed.as_str())
  }

  #[cfg(mobile)]
  {
    crate::platform::mobile::open_external_url(app, parsed.as_str()).await
  }
}

const COMMUNITY_QR_JSON_URL: &str =
  "https://raw.githubusercontent.com/ldjx7/multi-agent-account-manager/main/community.json";
const COMMUNITY_DISCUSSIONS_URL: &str =
  "https://github.com/ldjx7/multi-agent-account-manager/discussions";
const COMMUNITY_TELEGRAM_URL: &str = "https://t.me/+MvesIGdQFGxiODk9";
const MAX_QR_IMAGE_BYTES: usize = 2 * 1024 * 1024;
static COMMUNITY_QR_CACHE: tokio::sync::OnceCell<
  tokio::sync::Mutex<Option<(std::time::Instant, CommunityQrInfo)>>,
> = tokio::sync::OnceCell::const_new();

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommunityQrInfo {
  pub title: String,
  pub subtitle: String,
  pub qr_data_url: Option<String>,
  pub wechat_qr_data_url: Option<String>,
  pub qr2_data_url: Option<String>,
  pub wechat_qr2_data_url: Option<String>,
  pub wechat_id: String,
  pub qq_group2: String,
  pub telegram_url: String,
  pub group_tip: String,
  pub github_url: String,
  pub updated_at: Option<String>,
  pub source: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RemoteCommunityConfig {
  title: Option<String>,
  subtitle: Option<String>,
  qr_url: Option<String>,
  wechat_qr_url: Option<String>,
  qr_url2: Option<String>,
  wechat_qr_url2: Option<String>,
  wechat_id: Option<String>,
  qq_group2: Option<String>,
  telegram_url: Option<String>,
  group_tip: Option<String>,
  github_url: Option<String>,
  updated_at: Option<String>,
}

fn fallback_community_qr() -> CommunityQrInfo {
  CommunityQrInfo {
    title: "加入「叠号」AI交流群".to_string(),
    subtitle: "问题反馈 · 许愿新 AI 平台适配 · 交流多账号玩法".to_string(),
    qr_data_url: None,
    wechat_qr_data_url: None,
    qr2_data_url: None,
    wechat_qr2_data_url: None,
    wechat_id: "550964438".to_string(),
    qq_group2: "1138663613".to_string(),
    telegram_url: COMMUNITY_TELEGRAM_URL.to_string(),
    group_tip: "1/2群已满：QQ 可加 3群 1138663613，微信可扫码加入 4群 / 添加作者 QQ 550964438 或个人微信。".to_string(),
    github_url: COMMUNITY_DISCUSSIONS_URL.to_string(),
    updated_at: None,
    source: "fallback".to_string(),
  }
}

fn detect_qr_mime(content_type: Option<&str>, bytes: &[u8]) -> Option<&'static str> {
  if let Some(ct) = content_type {
    let lower = ct.to_ascii_lowercase();
    if lower.contains("image/png") {
      return Some("image/png");
    }
    if lower.contains("image/jpeg") || lower.contains("image/jpg") {
      return Some("image/jpeg");
    }
    if lower.contains("image/webp") {
      return Some("image/webp");
    }
    if lower.contains("image/svg+xml") {
      return Some("image/svg+xml");
    }
  }
  if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
    return Some("image/png");
  }
  if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
    return Some("image/jpeg");
  }
  if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
    return Some("image/webp");
  }
  None
}

async fn fetch_qr_image_data_url(
  client: &reqwest::Client,
  raw_url: Option<String>,
) -> Option<String> {
  let qr_url_raw = raw_url.map(|s| s.trim().to_string()).filter(|s| !s.is_empty())?;
  let qr_url = Url::parse(&qr_url_raw).ok()?;
  if qr_url.scheme() != "https" {
    return None;
  }
  let img_resp = client.get(qr_url).send().await.ok()?;
  if !img_resp.status().is_success() {
    return None;
  }
  let ct = img_resp
    .headers()
    .get(reqwest::header::CONTENT_TYPE)
    .and_then(|v| v.to_str().ok())
    .map(|s| s.to_string());
  let bytes = img_resp.bytes().await.ok()?;
  if bytes.is_empty() || bytes.len() > MAX_QR_IMAGE_BYTES {
    return None;
  }
  let mime = detect_qr_mime(ct.as_deref(), &bytes)?;
  use base64::Engine as _;
  let encoded = base64::engine::general_purpose::STANDARD.encode(&bytes);
  Some(format!("data:{mime};base64,{encoded}"))
}

async fn load_remote_community_qr() -> Result<CommunityQrInfo, String> {
  let config_url = std::env::var("MAAM_COMMUNITY_QR_URL")
    .ok()
    .map(|v| v.trim().to_string())
    .filter(|v| !v.is_empty())
    .unwrap_or_else(|| COMMUNITY_QR_JSON_URL.to_string());
  let parsed = Url::parse(&config_url).map_err(|_| "无效的交流群配置地址".to_string())?;
  if parsed.scheme() != "https" {
    return Err("仅支持 HTTPS 远程配置".to_string());
  }

  let client = build_http_client(&format!("multi-agent-account-manager/{}", env!("CARGO_PKG_VERSION")), 5)?;
  let resp = client
    .get(parsed)
    .send()
    .await
    .map_err(|e| format!("拉取交流群配置失败: {e}"))?;
  if !resp.status().is_success() {
    return Err(format!("拉取交流群配置返回 {}", resp.status()));
  }
  let cfg = resp
    .json::<RemoteCommunityConfig>()
    .await
    .map_err(|e| format!("解析交流群配置失败: {e}"))?;

  let mut info = fallback_community_qr();
  if let Some(v) = cfg.title.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
    info.title = v;
  }
  if let Some(v) = cfg.subtitle.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
    info.subtitle = v;
  }
  if let Some(v) = cfg.wechat_id.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
    info.wechat_id = v;
  }
  if let Some(v) = cfg.qq_group2.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
    info.qq_group2 = v;
  }
  if let Some(v) = cfg
    .telegram_url
    .map(|s| s.trim().to_string())
    .filter(|s| Url::parse(s).is_ok_and(|u| u.scheme() == "https"))
  {
    info.telegram_url = v;
  }
  if let Some(v) = cfg.group_tip.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
    info.group_tip = v;
  }
  if let Some(v) = cfg
    .github_url
    .map(|s| s.trim().to_string())
    .filter(|s| Url::parse(s).is_ok_and(|u| u.scheme() == "https"))
  {
    info.github_url = v;
  }
  info.updated_at = cfg.updated_at.map(|s| s.trim().to_string()).filter(|s| !s.is_empty());

  let (qr_data_url, wechat_qr_data_url, qr2_data_url, wechat_qr2_data_url) = tokio::join!(
    fetch_qr_image_data_url(&client, cfg.qr_url),
    fetch_qr_image_data_url(&client, cfg.wechat_qr_url),
    fetch_qr_image_data_url(&client, cfg.qr_url2),
    fetch_qr_image_data_url(&client, cfg.wechat_qr_url2)
  );
  info.qr_data_url = qr_data_url;
  info.wechat_qr_data_url = wechat_qr_data_url;
  info.qr2_data_url = qr2_data_url;
  info.wechat_qr2_data_url = wechat_qr2_data_url;
  info.source = "remote".to_string();
  Ok(info)
}

pub async fn fetch_community_qr(force: bool) -> Result<CommunityQrInfo, String> {
  let cache_lock = COMMUNITY_QR_CACHE
    .get_or_init(|| async { tokio::sync::Mutex::new(None) })
    .await;
  if !force {
    let guard = cache_lock.lock().await;
    if let Some((fetched_at, ref cached)) = *guard {
      if fetched_at.elapsed() < std::time::Duration::from_secs(600) {
        return Ok(cached.clone());
      }
    }
  }

  let info = match load_remote_community_qr().await {
    Ok(remote) => remote,
    Err(_) => fallback_community_qr(),
  };
  let mut guard = cache_lock.lock().await;
  *guard = Some((std::time::Instant::now(), info.clone()));
  Ok(info)
}

const SPECIAL_THANKS_JSON_URL: &str =
  "https://raw.githubusercontent.com/ldjx7/multi-agent-account-manager/main/thanks.json";
const MAX_THANKS_AVATAR_BYTES: usize = 512 * 1024;
static SPECIAL_THANKS_CACHE: tokio::sync::OnceCell<
  tokio::sync::Mutex<Option<(std::time::Instant, SpecialThanksInfo)>>,
> = tokio::sync::OnceCell::const_new();

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpecialThanksItem {
  pub name: String,
  pub avatar_data_url: Option<String>,
  pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpecialThanksInfo {
  pub title: String,
  pub subtitle: String,
  pub footer_tip: String,
  pub updated_at: Option<String>,
  pub qq: Vec<SpecialThanksItem>,
  pub wechat: Vec<SpecialThanksItem>,
  pub alipay: Vec<SpecialThanksItem>,
  pub binance: Vec<SpecialThanksItem>,
  pub source: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RemoteThanksEntry {
  #[serde(default)]
  name: String,
  #[serde(default)]
  avatar_url: Option<String>,
  #[serde(default)]
  qq: Option<String>,
  #[serde(default)]
  note: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RemoteThanksConfig {
  #[serde(default)]
  title: Option<String>,
  #[serde(default)]
  subtitle: Option<String>,
  #[serde(default)]
  footer_tip: Option<String>,
  #[serde(default)]
  updated_at: Option<String>,
  #[serde(default)]
  qq: Vec<RemoteThanksEntry>,
  #[serde(default)]
  wechat: Vec<RemoteThanksEntry>,
  #[serde(default)]
  alipay: Vec<RemoteThanksEntry>,
  #[serde(default)]
  binance: Vec<RemoteThanksEntry>,
}

async fn fetch_avatar_image_data_url(
  client: &reqwest::Client,
  raw_url: Option<String>,
) -> Option<String> {
  let clean = raw_url.map(|s| s.trim().to_string()).filter(|s| !s.is_empty())?;
  let lower = clean.to_ascii_lowercase();
  if lower.starts_with("data:image/") {
    if clean.len() <= MAX_THANKS_AVATAR_BYTES * 2
      && (lower.starts_with("data:image/png;")
        || lower.starts_with("data:image/jpeg;")
        || lower.starts_with("data:image/jpg;")
        || lower.starts_with("data:image/webp;")
        || lower.starts_with("data:image/gif;"))
    {
      return Some(clean);
    }
    return None;
  }
  let parsed = Url::parse(&clean).ok()?;
  if parsed.scheme() != "https" && !is_allowed_http_loopback(&parsed) {
    return None;
  }
  let resp = client.get(parsed).send().await.ok()?;
  if !resp.status().is_success() {
    return None;
  }
  let ct = resp
    .headers()
    .get(reqwest::header::CONTENT_TYPE)
    .and_then(|v| v.to_str().ok())
    .map(ToString::to_string);
  let bytes = resp.bytes().await.ok()?;
  if bytes.is_empty() || bytes.len() > MAX_THANKS_AVATAR_BYTES {
    return None;
  }
  let mime = detect_qr_mime(ct.as_deref(), &bytes)?;
  use base64::Engine as _;
  let encoded = base64::engine::general_purpose::STANDARD.encode(&bytes);
  Some(format!("data:{mime};base64,{encoded}"))
}

fn resolve_thanks_avatar_url(entry: &RemoteThanksEntry, is_qq: bool) -> Option<String> {
  if let Some(u) = entry
    .avatar_url
    .as_deref()
    .map(str::trim)
    .filter(|s| !s.is_empty())
  {
    return Some(u.to_string());
  }
  if is_qq {
    if let Some(qq_num) = entry
      .qq
      .as_deref()
      .map(str::trim)
      .filter(|s| (5..=15).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_digit()))
    {
      return Some(format!("https://q1.qlogo.cn/g?b=qq&nk={qq_num}&s=100"));
    }
  }
  None
}

async fn resolve_thanks_entries(
  client: &reqwest::Client,
  entries: Vec<RemoteThanksEntry>,
  is_qq: bool,
) -> Vec<SpecialThanksItem> {
  use futures_util::stream::{self, StreamExt};

  let filtered: Vec<(usize, RemoteThanksEntry, Option<String>)> = entries
    .into_iter()
    .filter(|e| !e.name.trim().is_empty())
    .take(120)
    .enumerate()
    .map(|(idx, e)| {
      let url = resolve_thanks_avatar_url(&e, is_qq);
      (idx, e, url)
    })
    .collect();

  let mut results = stream::iter(filtered.into_iter().map(|(idx, entry, avatar_url)| {
    let cli = client.clone();
    async move {
      let avatar_data_url = fetch_avatar_image_data_url(&cli, avatar_url).await;
      let item = SpecialThanksItem {
        name: entry.name.trim().chars().take(40).collect(),
        avatar_data_url,
        note: entry
          .note
          .map(|s| s.trim().chars().take(80).collect::<String>())
          .filter(|s| !s.is_empty()),
      };
      (idx, item)
    }
  }))
  .buffer_unordered(8)
  .collect::<Vec<_>>()
  .await;

  results.sort_by_key(|(idx, _)| *idx);
  results.into_iter().map(|(_, item)| item).collect()
}

fn build_thanks_base(cfg: &RemoteThanksConfig, source: &str) -> SpecialThanksInfo {
  SpecialThanksInfo {
    title: cfg
      .title
      .as_deref()
      .map(str::trim)
      .filter(|s| !s.is_empty())
      .unwrap_or("特别感谢")
      .to_string(),
    subtitle: cfg
      .subtitle
      .as_deref()
      .map(str::trim)
      .filter(|s| !s.is_empty())
      .unwrap_or("感谢每一位赞赏与支持「叠号」的朋友")
      .to_string(),
    footer_tip: cfg
      .footer_tip
      .as_deref()
      .map(str::trim)
      .filter(|s| !s.is_empty())
      .unwrap_or("排名不分先后，名单持续更新中；头像与昵称从远端配置实时同步。")
      .to_string(),
    updated_at: cfg
      .updated_at
      .as_deref()
      .map(str::trim)
      .filter(|s| !s.is_empty())
      .map(ToString::to_string),
    qq: Vec::new(),
    wechat: Vec::new(),
    alipay: Vec::new(),
    binance: Vec::new(),
    source: source.to_string(),
  }
}

fn fallback_special_thanks() -> SpecialThanksInfo {
  #[cfg(not(test))]
  let cfg = RemoteThanksConfig::default();
  #[cfg(test)]
  let cfg = serde_json::from_str::<RemoteThanksConfig>(include_str!("../../thanks.json"))
    .unwrap_or_default();
  let mut info = build_thanks_base(&cfg, "fallback");
  let map_plain = |entries: Vec<RemoteThanksEntry>| {
    entries
      .into_iter()
      .filter(|e| !e.name.trim().is_empty())
      .take(120)
      .map(|e| SpecialThanksItem {
        name: e.name.trim().chars().take(40).collect(),
        avatar_data_url: None,
        note: e
          .note
          .map(|s| s.trim().chars().take(80).collect::<String>())
          .filter(|s| !s.is_empty()),
      })
      .collect()
  };
  info.qq = map_plain(cfg.qq);
  info.wechat = map_plain(cfg.wechat);
  info.alipay = map_plain(cfg.alipay);
  info.binance = map_plain(cfg.binance);
  info
}

fn parse_remote_thanks_config(val: serde_json::Value) -> Result<RemoteThanksConfig, String> {
  let inner = match val.get("thanks") {
    Some(v) if v.is_object() => v.clone(),
    _ => val,
  };
  serde_json::from_value::<RemoteThanksConfig>(inner)
    .map_err(|e| format!("解析特别感谢名单失败: {e}"))
}

async fn load_remote_special_thanks() -> Result<SpecialThanksInfo, String> {
  let override_url = std::env::var("MAAM_SPECIAL_THANKS_URL")
    .ok()
    .map(|v| v.trim().to_string())
    .filter(|v| !v.is_empty());

  let mut candidates: Vec<(String, &'static str)> = Vec::new();
  if let Some(url) = override_url {
    candidates.push((url, "remote"));
  } else {
    if let Some(url) = server_thanks_url() {
      candidates.push((url, "server"));
    }
    candidates.push((SPECIAL_THANKS_JSON_URL.to_string(), "remote"));
  }

  let client = build_http_client(
    &format!("multi-agent-account-manager/{}", env!("CARGO_PKG_VERSION")),
    6,
  )?;

  let mut last_err = "未能获取特别感谢名单".to_string();
  for (config_url, source_tag) in candidates {
    let Ok(parsed) = Url::parse(&config_url) else {
      last_err = "无效的特别感谢配置地址".to_string();
      continue;
    };
    if parsed.scheme() != "https" && !is_allowed_http_loopback(&parsed) {
      last_err = "仅支持 HTTPS 远程配置".to_string();
      continue;
    }

    let resp = match client.get(parsed).send().await {
      Ok(r) => r,
      Err(e) => {
        last_err = format!("拉取特别感谢名单失败: {e}");
        continue;
      }
    };
    if !resp.status().is_success() {
      last_err = format!("拉取特别感谢名单返回 {}", resp.status());
      continue;
    }
    let val = match resp.json::<serde_json::Value>().await {
      Ok(v) => v,
      Err(e) => {
        last_err = format!("解析特别感谢名单失败: {e}");
        continue;
      }
    };
    let cfg = match parse_remote_thanks_config(val) {
      Ok(c) => c,
      Err(e) => {
        last_err = e;
        continue;
      }
    };

    let mut info = build_thanks_base(&cfg, source_tag);
    let (qq, wechat, alipay, binance) = tokio::join!(
      resolve_thanks_entries(&client, cfg.qq, true),
      resolve_thanks_entries(&client, cfg.wechat, false),
      resolve_thanks_entries(&client, cfg.alipay, false),
      resolve_thanks_entries(&client, cfg.binance, false)
    );
    info.qq = qq;
    info.wechat = wechat;
    info.alipay = alipay;
    info.binance = binance;
    return Ok(info);
  }

  Err(last_err)
}

fn special_thanks_has_entries(info: &SpecialThanksInfo) -> bool {
  !info.qq.is_empty()
    || !info.wechat.is_empty()
    || !info.alipay.is_empty()
    || !info.binance.is_empty()
}

pub async fn fetch_special_thanks(force: bool) -> Result<SpecialThanksInfo, String> {
  let cache_lock = SPECIAL_THANKS_CACHE
    .get_or_init(|| async { tokio::sync::Mutex::new(None) })
    .await;
  if !force {
    let guard = cache_lock.lock().await;
    if let Some((fetched_at, ref cached)) = *guard {
      let ttl = if cached.source != "fallback" && special_thanks_has_entries(cached) {
        std::time::Duration::from_secs(600)
      } else {
        std::time::Duration::from_secs(30)
      };
      if fetched_at.elapsed() < ttl {
        return Ok(cached.clone());
      }
    }
  }

  let info = match load_remote_special_thanks().await {
    Ok(remote) => remote,
    Err(_) => fallback_special_thanks(),
  };
  let mut guard = cache_lock.lock().await;
  *guard = Some((std::time::Instant::now(), info.clone()));
  Ok(info)
}

#[cfg(test)]
mod tests {
  use super::*;

  use serde_json::{json, Value};

  const WINDOWS_SETUP: &str = "Diehao-1.0.2-b745c87-windows-x64-setup.exe";

  fn github_response(tag: &str, names: &[&str]) -> Value {
    let assets: Vec<_> = names.iter().map(|name| json!({
      "name": name,
      "browser_download_url": format!("{RELEASES_PAGE_URL}/download/{tag}/{name}"),
      "size": 5, "digest": format!("sha256:{}", sha256(b"setup")),
    })).collect();
    json!({
      "tag_name": tag, "html_url": format!("{RELEASES_PAGE_URL}/tag/{tag}"),
      "draft": false, "prerelease": false, "immutable": false,
      "body": "Windows release notes", "published_at": "2026-12-23T03:00:00Z", "assets": assets,
    })
  }

  fn github_release(tag: &str, names: &[&str]) -> GithubRelease {
    release_from_api(200, &github_response(tag, names).to_string()).unwrap().unwrap()
  }

  #[test]
  fn github_update_requires_a_digest_only_for_the_selected_package() {
    let mut response = github_response("v1.0.2", &[WINDOWS_SETUP, &format!("{WINDOWS_SETUP}.sha256")]);
    response.as_object_mut().unwrap().remove("immutable");
    response["assets"][1]["digest"] = Value::Null;
    let check = |raw: &Value| release_from_api(200, &raw.to_string()).unwrap().unwrap()
      .github_update("windows", "1.0.1");
    assert_eq!(check(&response).unwrap().unwrap().filename.as_deref(), Some(WINDOWS_SETUP));
    response["assets"][0]["digest"] = Value::Null;
    assert!(check(&response).is_err());
  }

  #[test]
  fn github_update_compares_versions_and_rechecks_the_installer() {
    let mut release = github_release("v1.0.2", &[&format!("{WINDOWS_SETUP}.sha256"), WINDOWS_SETUP]);
    let check = |release: &GithubRelease, current: &str| {
      release.github_update("windows", current).unwrap().unwrap()
    };
    let offer = check(&release, "1.0.1");
    assert!(offer.has_update);
    assert_eq!(offer.current_version, "1.0.1");
    assert_eq!(offer.latest_version, "1.0.2");
    assert_eq!(offer.release_notes, "Windows release notes");
    assert_eq!(offer.pub_date.as_deref(), Some("2026-12-23T03:00:00Z"));
    assert_eq!(offer.release_page_url, format!("{RELEASES_PAGE_URL}/tag/v1.0.2"));
    assert_eq!(offer.filename.as_deref(), Some(WINDOWS_SETUP));
    assert_eq!(offer.download_url, Some(format!("{RELEASES_PAGE_URL}/download/v1.0.2/{WINDOWS_SETUP}")));
    assert_eq!(offer.sha256, Some(sha256(b"setup")));
    assert_eq!(offer.size, Some(5));
    assert!(!check(&release, "1.0.2").has_update);
    assert!(!check(&release, "1.0.10").has_update);
    assert!(check(&github_release("v1.0.10", &[]), "1.0.9").has_update);

    let req = InstallUpdateRequest { version: offer.latest_version, download_url: offer.download_url.unwrap(),
      filename: offer.filename, sha256: offer.sha256 };
    validate_selection(&req, &check(&release, "1.0.1")).unwrap();
    assert!(validate_selection(&req, &check(&release, "1.0.2")).is_err());
    release.assets[1].digest = format!("sha256:{}", sha256(b"other"));
    assert!(validate_selection(&req, &check(&release, "1.0.1")).is_err());
  }

  #[test]
  fn github_update_selects_only_matching_platform_packages() {
    let dmg = "account-manager-macos-universal.dmg";
    let app = "account-manager-macos-universal.app.tar.gz";
    let release = github_release("v1.0.2", &[dmg, WINDOWS_SETUP, app]);
    let check = |api: &GithubRelease, platform: &str| api.github_update(platform, "1.0.1").unwrap().unwrap();
    assert_eq!(check(&release, "macos").filename.as_deref(), Some(app));
    assert_eq!(check(&github_release("v1.0.2", &[dmg]), "macos").filename.as_deref(), Some(dmg));
    for (platform, name, _, _) in TARGETS {
      if matches!(platform, "windows" | "android" | "ios") {
        assert_eq!(check(&github_release("v1.0.2", &[name]), platform).filename.as_deref(), Some(name));
      }
    }
    for page_only in [
      check(&release, "android"),
      check(&github_release("v1.0.3", &[WINDOWS_SETUP, "other.exe"]), "windows"),
    ] {
      assert!(page_only.has_update);
      assert!(page_only.release_page_url.starts_with(RELEASES_PAGE_URL));
      assert!(page_only.download_url.is_none() && page_only.filename.is_none()
        && page_only.sha256.is_none() && page_only.size.is_none());
    }
  }

  #[test]
  fn github_update_rejects_invalid_releases_and_assets() {
    let rejected = |api: &GithubRelease| assert!(api.github_update("windows", "1.0.1").is_err());
    for tag in ["v1.0.2-rc.1", "v1.0.2+build.2", "v01.0.2", "v1.0", "v"] {
      rejected(&github_release(tag, &[WINDOWS_SETUP]));
    }
    rejected(&github_release("v1.0.2", &[WINDOWS_SETUP, "account-manager-windows-x64-setup.exe"]));
    let release = || github_release("v1.0.2", &[WINDOWS_SETUP]);
    let mut api = release();
    api.draft = true;
    rejected(&api);
    api.draft = false;
    api.prerelease = true;
    rejected(&api);
    api.prerelease = false;
    api.html_url = api.html_url.replace("Z-M-Huang", "ldjx7");
    rejected(&api);
    let mut api = release();
    api.assets[0].browser_download_url = api.assets[0].browser_download_url.replace("Z-M-Huang", "ldjx7");
    rejected(&api);
    let mut api = release();
    api.assets[0].size = 0;
    rejected(&api);
    let mut api = release();
    api.assets[0].digest.clear();
    rejected(&api);
  }

  fn fixture(change: impl FnOnce(&mut Value, &mut Value)) -> (GithubRelease, SignedMetadata, String) {
    let tag = "fork-v1.0.0";
    let page = format!("{RELEASES_PAGE_URL}/tag/{tag}");
    let mut release = GithubRelease {
      tag_name: tag.into(), html_url: page.clone(), draft: false, prerelease: false,
      body: None, published_at: None,
      immutable: true, assets: vec![],
    };
    let mut add = |name: &str, body: &str| {
      let url = format!("{RELEASES_PAGE_URL}/download/{tag}/{name}");
      release.assets.push(GithubAsset {
        name: name.into(), browser_download_url: url.clone(),
        size: body.len() as u64, digest: format!("sha256:{}", sha256(body.as_bytes())),
      });
      url
    };
    let mut files = vec![];
    let mut platforms = json!({});
    for (key, name, id, signing) in TARGETS {
      let mut item = json!({"platform":key,"filename":name,"size":1,"sha256":sha256(b"x"),"id":id,"signing":signing});
      files.push(item.clone());
      item["url"] = json!(add(name,"x"));
      platforms[key] = item;
    }
    for name in ["SHA256SUMS", "source.tar.gz", "notices.zip", "corresponding-source.zip"] {
      add(name,"x");
      files.push(json!({"platform":"source","filename":name,"size":1,"sha256":sha256(b"x"),"id":"source","signing":"unsigned"}));
    }
    let mut m = json!({"version":"1.0.0","build":10002,"source":"a".repeat(40),"tag":tag,
      "candidate":"fork-v1.0.0-rc.1","notes":"omitted-test-marker","pub_date":"2026-12-20",
      "release_page_url":page,"platforms":platforms});
    let mut r = json!({"repository":REPOSITORY,"tag":m["candidate"],"version":m["version"],"build":10002,
      "source":m["source"],"verified":true,"certificate":"c".repeat(64),"files":files});
    change(&mut m,&mut r);
    let receipt = r.to_string();
    if m.get("receipt_sha256").is_none() {
      m["receipt_sha256"] = json!(sha256(receipt.as_bytes()));
    }
    let manifest = m.to_string();
    let signed = std::process::Command::new("node")
      .current_dir(env!("CARGO_MANIFEST_DIR"))
      .args(["--input-type=module","-e",r#"
        import {generateKeyPairSync} from 'node:crypto'
        import {signer} from '../scripts/release/signatures.mjs'
        const pins={}, signatures={}
        for(const [role,bytes] of [['stable',process.argv[1]],['candidate',process.argv[2]]]) {
          const {privateKey,publicKey}=generateKeyPairSync('ed25519')
          pins[role]=publicKey.export({format:'jwk'}).x
          signatures[role]=signer(publicKey,privateKey.export({format:'pem',type:'pkcs8'}),role)(bytes)
        }
        console.log(JSON.stringify({pins,signatures}))
      "#,&manifest,&receipt]).output().unwrap();
    assert!(signed.status.success(),"Node fixture signing failed");
    let data: Value = serde_json::from_slice(&signed.stdout).unwrap();
    let stable_signature = data["signatures"]["stable"].as_str().unwrap().to_owned();
    let candidate_signature = data["signatures"]["candidate"].as_str().unwrap().to_owned();
    add("latest.json.sig",&stable_signature);
    add("receipt.json.sig",&candidate_signature);
    add("latest.json",&manifest);
    add("receipt.json",&receipt);
    (release,SignedMetadata { manifest,receipt,stable_signature,candidate_signature },data["pins"].to_string())
  }

  #[test]
  fn fork_channel_rejects_foreign_or_unpublished_releases() {
    assert_eq!(GITHUB_LATEST_API_URL,
      "https://api.github.com/repos/Z-M-Huang/multi-agent-account-manager/releases/latest");
    let (mut api, docs, pins) = fixture(|_,_| {});
    let op = uuid::Uuid::new_v4();
    assert!(api.github_update("windows", "0.9.6").unwrap().is_none());
    let check = |api: &GithubRelease| evaluate(api,&docs,&pins,"windows","0.9.6",0,&op);
    let offer = check(&api).unwrap();
    assert!(offer.has_update);
    assert_eq!(offer.latest_version, "1.0.0+build.10002");
    assert_eq!(offer.release_page_url,
      "https://github.com/Z-M-Huang/multi-agent-account-manager/releases/tag/fork-v1.0.0");
    let mut request = InstallUpdateRequest {version:offer.latest_version.clone(),
      download_url:offer.download_url.clone().unwrap(),filename:offer.filename.clone(),sha256:offer.sha256.clone()};
    request.download_url = request.download_url.replace("Z-M-Huang", "ldjx7");
    assert!(validate_selection(&request,&offer).is_err());
    api.draft = true;
    assert!(check(&api).is_err());
    api.draft = false;
    api.prerelease = true;
    assert!(check(&api).is_err());
    api.prerelease = false;
    api.immutable = false;
    assert!(check(&api).is_err());
    api.immutable = true;
    let original = api.html_url.clone();
    api.html_url = original.replace("Z-M-Huang","ldjx7");
    assert!(check(&api).is_err());
    api.html_url = original;
    let asset = &mut api.assets[0];
    asset.browser_download_url = asset.browser_download_url.replace("Z-M-Huang","ldjx7");
    assert!(check(&api).is_err());
    let (other, docs, pins) = fixture(|_,r| r["repository"]=json!("ldjx7/multi-agent-account-manager"));
    assert!(evaluate(&other,&docs,&pins,"macos","0.9.6",0,&op).is_err());
  }

  #[test]
  fn stable_only_and_fresh_selection() {
    let op = uuid::Uuid::new_v4();
    let check = |(api,m,r): &(GithubRelease,SignedMetadata,String)| evaluate(api,m,r,"android","1.0.0",10001,&op);
    let mut valid = fixture(|_,_| {});
    let latest = check(&valid).unwrap();
    assert!(latest.has_update);
    assert!(!newer("1.0.0",10002,"1.0.0",10002).unwrap());
    assert!(!newer("1.0.0",10003,"1.0.0",10002).unwrap());
    assert!(newer("0.9.5",10003,"1.0.0",10002).unwrap());
    let mut req = InstallUpdateRequest {version:latest.latest_version.clone(),
      download_url:latest.download_url.clone().unwrap(),filename:latest.filename.clone(),sha256:latest.sha256.clone()};
    validate_selection(&req,&latest).unwrap();
    req.version = "1.0.0+build.10001".into();
    assert!(validate_selection(&req,&latest).is_err());
    assert!(release_from_api(404,"").unwrap().is_none());
    assert!(release_from_api(403,"").is_err());
    assert!(check(&fixture(|_,r| r["build"] = json!(10001))).is_err());
    assert!(check(&fixture(|m,_| m["platforms"]["android"]["signing"] = json!("unsigned"))).is_err());
    assert!(check(&fixture(|m,_| m["platforms"]["ios"]["url"] = json!("https://example.org"))).is_err());
    valid.0.assets[0].digest.clear();
    assert!(check(&valid).is_err());
    let mut altered = fixture(|_,_| {});
    altered.1.manifest.push(' ');
    assert!(check(&altered).unwrap_err().contains("expected"));
  }

  #[test]
  fn authenticated_metadata_required() {
    let op = uuid::Uuid::new_v4();
    let (mut api,mut docs,pins) = fixture(|_,_| {});
    let check = |api: &GithubRelease,docs: &SignedMetadata,pins: &str| evaluate(api,docs,pins,"windows","1.0.0",10001,&op);
    assert!(check(&api,&docs,r#"{"candidate":"","stable":""}"#).is_err());
    let keys: UpdateKeys = serde_json::from_str(&pins).unwrap();
    let swapped = json!({"candidate":keys.stable,"stable":keys.candidate}).to_string();
    assert!(check(&api,&docs,&swapped).unwrap_err().contains("role=stable"));
    for (name,role) in [("receipt.json","candidate"),("latest.json","stable")] {
      let text = if role=="stable" { &mut docs.manifest } else { &mut docs.receipt };
      let original = text.clone();
      text.push(' ');
      let asset = api.assets.iter_mut().find(|a| a.name==name).unwrap();
      asset.size = text.len() as u64;
      asset.digest = format!("sha256:{}",sha256(text.as_bytes()));
      assert!(check(&api,&docs,&pins).unwrap_err().contains(&format!("role={role}")));
      if role=="candidate" {
        docs.receipt = original;
        let asset = api.assets.iter_mut().find(|a| a.name==name).unwrap();
        asset.size = docs.receipt.len() as u64;
        asset.digest = format!("sha256:{}",sha256(docs.receipt.as_bytes()));
      }
    }
    api.assets.retain(|a| a.name!="latest.json.sig");
    assert!(api.validate().is_err());
    let (api,docs,pins) = fixture(|m,_| m["receipt_sha256"]=json!("0".repeat(64)));
    assert!(check(&api,&docs,&pins).unwrap_err().contains("receipt digest mismatch"));
  }

  #[test]
  fn diagnostic_export() {
    let tmp = tempfile::tempdir().unwrap();
    crate::observability::init(tmp.path().join(crate::APP_ID));
    let op = uuid::Uuid::new_v4();
    let start = std::time::Instant::now();
    let first = uuid::Uuid::new_v4();
    log_check_start(&first,"windows","1.0.0",10001);
    assert!(checked_response(&first,404,"omitted-test-marker").unwrap().is_none());
    log_check_start(&op,"windows","1.0.0",10001);
    let (api,m,r) = fixture(|m,_| m["build"] = json!("omitted-test-marker"));
    let result = evaluate(&api,&m,&r,"windows","1.0.0",10001,&op);
    assert!(result.is_err());
    record_outcome(&op,"check",start,&result);
    let (logs,_) = crate::observability::read_sanitized_logs(256*1024);
    let lines: Vec<_> = logs.lines().filter(|line| line.contains(&op.to_string())).collect();
    assert!(logs.lines().any(|line| line.contains(&first.to_string()) && line.contains("[WARN]") && line.contains("HTTP 404")));
    assert!(lines.iter().any(|line| line.contains("platform=windows version=1.0.0 build=10001") && line.contains(GITHUB_LATEST_API_URL)));
    assert!(lines.iter().any(|line| line.contains("[ERROR]") && line.contains("stage=check failed ms=")
      && line.contains("invalid latest.json") && line.contains("field=build") && line.contains("Correct release metadata")));
    assert!(!logs.contains("omitted-test-marker"));
    println!("{logs}");
  }

  #[cfg(target_os = "macos")]
  #[test]
  fn fork_identity_rejects_other_bundle() {
    let tmp = tempfile::tempdir().unwrap();
    let app = tmp.path().join("Diehao.app");
    std::fs::create_dir_all(app.join("Contents")).unwrap();
    for id in ["com.ldjx.accountmanager",crate::FORK_ID] {
      std::fs::write(app.join("Contents/Info.plist"),format!("<plist><dict><key>CFBundleIdentifier</key><string>{id}</string></dict></plist>")).unwrap();
      assert_eq!(require_fork_bundle(&app).is_ok(),id == crate::FORK_ID);
    }
  }

  #[test]
  fn parse_special_thanks_and_qq_avatar_fallback() {
    let raw = r#"{
      "title": "特别感谢",
      "qq": [{ "name": "QQ赞赏者B", "qq": "12345678" }],
      "wechat": [{ "name": "微信赞赏者A", "avatarUrl": "https://example.com/a.png", "note": "加油" }],
      "alipay": [{ "name": "支付宝赞赏者D", "avatarUrl": "https://example.com/d.png" }],
      "binance": [{ "name": "币安赞赏者C" }]
    }"#;
    let cfg: RemoteThanksConfig = serde_json::from_str(raw).expect("parse thanks json");
    assert_eq!(cfg.qq.len(), 1);
    assert_eq!(cfg.wechat.len(), 1);
    assert_eq!(cfg.alipay.len(), 1);
    assert_eq!(
      resolve_thanks_avatar_url(&cfg.qq[0], true).as_deref(),
      Some("https://q1.qlogo.cn/g?b=qq&nk=12345678&s=100")
    );
    assert_eq!(
      resolve_thanks_avatar_url(&cfg.wechat[0], false).as_deref(),
      Some("https://example.com/a.png")
    );
    assert_eq!(
      resolve_thanks_avatar_url(&cfg.alipay[0], false).as_deref(),
      Some("https://example.com/d.png")
    );
    assert_eq!(resolve_thanks_avatar_url(&cfg.binance[0], false), None);

    let fb = fallback_special_thanks();
    assert_eq!(fb.title, "特别感谢");
    assert_eq!(fb.source, "fallback");

    let wrapped = serde_json::json!({
      "ok": true,
      "version": 2,
      "thanks": {
        "title": "特别感谢",
        "qq": [{ "name": "QQ朋友", "qq": "10001" }],
        "wechat": [],
        "alipay": [{ "name": "支付宝朋友", "avatarUrl": "data:image/png;base64,AAA" }],
        "binance": []
      }
    });
    let parsed_wrapped = parse_remote_thanks_config(wrapped).expect("parse wrapped thanks");
    assert_eq!(parsed_wrapped.qq.len(), 1);
    assert_eq!(parsed_wrapped.alipay.len(), 1);

    let flat: serde_json::Value = serde_json::from_str(raw).expect("flat json");
    let parsed_flat = parse_remote_thanks_config(flat).expect("parse flat thanks");
    assert_eq!(parsed_flat.wechat.len(), 1);
  }
}
