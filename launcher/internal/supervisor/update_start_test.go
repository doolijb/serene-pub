package supervisor

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/doolijb/serene-pub/launcher/internal/control"
	"github.com/doolijb/serene-pub/launcher/internal/update"
	"github.com/doolijb/serene-pub/launcher/internal/window"
)

func intp(n int) *int { return &n }

// ---- the decision ----------------------------------------------------------

func TestOpenAtUpdateStartRule(t *testing.T) {
	cases := []struct {
		name     string
		u        updateRun
		handOver bool
		want     bool
	}{
		{"a window was closed", updateRun{closedByApply: 1}, false, true},
		{"old server said nobody", updateRun{oldClients: intp(0)}, false, true},
		{"old server said one (the tab that started the update)", updateRun{oldClients: intp(1)}, false, false},
		{"unknown clients, no window: the tab reconnects, openAfter checks", updateRun{}, false, false},
		{"window closed but a client was connected too", updateRun{closedByApply: 1, oldClients: intp(2)}, false, true},
		{"the launcher is about to replace itself: the next one opens", updateRun{closedByApply: 1, oldClients: intp(0)}, true, false},
	}
	for _, c := range cases {
		if got := openAtUpdateStart(c.u, c.handOver); got != c.want {
			t.Errorf("%s: %v, want %v", c.name, got, c.want)
		}
	}
}

func TestModeAfterAnUpdateAttemptThatDidNotApply(t *testing.T) {
	cases := []struct {
		name string
		u    updateRun
		want openMode
	}{
		{"nothing closed, client unknown", updateRun{}, openAfterUpdate},
		{"the apply closed a window", updateRun{closedByApply: 1}, openAtFirstAnswer},
		{"no client was open", updateRun{oldClients: intp(0)}, openAtFirstAnswer},
		{"the gate opened a tab; the roll back closed no window", updateRun{gateOpened: true, closedByApply: 1, oldClients: intp(0)}, openAfterUpdate},
		{"the gate opened a window; the roll back closed it", updateRun{gateOpened: true, closedByRollback: 1}, openAtFirstAnswer},
	}
	for _, c := range cases {
		r := newRig(t, "1", 1, control.Health{State: "ready"})
		r.s.upd = c.u
		if got := r.s.modeAfterUpdateAttempt(); got != c.want {
			t.Errorf("%s: %v, want %v", c.name, got, c.want)
		}
	}
}

// ---- status lines ----------------------------------------------------------

func TestOnlyTheGateOffersRollBack(t *testing.T) {
	r := newRig(t, "1", 1, control.Health{State: "ready"})
	r.s.onNotice(update.Notice{Kind: update.Progress, Text: "Updating to v0.6.1…"})
	if st := r.s.Status(); st.State != StateUpdating || st.CanRollBack {
		t.Fatalf("applying: %+v", st)
	}
	// The text decides nothing: the gate phase does.
	r.s.onNotice(update.Notice{Kind: update.Gating, Text: "Finishing update: anything at all"})
	if st := r.s.Status(); !st.CanRollBack {
		t.Fatalf("gate: %+v", st)
	}
	r.s.onNotice(update.Notice{Kind: update.Progress, Text: "Rolling back the update…"})
	if st := r.s.Status(); st.CanRollBack {
		t.Fatalf("rolling back: %+v", st)
	}
}

func TestUpdateStepNamedOnlyWhileTheGateOffersRollBack(t *testing.T) {
	step := control.Health{State: "starting", StartupStep: &control.StartupStep{
		Label: "Updating the database for this version", Detail: "Migration 3 of 9."}}
	r := newRig(t, "1", 1, control.Health{State: "ready"})

	r.s.onNotice(update.Notice{Kind: update.Gating, Text: update.MsgFinishing})
	r.s.updateStep(step)
	st := r.s.Status()
	if st.Text != "Finishing update: updating the database for this version" || st.Detail != "Migration 3 of 9." || !st.CanRollBack {
		t.Fatalf("%+v", st)
	}
	// The server says "starting" with no step: back to the plain line.
	r.s.updateStep(control.Health{State: "starting"})
	if st := r.s.Status(); st.Text != update.MsgFinishing || st.Detail != "" || !st.CanRollBack {
		t.Fatalf("%+v", st)
	}
	// Ready is not a step.
	r.s.updateStep(control.Health{State: "ready"})
	if st := r.s.Status(); st.Text != update.MsgFinishing {
		t.Fatalf("%+v", st)
	}

	for name, cur := range map[string]Status{
		"Updating to … (before the swap)": {State: StateUpdating, Text: "Updating to v0.6.1…"},
		"Will quit when it finishes":      {State: StateUpdating, Text: "Will quit when the update finishes"},
		"rolling back":                    {State: StateUpdating, Text: "Rolling back the update…"},
		"running":                         running,
	} {
		r := newRig(t, "1", 1, control.Health{State: "ready"})
		r.s.setStatus(cur)
		before := len(r.statuses())
		r.s.updateStep(step)
		if r.s.Status() != cur || len(r.statuses()) != before {
			t.Errorf("%s: became %+v", name, r.s.Status())
		}
	}
}

func TestUpdateStepPublishesOnlyOnChange(t *testing.T) {
	step := control.Health{State: "starting", StartupStep: &control.StartupStep{Label: "Getting things ready"}}
	r := newRig(t, "1", 1, control.Health{State: "ready"})
	r.s.onNotice(update.Notice{Kind: update.Gating, Text: update.MsgFinishing})
	before := len(r.statuses())
	for i := 0; i < 4; i++ {
		r.s.updateStep(step)
	}
	if got := len(r.statuses()) - before; got != 1 {
		t.Errorf("published %d times", got)
	}
}

// ---- the update start, whole ------------------------------------------------

type fakeHelper struct {
	done chan struct{}
	once sync.Once
}

func (h *fakeHelper) Done() <-chan struct{} { return h.done }
func (h *fakeHelper) ExitCode() int         { return 0 }
func (h *fakeHelper) Kill() error           { h.once.Do(func() { close(h.done) }); return nil }

// updSrv is scriptSrv for a machine run: no old server is alive, and spawns
// are counted.
type updSrv struct {
	*scriptSrv
	spawns int
}

func (u *updSrv) Alive(int) bool { return false }
func (u *updSrv) Spawn() (update.Proc, error) {
	u.spawns++
	return u.scriptSrv.Spawn()
}

// updateRig is a rig with a staged update (0.6.0 → 0.6.1) the real machine
// applies on the real temp dirs; the server and the helper are fakes.
type updateRig struct {
	*rig
	srv      *updSrv
	spawned  [][]string
	helperUp atomic.Int32
}

func newUpdateRig(t *testing.T, autoOpen string, launcherVersion string, answers ...control.Health) *updateRig {
	t.Helper()
	r := newRig(t, autoOpen, 4242, answers...)
	u := &updateRig{rig: r, srv: &updSrv{scriptSrv: r.rig0srv()}}
	r.s.srv = u.srv
	l := r.s.o.Layout
	write := func(p, body string) {
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(body), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	write(filepath.Join(l.SwapUnit, "package.json"), `{"version":"0.6.0"}`)
	write(l.LauncherPath, "launcher 0.6.0")
	p := l.PayloadPaths("v0.6.1")
	write(p.Node, "node")
	write(p.IndexJS, "// 0.6.1")
	write(p.Package, `{"version":"0.6.1"}`)
	write(p.Launcher, "launcher "+launcherVersion)
	b, _ := json.Marshal(update.Ready{Schema: 1, Tag: "v0.6.1", Version: "0.6.1", FromVersion: "0.6.0", Target: "linux-x64",
		Channel: "portable", LauncherVersion: launcherVersion, Payload: "v0.6.1"})
	write(l.ReadyFile(), string(b))
	write(l.ApplyFile(), `{"schema":1,"tag":"v0.6.1","requestedAt":"x","requestedBy":1}`)
	r.s.o.SpawnLauncher = func(path string, args []string) error {
		u.spawned = append(u.spawned, append([]string{path}, args...))
		return nil
	}
	r.s.openGrace = 30 * time.Millisecond
	r.s.machine = r.s.newMachine()
	return u
}

// openWindow puts one launcher window under the manager (a fake helper).
func (u *updateRig) openWindow(t *testing.T) {
	t.Helper()
	u.s.win = &window.Manager{Log: u.s.o.Log, Wait: time.Millisecond, OpenBrowser: u.s.win.OpenBrowser,
		Spawn: func(string, ...string) (window.Helper, error) {
			u.helperUp.Add(1)
			return &fakeHelper{done: make(chan struct{})}, nil
		}}
	u.s.win.Window("http://x")
	if u.s.win.Count() != 1 {
		t.Fatal("no window registered")
	}
	u.s.machine = u.s.newMachine()
}

func (r *rig) rig0srv() *scriptSrv { return r.srv }

func (u *updateRig) settle() { time.Sleep(150 * time.Millisecond) }

var startingThenReady = func(clients *int) []control.Health {
	return []control.Health{
		{State: "starting", Pid: 4242, StartupStep: &control.StartupStep{Label: "Updating the database for this version"}},
		{State: "ready", Ready: true, Pid: 4242, Clients: clients},
	}
}

func TestUpdateStartOpensAtTheFirstAnswerWhenAWindowWasClosed(t *testing.T) {
	u := newUpdateRig(t, "1", "0.6.0", startingThenReady(intp(0))...)
	u.openWindow(t)
	u.s.startFlow()
	u.settle()
	if got := u.opens(); len(got) != 1 {
		t.Fatalf("opened %v, want exactly one client", got)
	}
	if u.s.win.Count() != 0 {
		t.Error("the old window is still open")
	}
	if u.s.upd.closedByApply != 1 || !u.s.upd.gateOpened {
		t.Errorf("%+v", u.s.upd)
	}
	if st := u.s.Status(); st.State != StateRunning {
		t.Errorf("%+v", st)
	}
}

func TestUpdateStartOpensAtTheFirstAnswerWhenNobodyWasConnected(t *testing.T) {
	u := newUpdateRig(t, "1", "0.6.0", startingThenReady(intp(0))...)
	u.s.lastClients = intp(0)
	u.s.startFlow()
	u.settle()
	if got := u.opens(); len(got) != 1 {
		t.Fatalf("opened %v, want exactly one client", got)
	}
}

func TestUpdateStartLeavesAReconnectingTabAlone(t *testing.T) {
	// The tab that started the update is a client; once the new server is
	// ready it says one is connected, and openAfter opens nothing.
	u := newUpdateRig(t, "1", "0.6.0", startingThenReady(intp(1))...)
	u.s.lastClients = intp(1)
	u.s.startFlow()
	u.settle()
	if got := u.opens(); len(got) != 0 {
		t.Fatalf("opened %v beside a connected tab", got)
	}
	if u.s.upd.gateOpened {
		t.Error("opened at the first answer with a client connected")
	}
}

func TestUpdateStartWithUnknownClientsFallsBackToOpenAfter(t *testing.T) {
	// No old server, no window: nothing is known at the first answer. Once the
	// server is ready and nobody connected within the grace, openAfter opens one.
	u := newUpdateRig(t, "1", "0.6.0", startingThenReady(intp(0))...)
	u.s.startFlow()
	if got := u.opens(); len(got) != 0 {
		t.Fatalf("opened %v at the first answer on nothing known", got)
	}
	waitFor(t, "openAfter's one client", func() bool { return len(u.opens()) == 1 })
	u.settle()
	if got := u.opens(); len(got) != 1 {
		t.Fatalf("opened %v after the grace, want one", got)
	}
}

func TestUpdateStartOpensNothingWhenOpenOnStartIsOff(t *testing.T) {
	u := newUpdateRig(t, "0", "0.6.0", startingThenReady(intp(0))...)
	u.openWindow(t)
	u.s.startFlow()
	u.settle()
	if got := u.opens(); len(got) != 0 {
		t.Fatalf("opened %v with Open on start off", got)
	}
}

func TestUpdateStartThatReplacesTheLauncherOpensNothingYet(t *testing.T) {
	u := newUpdateRig(t, "1", "0.6.1", startingThenReady(intp(0))...)
	u.openWindow(t)
	u.s.startFlow()
	u.settle()
	if got := u.opens(); len(got) != 0 {
		t.Fatalf("opened %v: that window would belong to no launcher", got)
	}
	if len(u.spawned) != 1 || !strings.Contains(strings.Join(u.spawned[0], " "), "--after-update=v0.6.1") {
		t.Fatalf("new launcher spawns: %v", u.spawned)
	}
	if len(u.rig.exitsOK) != 1 || u.rig.exitsOK[0] != 0 {
		t.Errorf("exits %v", u.rig.exitsOK)
	}
}

func TestUpdateStartNamesTheStepAndOffersRollBackFromTheGate(t *testing.T) {
	u := newUpdateRig(t, "1", "0.6.0", startingThenReady(intp(1))...)
	u.s.startFlow()
	var sawStep, rollBackOnFirstFinishing bool
	var sawApplying bool
	for _, st := range u.statuses() {
		if st.Text == update.MsgFinishing && st.CanRollBack {
			rollBackOnFirstFinishing = true
		}
		if st.Text == "Finishing update: updating the database for this version" && st.CanRollBack {
			sawStep = true
		}
		if strings.HasPrefix(st.Text, "Updating to") {
			sawApplying = true
			if st.CanRollBack {
				t.Error("Roll back now offered before the swap")
			}
		}
	}
	if !sawApplying || !rollBackOnFirstFinishing || !sawStep {
		t.Errorf("applying=%v finishing=%v step=%v: %v", sawApplying, rollBackOnFirstFinishing, sawStep, u.texts())
	}
}

// A new server that fails its gate is rolled back and the old app started; the
// window the gate opened (or the apply closed) is replaced by exactly one.
func TestRollbackAfterTheGateOpenedATabOpensNoSecond(t *testing.T) {
	u := newUpdateRig(t, "1", "0.6.0",
		control.Health{State: "starting", Pid: 4242},
		control.Health{State: "failed", Pid: 4242},
		control.Health{State: "ready", Ready: true, Pid: 4242, Clients: intp(1)})
	u.s.lastClients = intp(0)
	u.s.startFlow()
	u.settle()
	if got := u.opens(); len(got) != 1 {
		t.Fatalf("opened %v: one at the new server's first answer, none after the roll back", got)
	}
	if u.srv.spawns != 2 {
		t.Errorf("spawns %d (new, then the old app)", u.srv.spawns)
	}
	if v := readFile(t, filepath.Join(u.s.o.Layout.SwapUnit, "package.json")); !strings.Contains(v, "0.6.0") {
		t.Errorf("swap unit is %s", v)
	}
}

func TestRollbackThatClosedTheGateWindowOpensOneAgain(t *testing.T) {
	// Default client: window. The gate's window is a helper; the roll back
	// closes it; the old app's first answer opens one again.
	u := newUpdateRig(t, "1", "0.6.0",
		control.Health{State: "starting", Pid: 4242},
		control.Health{State: "failed", Pid: 4242},
		control.Health{State: "ready", Ready: true, Pid: 4242, Clients: intp(0)})
	t.Setenv("DEFAULT_CLIENT", "window")
	// The gate takes real time, as it does: the window is up before it fails.
	u.s.gateBase.Sleep = func(time.Duration) { time.Sleep(10 * time.Millisecond) }
	u.s.lastClients = intp(0)
	u.s.win = &window.Manager{Log: u.s.o.Log, Wait: time.Millisecond, OpenBrowser: u.s.win.OpenBrowser,
		Spawn: func(string, ...string) (window.Helper, error) {
			u.helperUp.Add(1)
			return &fakeHelper{done: make(chan struct{})}, nil
		}}
	u.s.machine = u.s.newMachine()
	u.s.startFlow()
	waitFor(t, "second window", func() bool { return u.helperUp.Load() >= 2 })
	u.settle()
	if u.helperUp.Load() != 2 {
		t.Errorf("helpers started %d, want 2 (new server's gate, old app)", u.helperUp.Load())
	}
	if u.s.win.Count() != 1 {
		t.Errorf("windows open %d, want 1", u.s.win.Count())
	}
}

func TestRollbackThatCannotMoveStartsNothingAndNextStartFinishes(t *testing.T) {
	u := newUpdateRig(t, "1", "0.6.0",
		control.Health{State: "starting", Pid: 4242},
		control.Health{State: "failed", Pid: 4242},
		control.Health{State: "ready", Ready: true, Pid: 4242, Clients: intp(1)})
	l := u.s.o.Layout
	if err := os.WriteFile(l.FailedDir(), []byte("a file, not a folder"), 0o644); err != nil {
		t.Fatal(err)
	}
	u.s.startFlow()
	st := u.s.Status()
	if st.State != StateError || st.Text != update.MsgRollbackNotMoved {
		t.Fatalf("%+v", st)
	}
	if u.srv.spawns != 1 {
		t.Errorf("spawns %d: only the failed new server may have started", u.srv.spawns)
	}
	if v := readFile(t, filepath.Join(l.PreviousUnit(), "package.json")); !strings.Contains(v, "0.6.0") {
		t.Fatalf("previous/ lost the old version: %s", v)
	}

	// Start again (the tray's Restart): the roll back finishes, the old app starts.
	os.Remove(l.FailedDir())
	u.s.startFlow()
	u.settle()
	if st := u.s.Status(); st.State != StateRunning {
		t.Fatalf("%+v", st)
	}
	if v := readFile(t, filepath.Join(l.SwapUnit, "package.json")); !strings.Contains(v, "0.6.0") {
		t.Errorf("swap unit is %s", v)
	}
	if u.srv.spawns != 2 {
		t.Errorf("spawns %d, want 2: the new version must not start again", u.srv.spawns)
	}
}

func readFile(t *testing.T, p string) string {
	t.Helper()
	b, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}
