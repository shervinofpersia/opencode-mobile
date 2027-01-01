# OpenCode SHΞN™ shen-v0.9.19.2

Android 11+ (API 30) fork of upstream `android/v0.9.19` — now with the
complete **Android OpenCode Tuning** collection built into the app and
**multi-account key-bank rotation** for your own OpenCode accounts.

**☬ Exclusive SHΞN™ made**

## Which file should I download?

|  | **Full** (embedded server) | **Universal** (client only) |
| --- | --- | --- |
| File | `OpenCode-SHEN-0.9.19-shen.2-full-arm64-v8a.apk` | `OpenCode-SHEN-0.9.19-shen.2-universal.apk` |
| CPU | arm64-v8a only (64-bit ARM) | All ABIs, incl. armeabi-v7a and x86 / x86_64 |
| Server | Built in — auto-connects locally on `127.0.0.1`, no Termux/PC needed | External server only (PC or Termux), as before |
| External server | ✅ Still fully supported — switch local ⇄ external | ✅ Supported, as before |
| Tuning skills | Auto-installed into the embedded server on first launch | Pack included, with in-app guidance for your external server |
| Key Bank | Rotation runs inside the embedded server | Plugin + setup included for install on your external server |

Not sure about your CPU? Check **Supported ABIs** in a device-info app
(e.g. CPU-Z), or run `adb shell getprop ro.product.cpu.abilist`. If
`arm64-v8a` is listed, you can use Full; if you only see `armeabi-v7a`,
download Universal.

**Updating from shen-v0.9.19.1 (or any earlier `shen-v*`):** install either
flavor **over** the existing app — same package
(`ai.opencode.mobilecode.shen`), same signing key, higher version code
(91920). No uninstall, and your data, saved external servers and pairing
are kept. Both flavors carry the same version code, so switching flavor
is never a downgrade.

> **Hybrid by design.** Sessions from the embedded server and from your
> external servers are shown together in a single list. That behaviour is
> kept as a SHΞN patch even where upstream moves to a single-server list.

## What's new in this release

### Android OpenCode Tuning, built in

The complete [Android_Opencode_Tuning](https://github.com/shervinofpersia/Android_Opencode_Tuning)
collection is embedded directly in the app (under 1 MB). No separate
downloads and no manual installation: in the Full flavor the skills and
setups are installed into the embedded server's configuration before
launch, and anything you have already edited on-device is never
overwritten. The Universal flavor carries the same pack and explains how
to install it on your external server.

**Included skills (17):**

- `agent-harness-construction` — build your own agent harnesses
- `android-clean-architecture` — clean Android architecture patterns
- `beatapi` — API integration toolkit
- `belendershen` — headless 3D modeling (engine installed on demand, see below)
- `coding-standards` — consistent, professional code
- `iterative-retrieval` — deep, iterative information retrieval
- `keybank` — multi-account key rotation and failover
- `kotlin-patterns` — idiomatic Kotlin patterns
- `muse-link` — connect your agents to each other
- `oh-my-access` — extended access tooling (OMA)
- `portable-android-build` — clean, Play Protect-friendly Android release builds
- `shen-autoconfig` — automatic OpenCode configuration
- `shen-vless` — VLESS proxy setup for restricted networks
- `shen-voice-line-bypass` — live voice calls powered by Gemini Live
- `skill-scout` — discover and install new skills
- `team-work` — coordinated multi-agent workflows
- `termufix-operator` — Termux repair and operation

**Included setups (7):** `belendershen`, `keybank`, `opencode-watchdog`,
`rtl-chat`, `shen-vless`, `terminux-charcoal-theme`, `termunix-skin` —
plus the provider-config-template strategy.

**Belendershen is on demand.** Only its skill and setup ship in the app;
the 3D engine itself is downloaded and installed only when actually
needed and only with your permission, so the app does not grow for a
feature you may never use.

### SHΞN Key Bank — multi-account rotation

Add as many of your own official OpenCode accounts as you have, from the
**SHΞN Key Bank** card on the Servers screen. When one account's credit
or quota runs out, the app automatically continues on the next account —
inside the same session, with no reset and no interruption. Exhausted
accounts cool down and return to the pool when their credit is back.

- Rotation runs as a server-side plugin in the embedded server (Full);
  for an external server, the same plugin and setup are included for
  install on that server.
- Keys stay on your device in app-private storage, are shown masked in
  the UI, and are never sent anywhere except to OpenCode itself.
- Your signed-in account is used first; added accounts follow in order.

### Kept from shen-v0.9.19.1

- **Embedded OpenCode server (Full flavor)** with the near-Termux
  runtime: bash + toybox core tools, git with HTTPS, curl, ripgrep,
  Bun/Node and Python with pip. The agent can download and install
  JavaScript and Python packages.
- **External servers** (PC or Termux) work exactly as before in both
  flavors, with saved servers and pairing preserved across the update.
- **Hybrid multi-server session list** — embedded and external sessions
  side by side.
- Third-party notices for the bundled runtime are in
  [`THIRD_PARTY_NOTICES.md`](https://github.com/shervinofpersia/opencode-mobile/blob/shen/android11/THIRD_PARTY_NOTICES.md)
  (also shipped in the Full APK assets).

## Architecture and permissions

Full requires **arm64-v8a**; Universal covers every ABI including 32-bit
ARM and x86/x86_64. Both need **Android 11 (API 30)+** and install
side-by-side with the official app. The embedded server binds loopback
only (`127.0.0.1`, ephemeral port, random per-boot password) and runs
under a foreground service with an ongoing notification and Stop action.
Microphone/camera/location are upstream features, requested at runtime
only when used.

## Known limitations

- **Embedded server is arm64-only.** 32-bit and x86 devices: use
  Universal with an external server.
- **The runtime is not full Termux.** It runs as the app's UID (no
  root), has no full Termux `pkg` repository and no Termux:API;
  interactive full-screen terminal programs may misbehave, ordinary
  commands run fine.
- **Full is a large download** (server + runtime bundled). Universal
  stays the small, client-only option.
- **Play Protect may warn** about the app. The signing certificate has
  few installs and little reputation history; the same key is kept
  across releases (that is what enables in-place updates) and the
  warning fades with distribution. Download only from this release and
  verify the checksums below. No bypass tricks are used.
- Push notifications are registered against upstream's Firebase
  project/package and may not arrive on this side-by-side build.
- Per-app language switching needs Android 13+; below that the picker is
  browse-only.
- Verified App Links belong to the official package and may show a
  chooser; the `opencode://` scheme still opens this app directly.

## Checksums

Verify your download against `SHA256SUMS.txt` attached to this release.

Signing certificate SHA-256 fingerprint (same key as previous `shen-v*`
releases):

```
c8f0e37134c3eddd2f439b97df875b888be922a9ce60ea6e5434c6357fc612a8
```

CI verifies this fingerprint on both APKs before publishing.

**☬ Exclusive SHΞN™ made**
