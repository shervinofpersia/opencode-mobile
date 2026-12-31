# SHΞN Tuning pack — embedded Android_Opencode_Tuning

The SHΞN release embeds a text-only snapshot of
[Android_Opencode_Tuning](https://github.com/shervinofpersia/Android_Opencode_Tuning)
so the bundled skills and setups travel with the app instead of being a
separate download. This document describes what is embedded and how it is
installed; it does not change any build behaviour by itself.

## Snapshot

| | |
| --- | --- |
| Source repo | `github.com/shervinofpersia/Android_Opencode_Tuning` |
| Source commit | `0c2377fbd83643a2836ab3519b2e55c2df43fc7e` |
| Asset | `android/app/src/main/assets/shen-tuning.zip` (both flavors) |
| Manifest | `android/app/src/main/assets/shen-tuning.json` |
| Files | 91 |
| Uncompressed size | 653,526 bytes |
| Zip size | 308,638 bytes |
| Zip SHA-256 | `3b8354c78a39b946643a81e2ef783aa6d391dba3d1931f0e9348d147223fca6d` |

The zip is deterministic: entries are sorted, all timestamps are fixed to
2026-01-01, and compression is DEFLATE level 9, so rebuilding the same
snapshot produces byte-identical output. Entries live under a single
`tuning/` root (`tuning/skills/…`, `tuning/setups/…`,
`tuning/strategies/…`, `tuning/README.md`, `tuning/LICENSE`). The manifest
records the source repo/commit, file count, uncompressed size, the skill and
setup lists, and the zip SHA-256; the app verifies that checksum before
extracting the pack.

## What's embedded

- **17 skills** under `tuning/skills/` (plus `tuning/skills/README.md`):
  `agent-harness-construction`, `android-clean-architecture`, `beatapi`,
  `belendershen`, `coding-standards`, `iterative-retrieval`, `keybank`,
  `kotlin-patterns`, `muse-link`, `oh-my-access`, `portable-android-build`,
  `shen-autoconfig`, `shen-vless`, `shen-voice-line-bypass`, `skill-scout`,
  `team-work`, `termufix-operator`.
- **7 setups** under `tuning/setups/` (plus `tuning/setups/README.md`):
  `belendershen`, `keybank`, `opencode-watchdog`, `rtl-chat`, `shen-vless`,
  `terminux-charcoal-theme`, `termunix-skin`.
- **Strategies**: `tuning/strategies/README.md` and
  `tuning/strategies/provider-config-template.md`.
- **Root docs**: `tuning/README.md` and `tuning/LICENSE`.

Deliberately **excluded** from the embedded snapshot: banner images
(`assets/*.png`), the prebuilt keybank distribution tarball
(`setups/keybank/dist/*.tar.gz`), and the tuning repo's root `install.sh`.
The pack is text only — no binaries ship inside it.

### Belendershen is on-demand

Belendershen is embedded as skill + setup text only, with no binary. Its
engine is fetched/built on demand, with the user's permission, when the
skill or setup is actually used, following
`tuning/setups/belendershen/README.md` in the pack. Nothing is downloaded
just because the pack is present.

## Full flavor: auto-install into the embedded HOME

In the Full flavor (embedded server), the app extracts the pack to app
storage (`files/tuning-<sha12>/`, keyed by the zip checksum) and, before
launching the embedded server, copies it into the embedded HOME's OpenCode
config directory (`ShenTuning.installIntoEmbeddedHome`):

- `tuning/skills/<name>/` → `$HOME/.config/opencode/skills/<name>/`, so the
  embedded agent discovers the skills natively.
- `tuning/setups/<name>/` → `$HOME/.config/opencode/shen-setups/<name>/`,
  for the agent to run when asked.
- `tuning/strategies/` → `$HOME/.config/opencode/shen-strategies/`.

Existing user files win: a skill or setup already present on-device (for
example one the user edited) is never overwritten; only missing items are
added.

## Universal flavor / external server

The Universal flavor is client-only, so it cannot inject skills into a
remote server by itself. The same pack is extracted to app storage and the
Servers screen explains how to install it on the external server. In short,
on the machine running the external OpenCode server:

1. Copy the pack's `skills/` into `~/.config/opencode/skills/` on that
   machine (or clone Android_Opencode_Tuning there at the source commit
   above and use its `skills/` directory).
2. Copy `setups/` and `strategies/` alongside, and follow each setup's own
   README in the pack — in particular `setups/keybank/README.md` for the
   keybank (oc-keybank) plugin that provides multi-account key rotation on
   that server.
3. Restart/reload the external server so it discovers the new skills.

Users supply their own officially obtained accounts/keys for keybank; no
keys are embedded in the pack.

## ⚠️ Relay secret must be rotated

In the source snapshot, `skills/shen-voice-line-bypass/assets/cf-gemini-relay.mjs`
contained a real-looking `SECRET` value committed in the public tuning
repository. That value has been **redacted to `__RELAY_SECRET__`** in the
embedded copy, and the whole embedded set was secret-scanned clean
(0 non-benign hits) before packaging.

Redaction here does not undo the public exposure: the original value is
still in the public repository (and its history), so it must be treated as
compromised. Before relying on the voice relay:

- Rotate/replace the relay secret with a fresh, private value.
- Update the deployed Cloudflare relay worker and the voice gateway config
  to use the new value.
- Anyone deploying their own relay must set their own secret in place of
  `__RELAY_SECRET__` and never commit it.

## Updating the snapshot

To refresh the pack: take a new text-only snapshot of
Android_Opencode_Tuning, re-apply the relay-secret redaction, re-run the
secret scan (0 non-benign hits required), rebuild the deterministic zip,
and update `shen-tuning.json` (source commit, counts, sizes, SHA-256) and
the table above in the same change.
