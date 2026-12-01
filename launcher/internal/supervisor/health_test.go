package supervisor

import (
	"context"
	"io"
	"log"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/doolijb/serene-pub/launcher/internal/control"
	"github.com/doolijb/serene-pub/launcher/internal/paths"
	"github.com/doolijb/serene-pub/launcher/internal/runtimefile"
	"github.com/doolijb/serene-pub/launcher/internal/update"
	"github.com/doolijb/serene-pub/launcher/internal/window"
)

const openURLBase = "http://localhost:3000"

type testProc struct {
	pid  int
	done chan struct{}
	once sync.Once
}

func (p *testProc) Pid() int              { return p.pid }
func (p *testProc) Done() <-chan struct{} { return p.done }
func (p *testProc) ExitCode() int         { return 1 }
func (p *testProc) exit()                 { p.once.Do(func() { close(p.done) }) }

// scriptSrv is an update.Server whose health answers are scripted (the last
// one repeats). block, when set, holds every Health call until it is closed.
type scriptSrv struct {
	mu      sync.Mutex
	pid     int
	answers []control.Health
	n       int
	calls   int
	block   chan struct{}
	entered chan struct{}
	proc    *testProc
}

func newScriptSrv(pid int, answers ...control.Health) *scriptSrv {
	return &scriptSrv{pid: pid, answers: answers, entered: make(chan struct{}, 64)}
}

func (f *scriptSrv) Spawn() (update.Proc, error) {
	f.proc = &testProc{pid: f.pid, done: make(chan struct{})}
	return f.proc, nil
}

func (f *scriptSrv) Runtime() *runtimefile.Runtime {
	return &runtimefile.Runtime{Schema: 1, Pid: f.pid, Port: 3000, ControlURL: "http://127.0.0.1:3000", OpenURL: openURLBase}
}

func (f *scriptSrv) Health(context.Context, *runtimefile.Runtime) (control.Health, error) {
	f.mu.Lock()
	h := f.answers[min(f.n, len(f.answers)-1)]
	f.n++
	f.calls++
	block := f.block
	f.mu.Unlock()
	select {
	case f.entered <- struct{}{}:
	default:
	}
	if block != nil {
		<-block
	}
	return h, nil
}

func (f *scriptSrv) Accepts(*runtimefile.Runtime) bool            { return true }
func (f *scriptSrv) Stop(*runtimefile.Runtime, update.Proc) error { return nil }
func (f *scriptSrv) Alive(int) bool                               { return true }
func (f *scriptSrv) healthCalls() int                             { f.mu.Lock(); defer f.mu.Unlock(); return f.calls }

type rig struct {
	s       *Supervisor
	srv     *scriptSrv
	mu      sync.Mutex
	seen    []Status
	opened  []string
	exitsOK []int
}

func (r *rig) statuses() []Status {
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]Status(nil), r.seen...)
}
func (r *rig) opens() []string {
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]string(nil), r.opened...)
}
func (r *rig) texts() []string {
	var out []string
	for _, st := range r.statuses() {
		out = append(out, st.Text)
	}
	return out
}

// newRig wires a real supervisor to a scripted server and a recording
// browser. autoOpen is the "Open on start" setting.
func newRig(t *testing.T, autoOpen string, pid int, answers ...control.Health) *rig {
	t.Helper()
	t.Setenv("AUTO_OPEN_CLIENT", autoOpen)
	t.Setenv("DEFAULT_CLIENT", "browser")
	dir := t.TempDir()
	r := &rig{srv: newScriptSrv(pid, answers...)}
	r.s = New(Options{
		Layout: paths.FromExecutable("linux", filepath.Join(dir, "serene-pub")),
		Files:  paths.Files(filepath.Join(dir, "data")), Version: "0.6.0", Channel: "portable", Target: "linux-x64",
		Log:      log.New(io.Discard, "", 0),
		OnStatus: func(st Status) { r.mu.Lock(); r.seen = append(r.seen, st); r.mu.Unlock() },
		Exit:     func(c int) { r.mu.Lock(); r.exitsOK = append(r.exitsOK, c); r.mu.Unlock() },
	})
	r.s.srv = r.srv
	r.s.win = &window.Manager{Log: log.New(io.Discard, "", 0), OpenBrowser: func(u string) error {
		r.mu.Lock()
		r.opened = append(r.opened, u)
		r.mu.Unlock()
		return nil
	}}
	r.s.gateBase = update.GateOptions{Sleep: func(time.Duration) {}}
	r.s.watchStarting, r.s.watchReady = 2*time.Millisecond, 2*time.Millisecond
	t.Cleanup(func() {
		if r.srv.proc != nil {
			r.srv.proc.exit()
		}
	})
	return r
}

var engineStep = &control.StartupStep{
	Key: "engine", Label: "Moving your pub to a newer database engine", Index: 1, Count: 3,
	Detail: "Step 3 of 8: copying your data out.",
}

func waitFor(t *testing.T, what string, ok func() bool) {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for !ok() {
		if time.Now().After(deadline) {
			t.Fatalf("timed out waiting for %s", what)
		}
		time.Sleep(time.Millisecond)
	}
}

func TestStartingTextPerStep(t *testing.T) {
	cases := []struct {
		step *control.StartupStep
		want string
	}{
		{nil, "Starting…"},
		{&control.StartupStep{}, "Starting…"},
		{&control.StartupStep{Key: "lock", Label: "Waiting for another Serene Pub to finish with this data folder"},
			"Starting: waiting for another Serene Pub to finish with this data folder"},
		{engineStep, "Starting: moving your pub to a newer database engine"},
		{&control.StartupStep{Label: "Taking a backup before updating"}, "Starting: taking a backup before updating"},
		{&control.StartupStep{Label: "Updating the database for this version"}, "Starting: updating the database for this version"},
		{&control.StartupStep{Label: "Converting your 0.5 data"}, "Starting: converting your 0.5 data"},
		{&control.StartupStep{Label: "Getting things ready"}, "Starting: getting things ready"},
		// Not an ordinary capitalised word: kept as the server wrote it.
		{&control.StartupStep{Label: "Serene Pub is waking"}, "Starting: Serene Pub is waking"},
		{&control.StartupStep{Label: "SQL is moving"}, "Starting: SQL is moving"},
		{&control.StartupStep{Label: "0.5 data"}, "Starting: 0.5 data"},
	}
	for _, c := range cases {
		label := ""
		if c.step != nil {
			label = c.step.Label
		}
		if got := startingText(c.step); got != c.want {
			t.Errorf("%q: %q, want %q", label, got, c.want)
		}
	}
}

func TestStatusFromHealthTexts(t *testing.T) {
	rt := &runtimefile.Runtime{OpenURL: "http://localhost:3000"}
	cur := Status{State: StateStarting, Text: TextStarting, Notice: "n"}
	cases := []struct {
		name       string
		h          control.Health
		wantState  State
		wantText   string
		wantDetail string
	}{
		{"starting, step with detail", control.Health{State: "starting", StartupStep: engineStep}, StateStarting,
			"Starting: moving your pub to a newer database engine", "Step 3 of 8: copying your data out."},
		{"starting, no step", control.Health{State: "starting"}, StateStarting, "Starting…", ""},
		{"older server (no new fields)", control.Health{State: "starting", Pid: 4}, StateStarting, "Starting…", ""},
		{"ready", control.Health{State: "ready"}, StateRunning, "Running at http://localhost:3000", ""},
		{"ready, engine move stopped", control.Health{State: "ready", Attention: control.AttentionEngineStopped},
			StateRunning, "Needs attention: the database move stopped", ""},
	}
	for _, c := range cases {
		st, ok := statusFromHealth(c.h, rt, cur)
		if !ok || st.State != c.wantState || st.Text != c.wantText || st.Detail != c.wantDetail || st.Notice != "n" {
			t.Errorf("%s: %+v ok=%v", c.name, st, ok)
		}
	}
	for _, state := range []string{"recovery", "failed", ""} {
		if _, ok := statusFromHealth(control.Health{State: state}, rt, cur); ok {
			t.Errorf("state %q must not speak for the status line", state)
		}
	}
}

// ST1: a plain start opens the client once, at the first health answer — not
// again at ready — and the status line follows the steps.
func TestPlainStartOpensOnceAtTheFirstAnswer(t *testing.T) {
	r := newRig(t, "1", 777,
		control.Health{State: "starting", StartupStep: engineStep},
		control.Health{State: "starting"},
		control.Health{State: "ready"})
	r.s.spawnPlain(openAtFirstAnswer)
	if got := r.opens(); len(got) != 1 || got[0] != openURLBase {
		t.Fatalf("opened %v, want the root once", got)
	}
	texts := strings.Join(r.texts(), "|")
	for _, want := range []string{"Starting…", "Starting: moving your pub to a newer database engine", "Running at " + openURLBase} {
		if !strings.Contains(texts, want) {
			t.Errorf("status lines %q lack %q", texts, want)
		}
	}
	if strings.Contains(texts, "preparing your data") {
		t.Errorf("the retired text came back: %q", texts)
	}
	var withDetail bool
	for _, st := range r.statuses() {
		withDetail = withDetail || st.Detail == engineStep.Detail
	}
	if !withDetail {
		t.Error("the engine step's detail never reached the status")
	}
	if st := r.s.Status(); st.State != StateRunning || st.Text != "Running at "+openURLBase {
		t.Errorf("final %+v", st)
	}
}

func TestStartStillOpensWhenNoAnswerIsEverRead(t *testing.T) {
	// Control routes refused (non-loopback HOST): the gate takes the server as
	// running after its grace, without one answer; the client opens then.
	r := newRig(t, "1", 777)
	r.s.srv = &refusingSrv{scriptSrv: r.srv}
	r.s.gateBase.RefusedGrace = time.Nanosecond
	r.s.spawnPlain(openAtFirstAnswer)
	if got := r.opens(); len(got) != 1 {
		t.Fatalf("opened %v", got)
	}
}

type refusingSrv struct{ *scriptSrv }

func (f *refusingSrv) Health(context.Context, *runtimefile.Runtime) (control.Health, error) {
	return control.Health{}, control.ErrRefused
}

func TestOpenOnStartOffOpensNothingAtTheFirstAnswer(t *testing.T) {
	r := newRig(t, "0", 777, control.Health{State: "starting"}, control.Health{State: "ready"})
	r.s.spawnPlain(openAtFirstAnswer)
	if got := r.opens(); len(got) != 0 {
		t.Fatalf("opened %v with Open on start off", got)
	}
}

func TestNoOpenFlagOpensNothing(t *testing.T) {
	r := newRig(t, "1", 777, control.Health{State: "starting"}, control.Health{State: "ready"})
	r.s.o.NoOpen = true
	r.s.spawnPlain(openAtFirstAnswer)
	if got := r.opens(); len(got) != 0 {
		t.Fatalf("opened %v with --no-open", got)
	}
}

// Every real start answers "starting" first, so the client is already open on
// the start-up page when the gate ends in recovery: that page refreshes into
// the recovery page, so /recovery is not opened as well.
func TestRecoveryAfterAFirstAnswerOpensOneClient(t *testing.T) {
	r := newRig(t, "1", 777, control.Health{State: "starting"}, control.Health{State: "recovery"})
	r.s.spawnPlain(openAtFirstAnswer)
	if got := r.opens(); len(got) != 1 || got[0] != openURLBase {
		t.Fatalf("opened %v, want the root once", got)
	}
	if st := r.s.Status(); st.Text != "Running in recovery mode" {
		t.Errorf("status %+v", st)
	}
}

// With opening switched off at the first answer, recovery still opens
// /recovery as it always did.
func TestRecoveryWithNoClientOpenedStillOpensRecovery(t *testing.T) {
	r := newRig(t, "0", 777, control.Health{State: "starting"}, control.Health{State: "recovery"})
	r.s.spawnPlain(openAtFirstAnswer)
	if got := r.opens(); len(got) != 1 || got[0] != openURLBase+"/recovery" {
		t.Fatalf("opened %v", got)
	}
}

// An update's start is not this lane's: it opens by the open-after rules (a
// connected client means none), never at the first answer.
func TestStartAfterUpdateDoesNotOpenAtTheFirstAnswer(t *testing.T) {
	one := 1
	r := newRig(t, "1", 777,
		control.Health{State: "starting", Clients: &one},
		control.Health{State: "ready", Clients: &one})
	r.s.spawnPlain(openAfterUpdate)
	time.Sleep(50 * time.Millisecond) // openAfter runs on its own goroutine
	if got := r.opens(); len(got) != 0 {
		t.Fatalf("opened %v after an update with a client connected", got)
	}
}

// Start / Restart and the exit-76 restart run startFlow → spawnPlain with the
// same first-answer open as a plain start.
func TestStartFlowOpensAtTheFirstAnswer(t *testing.T) {
	r := newRig(t, "1", 777, control.Health{State: "starting"}, control.Health{State: "ready"})
	r.s.startFlow()
	if got := r.opens(); len(got) != 1 {
		t.Fatalf("opened %v (status %+v)", got, r.s.Status())
	}
}

// ---- attach ----------------------------------------------------------------

// Attaching to a server that is still starting shows its step, then follows it
// to ready; nothing is opened by the first-answer rule (the open-after rules
// decide, and a connected client means no second one).
func TestAttachToAStartingServerFollowsIt(t *testing.T) {
	one := 1
	pid := os.Getpid() // attach polls pid liveness for real
	r := newRig(t, "1", pid,
		control.Health{State: "starting", StartupStep: engineStep, Pid: pid, Clients: &one},
		control.Health{State: "ready", Pid: pid, Clients: &one})
	rt := r.srv.Runtime()
	r.s.attachTo(rt)
	if first := r.statuses()[0]; first.Text != "Starting: moving your pub to a newer database engine" || first.State != StateStarting {
		t.Fatalf("attach shows %+v, not the step", first)
	}
	waitFor(t, "ready", func() bool { return r.s.Status().Text == "Running at "+openURLBase })
	time.Sleep(30 * time.Millisecond)
	if got := r.opens(); len(got) != 0 {
		t.Fatalf("attach opened %v", got)
	}
}

// ---- the watch -------------------------------------------------------------

func ownedRig(t *testing.T, st Status, answers ...control.Health) (*rig, *testProc) {
	t.Helper()
	r := newRig(t, "1", 777, answers...)
	p := &testProc{pid: 777, done: make(chan struct{})}
	r.s.own(p, r.srv.Runtime())
	r.s.setStatus(st)
	t.Cleanup(p.exit)
	return r, p
}

var running = Status{State: StateRunning, Text: "Running at " + openURLBase}

// Try again: ready goes back to starting with a step, then to the attention
// line and, when it clears, back to where it runs.
func TestWatchFollowsTryAgainAndAttention(t *testing.T) {
	r, _ := ownedRig(t, running)
	steps := []struct {
		h    control.Health
		want string
	}{
		{control.Health{State: "starting", StartupStep: engineStep}, "Starting: moving your pub to a newer database engine"},
		{control.Health{State: "ready", Attention: control.AttentionEngineStopped}, "Needs attention: the database move stopped"},
		{control.Health{State: "starting"}, "Starting…"},
		{control.Health{State: "ready"}, "Running at " + openURLBase},
	}
	p := r.s.proc
	for _, c := range steps {
		r.s.applyHealth(p, c.h)
		if got := r.s.Status().Text; got != c.want {
			t.Fatalf("%+v → %q, want %q", c.h, got, c.want)
		}
	}
}

// Same answer again publishes nothing.
func TestWatchPublishesOnlyWhenTheTextChanges(t *testing.T) {
	r, p := ownedRig(t, Status{State: StateStarting, Text: TextStarting})
	before := len(r.statuses())
	for i := 0; i < 5; i++ {
		r.s.applyHealth(p, control.Health{State: "starting", StartupStep: engineStep})
	}
	if got := len(r.statuses()) - before; got != 1 {
		t.Fatalf("published %d times for one change", got)
	}
}

// A late answer must never overwrite a state that is not the plain starting or
// running line, and must not touch Start / Restart or Roll back.
func TestApplyHealthLeavesOtherStatesAlone(t *testing.T) {
	late := control.Health{State: "starting", StartupStep: engineStep}
	for name, st := range map[string]Status{
		"Stopped":                    {State: StateStopped, Text: "Stopped"},
		"Stopping…":                  {State: StateStopping, Text: "Stopping…"},
		"Running in recovery mode":   {State: StateRunning, Text: "Running in recovery mode"},
		"started with errors":        {State: StateError, Text: "Serene Pub started with errors — see View Logs"},
		"Finishing update…":          {State: StateUpdating, Text: update.MsgFinishing, CanRollBack: true},
		"Will quit when it finishes": {State: StateUpdating, Text: "Will quit when the update finishes"},
	} {
		t.Run(name, func(t *testing.T) {
			r, p := ownedRig(t, st)
			before := len(r.statuses())
			r.s.applyHealth(p, late)
			if r.s.Status() != st || len(r.statuses()) != before {
				t.Fatalf("status became %+v", r.s.Status())
			}
		})
	}
	// Not the owned process any more.
	r, p := ownedRig(t, running)
	r.s.own(&testProc{pid: 888, done: make(chan struct{})}, nil)
	r.s.applyHealth(p, late)
	if r.s.Status() != running {
		t.Fatalf("an answer for a gone process changed %+v", r.s.Status())
	}
}

// A health request in flight while the server is stopped: its answer arrives
// late and is dropped.
func TestLateAnswerAfterStoppedIsDropped(t *testing.T) {
	r, p := ownedRig(t, running, control.Health{State: "starting", StartupStep: engineStep})
	r.srv.block = make(chan struct{})
	finished := make(chan struct{})
	go func() { r.s.watchLoop(p); close(finished) }()
	select {
	case <-r.srv.entered:
	case <-time.After(2 * time.Second):
		t.Fatal("the watch never asked")
	}
	// The server stops (onExit): nothing owned, status Stopped.
	r.s.own(nil, nil)
	r.s.setStatus(Status{State: StateStopped, Text: "Stopped"})
	close(r.srv.block)
	select {
	case <-finished:
	case <-time.After(2 * time.Second):
		t.Fatal("the watch did not end when the process was no longer owned")
	}
	if st := r.s.Status(); st.Text != "Stopped" {
		t.Fatalf("a late answer overwrote %+v", st)
	}
	if last := r.statuses()[len(r.statuses())-1]; last.Text != "Stopped" {
		t.Fatalf("the tray was last told %+v", last)
	}
}

// The watch ends when the process exits, and asks nothing while the status is
// not one it owns.
func TestWatchEndsWithTheProcessAndAsksNothingElseWhileIdle(t *testing.T) {
	r, p := ownedRig(t, Status{State: StateStopping, Text: "Stopping…"}, control.Health{State: "ready"})
	finished := make(chan struct{})
	go func() { r.s.watchLoop(p); close(finished) }()
	time.Sleep(30 * time.Millisecond)
	if n := r.srv.healthCalls(); n != 0 {
		t.Fatalf("asked %d times while stopping", n)
	}
	p.exit()
	select {
	case <-finished:
	case <-time.After(2 * time.Second):
		t.Fatal("the watch outlived its process")
	}
}
