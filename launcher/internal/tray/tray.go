// Package tray is the launcher's system-tray icon and menu (§C9) on
// fyne.io/systray (D-Bus StatusNotifierItem on Linux — no cgo, no
// libappindicator). It is a thin view over the supervisor.
package tray

import (
	"runtime"
	"sync"
	"time"

	"fyne.io/systray"

	"github.com/doolijb/serene-pub/launcher/assets"
	"github.com/doolijb/serene-pub/launcher/internal/supervisor"
)

// Menu labels (user-facing; recorded for NOMENCLATURE §25 by Lane B).
const (
	LabelOpen          = "Open"
	LabelOpenWindow    = "Open Window"
	LabelOpenBrowser   = "Open Browser"
	LabelOpenOnStart   = "Open on start"
	LabelDefaultWindow = "Default: Window"
	LabelDefaultBrowse = "Default: Browser"
	LabelViewLogs      = "View Logs"
	LabelSettings      = "Settings"
	LabelStart         = "Start"
	LabelRestart       = "Restart"
	LabelRollBack      = "Roll back now"
	LabelShowProgress  = "Show progress"
	LabelQuit          = "Quit"
	TipSetBySystem     = "Set by your system"
)

// Actions is what the menu drives (the supervisor).
type Actions interface {
	OpenDefault(path string)
	OpenWindow(path string)
	OpenBrowser(path string)
	ViewLogs()
	Start()
	RollbackNow()
	Quit()
	Prefs() supervisor.Prefs
	SetAutoOpen(bool) error
	SetDefault(string) error
}

// Tray holds the menu items.
type Tray struct {
	a                                  Actions
	status, notice, start, rollback    *systray.MenuItem
	progress                           *systray.MenuItem
	openOnStart, defWindow, defBrowser *systray.MenuItem

	// The latest status not yet shown (see Publish) and a wake-up for it.
	mu      sync.Mutex
	pending *supervisor.Status
	wake    chan struct{}
	// What the menu shows now; show touches only what differs from it.
	shown    view
	hasShown bool
}

// New creates a tray for a.
func New(a Actions) *Tray { return &Tray{a: a, wake: make(chan struct{}, 1)} }

// Publish records the newest status (safe from any goroutine, before or after
// the tray is ready). It never blocks, and a tray that comes up late shows
// the latest status, not a stale one: a newer status replaces an unshown one,
// keeping its notice when the newer one has none.
func (t *Tray) Publish(st supervisor.Status) {
	t.mu.Lock()
	if t.pending != nil && st.Notice == "" {
		st.Notice = t.pending.Notice
	}
	t.pending = &st
	t.mu.Unlock()
	select {
	case t.wake <- struct{}{}:
	default:
	}
}

// take returns the status Publish left, once.
func (t *Tray) take() (supervisor.Status, bool) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.pending == nil {
		return supervisor.Status{}, false
	}
	st := *t.pending
	t.pending = nil
	return st, true
}

// ReadyTimeout is how long Run waits for the tray before starting without
// it. On Windows a tray that cannot register (no shell notification area —
// seen under headless wine) never signals ready.
const ReadyTimeout = 5 * time.Second

// Hooks are what Run calls as the tray comes up — or doesn't. Every field is
// optional. Ready and Unavailable never run concurrently.
type Hooks struct {
	// Start runs once, on its own goroutine: when the tray is ready, or after
	// the ready timeout if it is not. The server never waits on the tray.
	Start func()
	// Unavailable runs when the tray is not ready within the timeout.
	Unavailable func()
	// Ready runs when the tray exists — also late, after Unavailable.
	Ready func()
}

// Run shows the tray and blocks until Quit (systray.Quit) — or forever when
// the tray never comes up (the caller's exit path ends the process then).
// Must be called on the main goroutine (macOS run loop; the Windows message
// loop is bound to the thread that registered the icon).
func (t *Tray) Run(timeout time.Duration, h Hooks) {
	runGated(func(onReady func()) { systray.Run(onReady, func() {}) }, t.build, timeout, h)
}

// runGated is Run with the tray library factored out: loop runs the tray
// event loop and calls onReady once the tray exists; build fills the menu.
func runGated(loop func(onReady func()), build func(), timeout time.Duration, h Hooks) {
	var (
		mu        sync.Mutex
		up        bool
		startOnce sync.Once
	)
	start := func() {
		startOnce.Do(func() {
			if h.Start != nil {
				go h.Start()
			}
		})
	}
	timer := time.AfterFunc(timeout, func() {
		mu.Lock()
		defer mu.Unlock()
		if up {
			return
		}
		if h.Unavailable != nil {
			h.Unavailable()
		}
		start()
	})
	loop(func() {
		build()
		timer.Stop()
		mu.Lock()
		up = true
		if h.Ready != nil {
			h.Ready()
		}
		mu.Unlock()
		start()
	})
}

// Stop ends Run.
func Stop() { systray.Quit() }

func (t *Tray) build() {
	switch runtime.GOOS {
	case "windows":
		systray.SetIcon(assets.IconICO)
	case "linux":
		systray.SetIcon(trayPNG(assets.IconPNG))
	default:
		systray.SetIcon(assets.IconPNG)
	}
	systray.SetTitle("")
	systray.SetTooltip("Serene Pub")
	systray.SetOnTapped(func() { t.a.OpenDefault("") })

	open := systray.AddMenuItem(LabelOpen, "Open Serene Pub in your default client")
	openWin := systray.AddMenuItem(LabelOpenWindow, "Open Serene Pub in its own window")
	openBrowser := systray.AddMenuItem(LabelOpenBrowser, "Open Serene Pub in your web browser")
	systray.AddSeparator()
	p := t.a.Prefs()
	t.openOnStart = systray.AddMenuItemCheckbox(LabelOpenOnStart, "Open a client when Serene Pub starts", p.AutoOpen)
	t.defWindow = systray.AddMenuItemCheckbox(LabelDefaultWindow, "Open uses a window", p.Default == "window")
	t.defBrowser = systray.AddMenuItemCheckbox(LabelDefaultBrowse, "Open uses your web browser", p.Default == "browser")
	t.applyLocks(p)
	systray.AddSeparator()
	logs := systray.AddMenuItem(LabelViewLogs, "Open the logs folder")
	settings := systray.AddMenuItem(LabelSettings, "Open Settings")
	systray.AddSeparator()
	t.status = systray.AddMenuItem(supervisor.TextStarting, "")
	t.status.Disable()
	// Offered only while the server is starting: the start-up status page.
	t.progress = systray.AddMenuItem(LabelShowProgress, "Open the page that says what Serene Pub is doing while it starts")
	t.progress.Hide()
	// The last one-off notice (Updated to …, Update discarded, rolled back…)
	// stays visible until the next one: the tray has no toast API.
	t.notice = systray.AddMenuItem("", "")
	t.notice.Disable()
	t.notice.Hide()
	t.start = systray.AddMenuItem(LabelStart, "Start Serene Pub")
	t.start.Hide()
	t.rollback = systray.AddMenuItem(LabelRollBack, "Stop the update and go back to the previous version")
	t.rollback.Hide()
	systray.AddSeparator()
	quit := systray.AddMenuItem(LabelQuit, "Stop Serene Pub and close the tray icon")

	go func() {
		for {
			select {
			case <-open.ClickedCh:
				t.a.OpenDefault("")
			case <-openWin.ClickedCh:
				t.a.OpenWindow("")
			case <-openBrowser.ClickedCh:
				t.a.OpenBrowser("")
			case <-t.openOnStart.ClickedCh:
				t.a.SetAutoOpen(!t.openOnStart.Checked())
				t.refreshPrefs()
			case <-t.defWindow.ClickedCh:
				t.a.SetDefault("window")
				t.refreshPrefs()
			case <-t.defBrowser.ClickedCh:
				t.a.SetDefault("browser")
				t.refreshPrefs()
			case <-logs.ClickedCh:
				t.a.ViewLogs()
			case <-settings.ClickedCh:
				t.a.OpenDefault("/settings")
			case <-t.progress.ClickedCh:
				t.a.OpenDefault("")
			case <-t.start.ClickedCh:
				t.start.Hide()
				t.shown = afterStartClick(t.shown)
				t.a.Start()
			case <-t.rollback.ClickedCh:
				t.rollback.Hide()
				t.shown = afterRollbackClick(t.shown)
				t.a.RollbackNow()
			case <-quit.ClickedCh:
				quit.Disable()
				t.a.Quit()
			case <-t.wake:
				if st, ok := t.take(); ok {
					t.show(st)
				}
			}
		}
	}()
}

func (t *Tray) refreshPrefs() {
	p := t.a.Prefs()
	setChecked(t.openOnStart, p.AutoOpen)
	setChecked(t.defWindow, p.Default == "window")
	setChecked(t.defBrowser, p.Default == "browser")
	t.applyLocks(p)
}

func (t *Tray) applyLocks(p supervisor.Prefs) {
	if p.AutoOpenLocked {
		t.openOnStart.Disable()
		t.openOnStart.SetTooltip(TipSetBySystem)
	}
	if p.DefaultLocked {
		for _, it := range []*systray.MenuItem{t.defWindow, t.defBrowser} {
			it.Disable()
			it.SetTooltip(TipSetBySystem)
		}
	}
}

func setChecked(it *systray.MenuItem, on bool) {
	if on {
		it.Check()
	} else {
		it.Uncheck()
	}
}

// view is everything a status changes in the menu.
type view struct {
	text, tooltip, notice string
	startShow             bool
	startTitle            string
	rollback, progress    bool
}

// TooltipMax is the tooltip length Windows holds, in UTF-16 units: its shell
// copies the text into a 128-unit field with no length check.
const TooltipMax = 127

func viewOf(st supervisor.Status) view {
	text := st.Text
	if text == "" {
		text = string(st.State)
	}
	tip := "Serene Pub — " + text
	if st.Detail != "" {
		tip += ". " + st.Detail
	}
	v := view{
		text: text, tooltip: truncateUTF16(tip, TooltipMax), notice: st.Notice,
		rollback: st.CanRollBack, progress: st.State == supervisor.StateStarting || st.CanRollBack,
	}
	switch st.State {
	case supervisor.StateStopped:
		v.startShow, v.startTitle = true, LabelStart
	case supervisor.StateError:
		v.startShow, v.startTitle = true, LabelRestart
	}
	return v
}

// truncateUTF16 cuts s to at most max UTF-16 units on a character boundary,
// ending in "…" when it cut. The text comes from the server: its length is
// never assumed.
func truncateUTF16(s string, max int) string {
	units := func(r rune) int {
		if r >= 0x10000 {
			return 2
		}
		return 1
	}
	total := 0
	for _, r := range s {
		total += units(r)
	}
	if total <= max {
		return s
	}
	keep, n := 0, 0
	for i, r := range s {
		if n+units(r) > max-1 { // room for the ellipsis
			break
		}
		n += units(r)
		keep = i + len(string(r))
	}
	return s[:keep] + "…"
}

// menuOp is what one item needs: nothing, Show or Hide.
type menuOp int

const (
	opNone menuOp = iota
	opShow
	opHide
)

// startOp is what the Start / Restart item needs to go from old (what the
// menu shows) to v.
func startOp(first bool, old, v view) menuOp {
	if v.startShow {
		if first || !old.startShow || v.startTitle != old.startTitle {
			return opShow
		}
	} else if first || old.startShow {
		return opHide
	}
	return opNone
}

// rollbackOp is the same for Roll back now.
func rollbackOp(first bool, old, v view) menuOp {
	if first || v.rollback != old.rollback {
		if v.rollback {
			return opShow
		}
		return opHide
	}
	return opNone
}

// A click hides its item at once; the menu then shows what the view records,
// so the next status must be told it is hidden or it would leave it so: a
// Restart that fails at once ends on the very status that was shown before.
func afterStartClick(old view) view    { old.startShow = false; return old }
func afterRollbackClick(old view) view { old.rollback = false; return old }

// show applies a status to the menu, touching only what changed: each call
// into the tray library costs a full menu refresh on Linux.
func (t *Tray) show(st supervisor.Status) {
	v := viewOf(st)
	old := t.shown
	first := !t.hasShown
	if v.notice == "" {
		v.notice = old.notice // the last notice stays until the next one
	}
	t.shown, t.hasShown = v, true
	if first || v.text != old.text {
		t.status.SetTitle(v.text)
	}
	if first || v.tooltip != old.tooltip {
		systray.SetTooltip(v.tooltip)
	}
	if v.notice != "" && v.notice != old.notice {
		t.notice.SetTitle(v.notice)
		t.notice.Show()
	}
	switch startOp(first, old, v) {
	case opShow:
		t.start.SetTitle(v.startTitle)
		t.start.Show()
	case opHide:
		t.start.Hide()
	}
	switch rollbackOp(first, old, v) {
	case opShow:
		t.rollback.Show()
	case opHide:
		t.rollback.Hide()
	}
	if first || v.progress != old.progress {
		if v.progress {
			t.progress.Show()
		} else {
			t.progress.Hide()
		}
	}
}
