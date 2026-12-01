# Serene Pub launcher

The desktop launcher (`serene-pub` / `Serene Pub.exe` / `Serene Pub.app/Contents/MacOS/serene-pub`)
and the window helper (`serene-pub-window`). Contributor notes only — user docs live in
`docs/install.md` and `docs/updating.md`. The behaviour is fixed by the CONTRACT (§C1–C13) of the
desktop-distribution plan; read it before changing anything here.

What it does: takes `<dataDir>/launcher.lock`, attaches to a running server (via
`<dataDir>/runtime.json` + `GET /api/launcher/health`) or starts one (`app/node app/build/index.js`,
detached, output in `<dataDir>/logs/server.log`), shows the tray, opens the client (window helper
or browser), and applies a staged update when Node exits with `APPLY` + `READY.json` in the update
staging dir. Quit = `POST /api/launcher/shutdown`; it never SIGKILLs Node.

Start-up status: on every plain start, tray **Start**/**Restart** and the exit-76 restart the client opens
once, at the server's first health answer (the server then serves its start-up status page at `/`, which
refreshes into the app); an in-app update start and an attach keep `openAfter`'s 8 s grace. The tray status
line follows health's `startupStep` (*Starting: ‹label›*, the engine step's `detail` in the tooltip;
plain *Starting…* from a server that sends none) and `attention` (*Needs attention: the database move
stopped*). During the start gate the status line is fed by `GateOptions.OnHealth` (no second request
stream); after it, `supervisor.watchHealth` asks health every 500 ms while starting and every 5 s while
ready (loopback, one short request at a time, nothing while stopped or updating), and applies an answer only
to the process still owned and only to a line health owns. **Show progress** (tray) is offered only while
starting and while an update is gated (`Status.CanRollBack`, set by the machine's `update.Gating` notice, never
by comparing text). `tray.Publish` keeps the latest status for a tray that comes up late; the tooltip is cut to
Windows' 127 UTF-16 units.

Update start and roll back: the update machine's gate feeds `GateOptions.OnHealth` into
`supervisor.onUpdateHealth`, which (1) names the step on the status line while Roll back now is offered
(*Finishing update: ‹step›*) and (2) opens the default client at the first answer **only** when
`openAtUpdateStart` says the person has none: `apply()` closed at least one launcher window, or the old
server's last known `clients` was 0, and the launcher is not about to replace itself
(`Machine.WillHandOver`, known before the spawn: the new launcher's attach `openAfter` opens it then).
Otherwise `openAfter` (8 s grace) runs after ready, since the tab that started the update reconnects by
itself. A client opened at the first answer skips `openAfter`; after a roll back that closed it
(`modeAfterUpdateAttempt`) the old app opens one at its first answer. `rollback()` says why
(*Rolling back: closing the window…*) and closes the launcher's windows before it moves the swap unit, spends
APPLY, then journals the phase `rolling-back` before its first move. A move that fails leaves `previous/`,
the journal and the swap unit as they are, returns `ActRollbackPending` (status line = `Result.Text`, nothing
started) and the next start (`resume`) finishes both moves and never starts the new version. A launcher that
does not know `rolling-back` deletes SWAP.json and applies nothing (APPLY is already gone): it deletes no file,
but it starts whatever the app folder holds.

## Layout

| Path | What |
|---|---|
| `cmd/serene-pub/` | launcher `main` (flags `--attach`, `--after-update=<tag>`, `--no-open`, `--version`), `versioninfo.json` |
| `cmd/serene-pub-window/` | window helper; the real webview only with `-tags window` (stub exits 3 otherwise) |
| `internal/paths` | install root, swap unit, update staging, data dir (= env-paths + `planEnvLoad` precedence) |
| `internal/envfile` | dotenv parse + the only allowed write (`AUTO_OPEN_CLIENT`, `DEFAULT_CLIENT` in `<dataDir>/.env`) |
| `internal/runtimefile`, `internal/control` | runtime file reader; control-route client |
| `internal/proc` | detached spawn, pid liveness, SIGTERM, `launcher.lock` |
| `internal/update` | marker validation, the swap state machine, health gate, rollback, self-replace, AppImage stub |
| `internal/supervisor` | attach-or-start, exit codes 0/75/76, open client, Quit |
| `internal/tray`, `internal/window`, `internal/opener` | tray menu (fyne.io/systray), helper management, OS open |
| `internal/logx`, `internal/launcherstate`, `internal/register` | `launcher.log` rotation, `launcher.json`, phase-2 stub |
| `assets/` | `icon.ico` + `icon.png`, generated from `../static/icon-x*.png` by `go generate ./assets` |
| `pkgconfig/webkit2gtk-4.0.pc` | alias: `webview_go` hard-codes webkit2gtk-4.0; Ubuntu ships 4.1 |

## Build

```sh
node launcher/build.mjs --target linux-x64 --version 0.6.1 --channel portable --commit <sha> --out dist/launcher/linux-x64
```

Targets `linux-x64`, `windows-x64`, `macos-x64`, `macos-arm64`; outputs are fixed (§C7). The
launcher is `CGO_ENABLED=0` on Linux/Windows (static; cross-builds from any host) and cgo on macOS.
The window helper always needs cgo **on its own OS**: Linux `libgtk-3-dev libwebkit2gtk-4.1-dev`,
Windows a MinGW-w64 gcc, macOS Xcode CLT. On a box without them pass `--no-window` (release CI
must not). Windows resources (icon, version) come from `go tool goversioninfo` (pinned in
`go.mod`) for both binaries; the `.syso` is generated and deleted per build. The helper's icon
is also its `IDI_APPLICATION`, which webview loads for the window and taskbar.

On Linux the helper names itself `serene-pub` (WM_CLASS, matching the desktop entry), gives the
window `build/client/icon-x256.png`, and points WebKit at a fontconfig file without WOFF fonts
(`~/.cache/serene-pub/webkit-fontconfig.conf`): WebKitGTK 2.52 hangs on system WOFF fonts, such
as Zorin OS's OpenDyslexic, and the window stays empty. See `cmd/serene-pub-window/fontconfig_linux.go`.

## Test

```sh
cd launcher && go vet ./... && go test ./...
```

Tests run on temp dirs with fakes — no network, no GUI, no real Node. The state-machine tests
(`internal/update/machine_test.go`) cover fresh / staged / mid-extract / every `SWAP.json` phase /
rollback / migrating / self-replace / macOS re-sign / AppImage / pre-release. `internal/tray` and
the helper's `-tags window` file are compile-only here; on macOS the tray needs cgo.

To run the launcher by hand, put the binary in a scratch install root (`<root>/serene-pub` +
`<root>/app/…`) and set `SERENE_PUB_DATA_DIR` **in your shell** to a scratch dir — never point it
at a real data dir. The launcher itself never sets `SERENE_PUB_DATA_DIR`.
