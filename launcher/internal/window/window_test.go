package window

import (
	"errors"
	"io"
	"log"
	"testing"
	"time"
)

type fakeHelper struct {
	done   chan struct{}
	code   int
	killed bool
}

func (f *fakeHelper) Done() <-chan struct{} { return f.done }
func (f *fakeHelper) ExitCode() int         { return f.code }
func (f *fakeHelper) Kill() error           { f.killed = true; close(f.done); return nil }

func mgr(spawn func(string, ...string) (Helper, error)) (*Manager, *[]string, *int) {
	var opened []string
	unavailable := 0
	return &Manager{
		Helper: "/x/serene-pub-window", Log: log.New(io.Discard, "", 0), Wait: 20 * time.Millisecond,
		OpenBrowser: func(u string) error { opened = append(opened, u); return nil },
		Unavailable: func() { unavailable++ }, Spawn: spawn,
	}, &opened, &unavailable
}

func TestExecFailureFallsBackToBrowser(t *testing.T) {
	m, opened, un := mgr(func(string, ...string) (Helper, error) { return nil, errors.New("no such file") })
	if m.Window("http://localhost:3000") || len(*opened) != 1 || *un != 1 {
		t.Fatalf("opened %v unavailable %d", *opened, *un)
	}
}

func TestQuickNonZeroExitFallsBack(t *testing.T) {
	m, opened, un := mgr(func(string, ...string) (Helper, error) {
		h := &fakeHelper{done: make(chan struct{}), code: HelperExitNoRuntime}
		close(h.done)
		return h, nil
	})
	if m.Window("u") || len(*opened) != 1 || *un != 1 {
		t.Fatal("no fallback")
	}
}

func TestRunningHelperIsTrackedAndClosed(t *testing.T) {
	h := &fakeHelper{done: make(chan struct{})}
	var args []string
	m, opened, _ := mgr(func(p string, a ...string) (Helper, error) { args = a; return h, nil })
	if !m.Window("http://localhost:3000") || len(*opened) != 0 || m.Count() != 1 {
		t.Fatal("helper not tracked")
	}
	if len(args) != 4 || args[0] != "--url" || args[1] != "http://localhost:3000" || args[3] != "Serene Pub" {
		t.Errorf("args %v", args)
	}
	m.CloseAll()
	if !h.killed {
		t.Error("not closed")
	}
}

func TestUserClosingLastWindowReportsIt(t *testing.T) {
	h := &fakeHelper{done: make(chan struct{})}
	m, _, _ := mgr(func(string, ...string) (Helper, error) { return h, nil })
	closed := make(chan struct{}, 1)
	m.LastClosed = func() { closed <- struct{}{} }
	if !m.Window("u") {
		t.Fatal("no window")
	}
	close(h.done) // the user closed it: exit 0
	select {
	case <-closed:
	case <-time.After(time.Second):
		t.Fatal("LastClosed not called")
	}
}

func TestCloseAllAndCrashesAreNotUserCloses(t *testing.T) {
	h := &fakeHelper{done: make(chan struct{})}
	m, _, _ := mgr(func(string, ...string) (Helper, error) { return h, nil })
	called := make(chan struct{}, 2)
	m.LastClosed = func() { called <- struct{}{} }
	m.Window("u")
	m.CloseAll() // an update closing windows must not quit a trayless launcher
	crash := &fakeHelper{done: make(chan struct{}), code: 2}
	m.Spawn = func(string, ...string) (Helper, error) { return crash, nil }
	m.Window("u")
	close(crash.done)
	select {
	case <-called:
		t.Fatal("LastClosed called for a killed or crashed helper")
	case <-time.After(50 * time.Millisecond):
	}
}

// A helper spawned less than the quick-fail wait ago is already known to Count
// and CloseAll (roll back right after an update start must close it).
func TestFreshHelperIsClosableBeforeQuickFailWaitEnds(t *testing.T) {
	h := &fakeHelper{done: make(chan struct{})}
	m, opened, _ := mgr(func(string, ...string) (Helper, error) { return h, nil })
	m.Wait = 400 * time.Millisecond
	res := make(chan bool, 1)
	go func() { res <- m.Window("u") }()
	deadline := time.Now().Add(time.Second)
	for m.Count() != 1 {
		if time.Now().After(deadline) {
			t.Fatal("spawned helper not counted")
		}
		time.Sleep(time.Millisecond)
	}
	m.CloseAll()
	if !h.killed || m.Count() != 0 {
		t.Fatal("fresh helper not closed")
	}
	if !<-res || len(*opened) != 0 {
		t.Fatalf("a helper ended by CloseAll must not fall back to the browser: %v", *opened)
	}
}

// No double bookkeeping: after the wait the helper is counted once, and the
// quick-fail exit removes it.
func TestQuickFailRemovesHelperAndCountsOnce(t *testing.T) {
	m, _, _ := mgr(func(string, ...string) (Helper, error) {
		h := &fakeHelper{done: make(chan struct{}), code: 2}
		close(h.done)
		return h, nil
	})
	m.Window("u")
	time.Sleep(20 * time.Millisecond)
	if m.Count() != 0 {
		t.Fatal("failed helper still counted")
	}
	h := &fakeHelper{done: make(chan struct{})}
	m.Spawn = func(string, ...string) (Helper, error) { return h, nil }
	m.Window("u")
	if m.Count() != 1 {
		t.Fatalf("count %d", m.Count())
	}
}
