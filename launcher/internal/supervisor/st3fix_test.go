package supervisor

import (
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/doolijb/serene-pub/launcher/internal/control"
	"github.com/doolijb/serene-pub/launcher/internal/update"
	"github.com/doolijb/serene-pub/launcher/internal/window"
)

// windowRig gives a rig a window manager whose helpers are fakes it can see.
type windowRig struct {
	mu      sync.Mutex
	helpers []*fakeHelper
}

func (w *windowRig) attach(r *rig, wait time.Duration) {
	r.s.win = &window.Manager{Log: r.s.o.Log, Wait: wait, OpenBrowser: r.s.win.OpenBrowser,
		Spawn: func(string, ...string) (window.Helper, error) {
			h := &fakeHelper{done: make(chan struct{})}
			w.mu.Lock()
			w.helpers = append(w.helpers, h)
			w.mu.Unlock()
			return h, nil
		}}
}

func (w *windowRig) spawned() int { w.mu.Lock(); defer w.mu.Unlock(); return len(w.helpers) }
func (w *windowRig) closed(i int) bool {
	w.mu.Lock()
	h := w.helpers[i]
	w.mu.Unlock()
	select {
	case <-h.Done():
		return true
	default:
		return false
	}
}

// ---- item 1: a window opened a moment ago is known to roll back ------------

// An update with a window open: apply closes it, the new server answers
// "starting", the launcher opens a window from the new unit, and the gate
// fails before the helper's quick-fail wait is over. The roll back must close
// that window (it would hold the new unit open) and count it, so the old app's
// first answer opens one again.
func TestRollbackClosesAWindowOpenedLessThanTheQuickFailWaitAgo(t *testing.T) {
	u := newUpdateRig(t, "1", "0.6.0",
		control.Health{State: "starting", Pid: 4242},
		control.Health{State: "failed", Pid: 4242},
		control.Health{State: "ready", Ready: true, Pid: 4242, Clients: intp(0)})
	t.Setenv("DEFAULT_CLIENT", "window")
	w := &windowRig{}
	w.attach(u.rig, 2*time.Second) // never settles inside this test
	u.s.win.Window("http://x")     // the person's window: apply closes it
	u.s.machine = u.s.newMachine()
	u.s.startFlow()
	waitFor(t, "the old app's window", func() bool { return w.spawned() >= 3 })
	if !w.closed(0) || !w.closed(1) {
		t.Fatalf("closed: person's window %v, the new server's window %v", w.closed(0), w.closed(1))
	}
	if w.closed(2) {
		t.Error("the old app's window was closed")
	}
	if u.s.upd.closedByApply != 1 || u.s.upd.closedByRollback != 1 {
		t.Errorf("counted: apply %d, roll back %d", u.s.upd.closedByApply, u.s.upd.closedByRollback)
	}
	if v := readFile(t, filepath.Join(u.s.o.Layout.SwapUnit, "package.json")); !strings.Contains(v, "0.6.0") {
		t.Errorf("swap unit is %s", v)
	}
}

// ---- item 2: attached while the roll back is unfinished --------------------

func TestAttachWithAnUnfinishedRollBackNeverShowsRunningAndRestartFinishesIt(t *testing.T) {
	u := newUpdateRig(t, "1", "0.6.0", control.Health{State: "ready", Ready: true, Pid: os.Getpid()})
	l := u.s.o.Layout
	// The state a failed Stop leaves: the new unit in place, previous/ kept,
	// APPLY spent, the journal at rolling-back, the live server still up.
	os.MkdirAll(l.PreviousDir(), 0o755)
	if err := os.Rename(l.SwapUnit, l.PreviousUnit()); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(l.PayloadPaths("v0.6.1").Unit, l.SwapUnit); err != nil {
		t.Fatal(err)
	}
	os.Remove(l.ApplyFile())
	if err := os.WriteFile(l.SwapFile(), []byte(`{"schema":1,"tag":"v0.6.1","phase":"rolling-back","at":"x"}`), 0o644); err != nil {
		t.Fatal(err)
	}
	rt := u.srv.Runtime()
	rt.Pid = os.Getpid() // attach polls pid liveness for real
	u.s.attachTo(rt)
	time.Sleep(60 * time.Millisecond)
	st := u.s.Status()
	if st.State != StateError || st.Text != update.MsgRollbackAttached || strings.Contains(st.Text, "Running") {
		t.Fatalf("attach shows %+v", st)
	}
	if len(u.opens()) != 0 {
		t.Errorf("a client was opened onto the version being rolled back: %v", u.opens())
	}
	if v := readFile(t, filepath.Join(l.SwapUnit, "package.json")); !strings.Contains(v, "0.6.1") {
		t.Fatalf("attach moved the unit: %s", v)
	}
	// Restart (the tray's click): stops the attached server, finishes the roll
	// back, starts the old app.
	u.s.Start()
	(<-u.s.cmds)()
	u.settle()
	if v := readFile(t, filepath.Join(l.SwapUnit, "package.json")); !strings.Contains(v, "0.6.0") {
		t.Errorf("swap unit is %s", v)
	}
	if u.srv.spawns != 1 {
		t.Errorf("spawns %d: only the old app may start", u.srv.spawns)
	}
	if st := u.s.Status(); st.State != StateRunning {
		t.Errorf("after Restart %+v", st)
	}
}

// ---- item 5: one client after Start / Restart ------------------------------

func TestRestartWithAWindowOpenLeavesOneWindow(t *testing.T) {
	r := newRig(t, "1", 777, control.Health{State: "starting"}, control.Health{State: "ready"})
	t.Setenv("DEFAULT_CLIENT", "window")
	w := &windowRig{}
	w.attach(r, time.Millisecond)
	// "Started with errors" left the window opened at that start's first answer.
	r.s.win.Window("http://x")
	time.Sleep(10 * time.Millisecond)
	r.s.spawnPlain(openAtFirstAnswer)
	waitFor(t, "the new window", func() bool { return w.spawned() == 2 })
	time.Sleep(20 * time.Millisecond)
	if r.s.win.Count() != 1 || !w.closed(0) || w.closed(1) {
		t.Fatalf("windows open %d, first closed %v", r.s.win.Count(), w.closed(0))
	}
}

func TestPlainFirstStartOpensOneWindow(t *testing.T) {
	r := newRig(t, "1", 777, control.Health{State: "starting"}, control.Health{State: "ready"})
	t.Setenv("DEFAULT_CLIENT", "window")
	w := &windowRig{}
	w.attach(r, time.Millisecond)
	r.s.spawnPlain(openAtFirstAnswer)
	time.Sleep(30 * time.Millisecond)
	if w.spawned() != 1 || r.s.win.Count() != 1 {
		t.Fatalf("spawned %d, open %d", w.spawned(), r.s.win.Count())
	}
}

func TestStartOpensNothingWhileAClientIsKnownConnected(t *testing.T) {
	r := newRig(t, "1", 777, control.Health{State: "starting"}, control.Health{State: "ready"})
	r.s.lastClients = intp(2)
	r.s.spawnPlain(openAtFirstAnswer)
	time.Sleep(30 * time.Millisecond)
	if got := r.opens(); len(got) != 0 {
		t.Fatalf("opened %v", got)
	}
}
