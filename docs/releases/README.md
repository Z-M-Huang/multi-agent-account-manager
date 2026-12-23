# Testing and stable releases

[Home](../../README.md) · [简体中文](README.zh-CN.md)

Automated publishing is disabled. [Issue #4](https://github.com/Z-M-Huang/multi-agent-account-manager/issues/4) tracks production Android signing and upgrade checks. Every PR merged to main, including documentation, triggers verification. Run Build installers manually on main for a dry run. Ordinary verification and dry runs upload nothing. The unsigned Android release APK cannot be installed. A disposable key signs only a copy. macOS uses ad hoc signing, Windows is unsigned and iOS requires self-signing. The browser companion ships separately.

For a manual Windows release, run **Build installers** on `main` with `windows_version` set to the version (e.g. `1.0.2`) and `source` set to the full merge SHA. CI retains only the tested unsigned Windows installer for one day. Verify the commit, version and SHA-256 against the build log before publishing manually. This workflow does not publish a release.

## Before activation

1. Complete the [distribution review](../licensing/README.md). On Windows, upgrade upstream in place and verify that one Diehao entry remains and existing accounts open. On other platforms, verify separate installation and data. Check relaunch, sign-in conflicts, same-version upgrades and uninstall on devices. Exclude private overlays.
2. Protect main and tags. Review old branches and historical workflows. Have an administrator enable and record immutable releases. Keep administration access outside Actions.
3. Put the four secrets below only in a main-restricted fork-signing environment. Set the two repository variables to lowercase SHA-256 values for the certificate and clearance file. Treat intermediate artifacts as public. Retain them for one day.
4. Set FORK_RELEASES_ENABLED to true only after separate approval. Missing prerequisites block publication.

```text
ANDROID_KEYSTORE_BASE64
ANDROID_KEYSTORE_PASSWORD
ANDROID_KEY_ALIAS
ANDROID_KEY_PASSWORD

ANDROID_CERT_SHA256
FORK_CLEARANCE_SHA256
```

## Operate the channel

Source checkouts track upstream 0.9.12. The updater checks the latest published stable release in [this repository](https://github.com/Z-M-Huang/multi-agent-account-manager/releases). If your installed version reports `Wrong stable tag prefix` or still checks upstream, install a build containing this fix manually once.

- For `v1.0.2` and other `vX.Y.Z` tags, every build compares the version numbers and reads the release notes and packages from GitHub. Use the workflow’s platform filename or a versioned name such as `Diehao-1.0.2-b745c87-windows-x64-setup.exe`. Without a matching package, the app links to the release page. Before installing, the app rechecks the selection. On Windows it verifies the downloaded size and SHA-256 against GitHub. This trusts the repository’s release publishers, who can replace both the installer and its digest, even when the app has signing keys configured.
- The automated channel uses separate tags such as `fork-v1.0.0` and displays v1.0.0. It requires an immutable release and both signatures described below. A failed signature check stops the update.

Build numbers are 10000 plus first-parent distance from 905958d. The RC suffix is distance from the preceding boundary minus one. Gaps are normal. Stable advances the patch. A maintainer can choose a higher release_base on main with start-prerelease.yml. In release.yml enter source_rc such as fork-v1.0.0-rc.2. Only the newest verified build on the active line can advance. Promotion reuses its files. The updater reads only this fork’s stable channel.

The writer queue accepts 100 pending runs. Reconcile merged PRs, SHAs, run IDs, attempts and drafts. Dispatch release-rc.yml on main with pr and merge only for missing work. Stop on conflicting hashes, lost proof or inconsistent immutability. Never move tags or overwrite assets. The separate manual sync image requires FORK_DOCKER_CLEARED_SHA equal to the main SHA and version_tag such as v1.2.3. Latest is optional. Deployment examples reference upstream images.

## Diagnose failures

Filter Actions job logs by merge SHA and attempt within 90 days. In Settings choose Export local logs and filter by operation ID. Collect before rotation, as the export includes only the 256 KiB tail. Reconstruct source, expected and observed values, elapsed time, result and remedy. Missing records leave the outcome uncertain.

```sh
gh run view RUN_ID --repo Z-M-Huang/multi-agent-account-manager --log | rg -F 'release'
rg -F '[updater]' diehao-diag-*.txt | rg -F 'op=ID'
rg -F '[identity]' diehao-diag-*.txt | rg -F 'op=ID'
```

## Update signatures

Before activation, provision two different Ed25519 key pairs offline. Commit only their public JWK `x` values (32 bytes, unpadded base64url) in `scripts/release/update-keys.json` under `candidate` and `stable`. Review the change and renew clearance. Empty pins allow verification builds but prevent automated publication and `fork-v` update offers.

Keep each PKCS#8 PEM private key in its own protected GitHub environment restricted to main. Put `CANDIDATE_ED25519_PRIVATE_KEY` in `fork-candidate-signing` and `STABLE_ED25519_PRIVATE_KEY` in `fork-stable-signing`. Require maintainer approval for stable signing. Never expose these keys to PRs. Android signing remains separate.

The candidate signs the exact bytes of `receipt.json`. Promotion verifies that signature and the files, then signs `latest.json` including the receipt SHA-256. Both detached `.sig` files use standard base64. The app verifies both roles before offering and installing. On mismatch stop publication, check the pinned keys and original assets, and keep existing releases intact. For a lost or compromised key, disable publishing, revoke access and distribute a separately verified build with reviewed replacement pins. Reconcile history before reactivation.
