# OpenCode SHΞN™ shen-v0.9.19.1

Android 11+ (API 30) fork of upstream `android/v0.9.19` — now in **two
flavors**, and the Full flavor runs the OpenCode server **on the phone**.

**☬ Exclusive SHΞN™ made**

## Which file should I download?

|  | **Full** (embedded server) | **Universal** (client only) |
| --- | --- | --- |
| File | `OpenCode-SHEN-0.9.19-shen.1-full-arm64-v8a.apk` | `OpenCode-SHEN-0.9.19-shen.1-universal.apk` |
| Size | 200,775,394 bytes (≈192 MiB) | 51,267,815 bytes (≈49 MiB) |
| CPU | arm64-v8a only (64-bit ARM) | All ABIs, incl. armeabi-v7a and x86 / x86_64 |
| Server | Built in — auto-connects locally on `127.0.0.1`, no Termux/PC needed | External server only (PC or Termux), as before |
| External server | ✅ Still fully supported — switch local ⇄ external | ✅ Supported, as before |

Not sure about your CPU? Check **Supported ABIs** in a device-info app
(e.g. CPU-Z), or run `adb shell getprop ro.product.cpu.abilist`. If
`arm64-v8a` is listed, you can use Full; if you only see `armeabi-v7a`,
download Universal.

**Updating from shen-v0.9.18.1 (or any earlier `shen-v*`):** install either
flavor **over** the existing app — same package
(`ai.opencode.mobilecode.shen`), same signing key, higher version code. No
uninstall, and your data, saved external servers and pairing are kept.
Both flavors carry versionCode 91901, so switching flavor is never a downgrade.

> **External servers are not going anywhere.** In both flavors, connecting
> to OpenCode on your computer or in Termux works exactly as it did before.
> The embedded server in Full is an extra option: you choose whether a
> session runs on the local server or on one of your saved external servers.


## 📱 روی گوشی واقعی

<table>
  <tr>
    <td align="center" width="50%">
      <img src="https://raw.githubusercontent.com/shervinofpersia/opencode-mobile/shen/android11/docs/screenshots/settings-loopback.jpg" width="360" alt="Settings — This phone (SHΞN), 127.0.0.1 Loopback, 7 ms"><br>
      <b>سرور لوکال، بی‌نیاز از Termux</b> — This phone (SHΞN) روی 127.0.0.1 با پینگ ۷ میلی‌ثانیه
    </td>
    <td align="center" width="50%">
      <img src="https://raw.githubusercontent.com/shervinofpersia/opencode-mobile/shen/android11/docs/screenshots/this-phone-connected.jpg" width="360" alt="This phone (SHΞN) Connected, diagnostics all green, OpenCode v2.7.0"><br>
      <b>تشخیص اتصال، همه سبز</b> — Connected و سرور OpenCode v2.7.0 روی خود گوشی
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="https://raw.githubusercontent.com/shervinofpersia/opencode-mobile/shen/android11/docs/screenshots/models-local.jpg" width="360" alt="Model picker with free models on the local server"><br>
      <b>مدل‌ها روی سرور لوکال</b> — مدل‌های رایگان مستقیم از داخل اپ
    </td>
    <td align="center" width="50%">
      <img src="https://raw.githubusercontent.com/shervinofpersia/opencode-mobile/shen/android11/docs/screenshots/language-persian.jpg" width="360" alt="Language settings with فارسی in Suggested"><br>
      <b>پشتیبانی فارسی</b> — فارسی در زبان‌های پیشنهادی
    </td>
  </tr>
</table>

## SHΞN changes in this release

- **Embedded OpenCode server (Full flavor).** The server runs inside the
  app and the client auto-connects to it on `127.0.0.1`. Open the app and
  start working — no Termux, no computer, nothing else to install.
- **Near-Termux runtime (Full flavor).** bash + toybox core tools, git 2.98
  with HTTPS, curl, ripgrep, Bun 1.4.4 / Node (npm included), and Python
  3.14 with pip. The agent can write and run its own Python/JavaScript and
  download/install packages (`bun install`, `npm install`, `pip install`).
  Workspace lives in app storage; shared storage is only used with your
  permission.
- **Two flavors, one app.** Full (arm64-v8a, embedded server) and Universal
  (all ABIs, client only) share the same package name and signing key, so
  either one updates an existing install in place.
- **Upstream sync to `android/v0.9.19`** (clean rebase of the SHΞN branch),
  with the usual SHΞN Android 11+ compatibility guards (API 31–33 calls
  version-checked with fallbacks).
- **Third-party notices** for the bundled runtime are in
  [`THIRD_PARTY_NOTICES.md`](https://github.com/shervinofpersia/opencode-mobile/blob/shen/android11/THIRD_PARTY_NOTICES.md)
  (also shipped in the Full APK assets); GPL corresponding source + build
  recipes are the public `runtime/` directory.

## Upstream highlights (android/v0.9.19)

- **#482** — Project picker: keyboard anchors fixed.
- **#483** — Slash commands now run on the selected model.
- **#484** — Android session list scrolling fixed.
- **#239** — Share-sheet dictation.
- **#248** — Folder browsing against Windows servers.
- **#249** — In-progress task items shown.
- **#257** — Connection failures now come with explanations.
- **#258** — Mermaid diagram repair.
- Voice and pairing fixes.

Full upstream details: https://github.com/anomalyco/opencode-mobile/releases/tag/android%2Fv0.9.19

## Architecture and permissions

Full requires **arm64-v8a**; Universal covers every ABI including 32-bit ARM
and x86/x86_64. Both need **Android 11 (API 30)+** and install side-by-side
with the official app. The embedded server binds loopback only
(`127.0.0.1`, ephemeral port, random per-boot password) and runs under a
foreground service with an ongoing notification and Stop action — that, plus
a wake lock held only during an open session, is the only permission surface
Full adds over upstream. Microphone/camera/location are upstream features,
requested at runtime only when used.

## Known limitations

- **Embedded server is arm64-only.** Bun's Android builds are
  aarch64/x86_64 only (no 32-bit), so Full requires arm64-v8a. 32-bit and
  x86 devices: use Universal with an external server.
- **The runtime is not full Termux.** It runs as the app's UID (no root),
  has no full Termux `pkg` repository, **no Termux:API in phase 1**, and
  the in-app terminal has **degraded PTY support in phase 1** —
  interactive full-screen terminal programs may misbehave; ordinary
  commands run fine.
- **Full is a large download** (server + runtime bundled). Universal stays
  the small, client-only option.
- **Play Protect may warn** about the app. The signing certificate is new
  and has few installs, so it has little reputation history; the same key
  is kept across releases (that is what enables in-place updates) and the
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

Exact SHA-256 values are also in the attached `SHA256SUMS.txt`:

```
52367c2491ef4af8d5fe0430a2d2b530d5c34f81779958fb9bbb905847da1654  OpenCode-SHEN-0.9.19-shen.1-full-arm64-v8a.apk
cb987fbe7f615d9426753a945acaeb37ec82a68784198e8aa91c887c35e9ff55  OpenCode-SHEN-0.9.19-shen.1-universal.apk
```

Signing certificate SHA-256 fingerprint (same key as previous `shen-v*`
releases):

```
c8f0e37134c3eddd2f439b97df875b888be922a9ce60ea6e5434c6357fc612a8
```

CI verifies this fingerprint on both APKs before publishing.

## فارسی (خلاصه)

این نسخه بر پایهٔ آپ‌استریم `0.9.19` است و دو طعم دارد: **Full** سرور
OpenCode را داخل اپ دارد و بدون Termux و کامپیوتر روی خود گوشی اجرا
می‌شود (فقط arm64-v8a، حجم بیشتر)؛ **Universal** سبک و برای همهٔ
معماری‌هاست و به سرور بیرونی وصل می‌شود. در هر دو نسخه اتصال به سرور
بیرونی (کامپیوتر یا Termux) دقیقاً مثل قبل کار می‌کند و خودتان انتخاب
می‌کنید. به‌روزرسانی روی نسخهٔ قبلی نصب می‌شود، بدون حذف اپ و با حفظ
سرورهای ذخیره‌شده.

**☬ Exclusive SHΞN™ made**
