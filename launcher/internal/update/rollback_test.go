package update

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/doolijb/serene-pub/launcher/internal/control"
	"github.com/doolijb/serene-pub/launcher/internal/runtimefile"
)

// failingGate makes the 0.6.1 server exit before it is ready, so the machine
// rolls back.
var failingGate = behavior{exitAfter: 3, states: []string{"starting"}}

// tree lists every path under dir with its content (files) — a second start
// that changes nothing must leave this identical.
func tree(t *testing.T, dir string) string {
	t.Helper()
	var out []string
	filepath.Walk(dir, func(p string, info os.FileInfo, err error) error {
		if err != nil {
			return nil
		}
		rel, _ := filepath.Rel(dir, p)
		if info.IsDir() {
			out = append(out, rel+"/")
		} else {
			out = append(out, rel+"="+read(p))
		}
		return nil
	})
	return strings.Join(out, "\n")
}

func phaseOf(t *testing.T, h *harness) string {
	t.Helper()
	j, ok := h.m.Journal()
	if !ok {
		return ""
	}
	return j.Phase
}

// ---- windows go first -------------------------------------------------------

func TestRollbackClosesWindowsBeforeMovingTheUnit(t *testing.T) {
	var seen []string
	var h *harness
	h = newHarness(t, "linux", func(c *Config) {
		c.WindowCount = func() int { return 1 }
		c.CloseWindows = func() { seen = append(seen, unitVersion(h.l, h.l.SwapUnit)) }
	})
	stage(t, h.l, stageOpts{})
	h.srv.behave["0.6.1"] = failingGate
	if r := h.m.Run(); r.Action != ActRolledBack {
		t.Fatalf("%+v", r)
	}
	// Once for the apply (the old unit still in place), once for the roll back
	// (the new unit still in place: nothing has moved yet).
	if strings.Join(seen, ",") != "0.6.0,0.6.1" {
		t.Fatalf("CloseWindows saw swap unit versions %v", seen)
	}
	h.wantUnit("0.6.0")
}

func TestRollbackSaysWhyTheWindowGoesFirst(t *testing.T) {
	for name, count := range map[string]int{"a window is open": 1, "none open": 0} {
		t.Run(name, func(t *testing.T) {
			var order []string
			var h *harness
			h = newHarness(t, "linux", func(c *Config) {
				c.WindowCount = func() int { return count }
				c.CloseWindows = func() { order = append(order, "close") }
				c.Notify = func(n Notice) { order = append(order, n.Text) }
			})
			stage(t, h.l, stageOpts{})
			h.srv.behave["0.6.1"] = failingGate
			h.m.Run()
			joined := strings.Join(order, "|")
			want := msgRollingBackWin + "|" + msgRollingBackWin + "|close"
			if count == 0 {
				want = msgRollingBack + "|close"
			}
			if !strings.Contains(joined, want) {
				t.Fatalf("order %q lacks %q", joined, want)
			}
			if count == 0 && strings.Contains(joined, "closing the window") {
				t.Errorf("no window open, but the tray says one is closing: %q", joined)
			}
		})
	}
}

func TestApplySaysItClosesTheWindow(t *testing.T) {
	h := newHarness(t, "linux", func(c *Config) { c.WindowCount = func() int { return 2 } })
	stage(t, h.l, stageOpts{})
	h.m.Run()
	if !h.noticed("Updating to v0.6.1: closing the window…") {
		t.Errorf("notices %v", h.notices)
	}
}

func TestGateNoticeOffersRollBackFromTheStart(t *testing.T) {
	h := newHarness(t, "linux")
	stage(t, h.l, stageOpts{})
	h.m.Run()
	var gating, before int
	for i, n := range h.notices {
		if n.Kind == Gating && n.Text == MsgFinishing {
			gating++
			before = i
		}
		if n.Kind == Progress && strings.HasPrefix(n.Text, "Updating to") && gating > 0 {
			t.Error("an applying notice after the gate began")
		}
	}
	if gating != 1 || before == 0 {
		t.Errorf("gating notices %d at %d: %v", gating, before, h.notices)
	}
}

// ---- a roll back that cannot move ------------------------------------------

func renameFailing(h **harness, fail func(from, to string) bool) func(*Config) {
	return func(c *Config) {
		c.Rename = func(o, n string) error {
			if fail(o, n) {
				return errors.New("The process cannot access the file because it is being used by another process.")
			}
			return os.Rename(o, n)
		}
	}
}

// journalBeforeMoves records, at the first roll back move, what SWAP.json and
// APPLY said.
func TestRollbackJournalsAndSpendsApplyBeforeTheFirstMove(t *testing.T) {
	var h *harness
	var phaseAtMove string
	var applyAtMove bool
	h = newHarness(t, "linux", func(c *Config) {
		c.Rename = func(o, n string) error {
			if o == h.l.SwapUnit && n == h.l.FailedUnit() {
				phaseAtMove = phaseOf(t, h)
				applyAtMove = exists(h.l.ApplyFile())
			}
			return os.Rename(o, n)
		}
	})
	stage(t, h.l, stageOpts{})
	h.srv.behave["0.6.1"] = failingGate
	h.m.Run()
	if phaseAtMove != PhaseRollingBack || applyAtMove {
		t.Fatalf("at the first move: phase %q, APPLY present %v", phaseAtMove, applyAtMove)
	}
}

func TestFailedMoveOfTheFailedUnitKeepsPreviousAndSaysSo(t *testing.T) {
	block := true
	var h *harness
	h = newHarness(t, "linux", renameFailing(&h, func(o, n string) bool { return block && o == h.l.SwapUnit && n == h.l.FailedUnit() }))
	stage(t, h.l, stageOpts{})
	h.srv.behave["0.6.1"] = failingGate
	r := h.m.Run()
	if r.Action != ActRollbackPending || r.Text != MsgRollbackNotMoved {
		t.Fatalf("%+v", r)
	}
	// Nothing was deleted: the old version is still in previous/, the new one in place.
	if unitVersion(h.l, h.l.PreviousUnit()) != "0.6.0" {
		t.Fatal("previous/ lost the old version")
	}
	h.wantUnit("0.6.1")
	if phaseOf(t, h) != PhaseRollingBack {
		t.Errorf("journal phase %q", phaseOf(t, h))
	}
	if exists(h.l.ApplyFile()) {
		t.Error("APPLY left: an old launcher would re-apply")
	}
	if h.noticed("was rolled back") || h.noticed("missing") {
		t.Errorf("a false sentence: %v", h.notices)
	}
	if !h.noticed("could not move Serene Pub's files") {
		t.Errorf("notices %v", h.notices)
	}
	spawned := len(h.srv.spawned)

	// The next start finishes the roll back; it never starts the new version.
	block = false
	h.notices = nil
	r = h.m.Run()
	if r.Action != ActRolledBack || r.Proc != nil {
		t.Fatalf("resume: %+v", r)
	}
	if len(h.srv.spawned) != spawned {
		t.Errorf("the resume started a server: %v", h.srv.spawned)
	}
	h.wantUnit("0.6.0")
	if unitVersion(h.l, h.l.FailedUnit()) != "0.6.1" {
		t.Error("failed/ does not hold the new version")
	}
	h.wantStaging("failed")
	if !h.noticed("was rolled back") {
		t.Errorf("notices %v", h.notices)
	}

	// A second start after a finished roll back changes nothing.
	before := tree(t, h.l.InstallRoot)
	if r := h.m.Run(); r.Action != ActNone {
		t.Fatalf("second start: %+v", r)
	}
	if after := tree(t, h.l.InstallRoot); after != before {
		t.Errorf("second start changed the install:\n%s\n---\n%s", before, after)
	}
}

func TestFailedMkdirOfFailedDirIsTheSameOutcome(t *testing.T) {
	h := newHarness(t, "linux")
	stage(t, h.l, stageOpts{})
	write(t, h.l.FailedDir(), "a file where the folder should be") // MkdirAll fails
	h.srv.behave["0.6.1"] = failingGate
	r := h.m.Run()
	if r.Action != ActRollbackPending || r.Text != MsgRollbackNotMoved {
		t.Fatalf("%+v", r)
	}
	if unitVersion(h.l, h.l.PreviousUnit()) != "0.6.0" {
		t.Fatal("previous/ lost the old version")
	}
	h.wantUnit("0.6.1")
	// Once the obstacle is gone the next start finishes.
	os.Remove(h.l.FailedDir())
	if r := h.m.Run(); r.Action != ActRolledBack {
		t.Fatalf("resume %+v", r)
	}
	h.wantUnit("0.6.0")
}

func TestFailedRestoreOfThePreviousUnit(t *testing.T) {
	block := true
	var h *harness
	h = newHarness(t, "linux", renameFailing(&h, func(o, n string) bool { return block && o == h.l.PreviousUnit() && n == h.l.SwapUnit }))
	stage(t, h.l, stageOpts{})
	h.srv.behave["0.6.1"] = failingGate
	r := h.m.Run()
	if r.Action != ActRollbackPending || r.Text != MsgRollbackNotRestored {
		t.Fatalf("%+v", r)
	}
	if exists(h.l.SwapUnit) {
		t.Error("swap unit should be empty here")
	}
	if unitVersion(h.l, h.l.PreviousUnit()) != "0.6.0" {
		t.Fatal("previous/ lost the old version")
	}
	if h.noticed("missing") || h.noticed("reinstall") {
		t.Errorf("the app folder is not missing: %v", h.notices)
	}
	if phaseOf(t, h) != PhaseRollingBack {
		t.Errorf("journal phase %q", phaseOf(t, h))
	}
	block = false
	if r := h.m.Run(); r.Action != ActRolledBack {
		t.Fatalf("resume %+v", r)
	}
	h.wantUnit("0.6.0")
	h.wantStaging("failed")
}

func TestWindowsRollbackSharingViolationRetriesThenPends(t *testing.T) {
	attempts := 0
	var h *harness
	h = newHarness(t, "windows", func(c *Config) {
		c.Target = "windows-x64"
		c.Rename = func(o, n string) error {
			if o == h.l.SwapUnit && n == h.l.FailedUnit() {
				attempts++
				return fmt.Errorf("rename %s: The process cannot access the file because it is being used by another process.", o)
			}
			return os.Rename(o, n)
		}
	})
	stage(t, h.l, stageOpts{target: "windows-x64"})
	h.srv.behave["0.6.1"] = failingGate
	if r := h.m.Run(); r.Action != ActRollbackPending {
		t.Fatalf("%+v", r)
	}
	if attempts != 10 {
		t.Errorf("attempts = %d, want 10", attempts)
	}
	if unitVersion(h.l, h.l.PreviousUnit()) != "0.6.0" {
		t.Fatal("previous/ lost the old version")
	}
}

func TestRollbackFromApplyStepFourAlsoClosesWindowsAndPends(t *testing.T) {
	// The new unit cannot be moved in (step 4): a roll back with no server.
	closed := 0
	var h *harness
	h = newHarness(t, "linux", func(c *Config) {
		c.CloseWindows = func() { closed++ }
		c.Rename = func(o, n string) error {
			if n == h.l.SwapUnit && o == h.l.PayloadPaths("v0.6.1").Unit {
				return errors.New("busy")
			}
			return os.Rename(o, n)
		}
	})
	stage(t, h.l, stageOpts{})
	r := h.m.Run()
	if r.Action != ActRolledBack {
		t.Fatalf("%+v", r)
	}
	if closed != 2 {
		t.Errorf("CloseWindows called %d times, want 2 (apply, roll back)", closed)
	}
	h.wantUnit("0.6.0")
}

// ---- resume of the new phase ----------------------------------------------

func TestResumeRollingBackBothUnitsMissingIsBroken(t *testing.T) {
	h := newHarness(t, "linux")
	stage(t, h.l, stageOpts{})
	os.RemoveAll(h.l.SwapUnit)
	journal(t, h.l, PhaseRollingBack)
	if r := h.m.Run(); r.Action != ActBroken {
		t.Fatalf("%+v", r)
	}
}

func TestResumeRestoreFailureIsPendingNotMissing(t *testing.T) {
	for _, phase := range []string{PhaseMovedOld, PhaseMovedNew, PhaseHealth} {
		t.Run(phase, func(t *testing.T) {
			var h *harness
			h = newHarness(t, "linux", renameFailing(&h, func(o, n string) bool { return o == h.l.PreviousUnit() }))
			stage(t, h.l, stageOpts{})
			os.MkdirAll(h.l.PreviousDir(), 0o755)
			os.Rename(h.l.SwapUnit, h.l.PreviousUnit())
			journal(t, h.l, phase)
			r := h.m.Run()
			if r.Action != ActRollbackPending || r.Text != MsgRollbackNotRestored {
				t.Fatalf("%+v", r)
			}
			if unitVersion(h.l, h.l.PreviousUnit()) != "0.6.0" {
				t.Fatal("previous/ lost the old version")
			}
			if h.noticed("missing") {
				t.Errorf("notices %v", h.notices)
			}
		})
	}
}

func TestRollingBackIsNotFinished(t *testing.T) {
	if (Journal{Phase: PhaseRollingBack}).Terminal() {
		t.Error("rolling-back must not be Terminal")
	}
	h := newHarness(t, "linux")
	newUnitInPlace(t, h, PhaseRollingBack)
	p := &fakeProc{pid: 4242, done: make(chan struct{})}
	// It is not gated: it is reported as an unfinished roll back.
	if r, ok := h.m.ResumeAttached(p); !ok || r.Action != ActRollbackPending {
		t.Errorf("ResumeAttached must report the unfinished roll back: %+v ok=%v", r, ok)
	}
	if phaseOf(t, h) != PhaseRollingBack {
		t.Error("the journal changed")
	}
}

// An older launcher does not know "rolling-back". Its unknown-phase branch
// deletes SWAP.json and applies; APPLY is already gone, so nothing is applied
// and nothing in staging is cleared. This test plays that branch with an
// unknown phase name against the half-rolled-back state.
func TestUnknownPhaseOnAHalfRolledBackStateDeletesNothing(t *testing.T) {
	h := newHarness(t, "linux")
	newUnitInPlace(t, h, "from-a-newer-launcher")
	os.Remove(h.l.ApplyFile())
	prevBefore := tree(t, h.l.PreviousDir())
	r := h.m.Run()
	if r.Action != ActNone {
		t.Fatalf("%+v", r)
	}
	if got := tree(t, h.l.PreviousDir()); got != prevBefore || unitVersion(h.l, h.l.PreviousUnit()) != "0.6.0" {
		t.Error("previous/ changed")
	}
	h.wantUnit("0.6.1")
}

// ---- hand-over is known before the server is spawned ----------------------

func TestWillHandOverIsKnownAtTheFirstAnswer(t *testing.T) {
	cases := []struct {
		goos, launcherVersion string
		want                  bool
	}{
		{"linux", "0.6.0", false},
		{"linux", "0.6.1", true},
		{"darwin", "0.6.0", true},
	}
	for _, c := range cases {
		t.Run(fmt.Sprintf("%s/%s", c.goos, c.launcherVersion), func(t *testing.T) {
			var h *harness
			var atAnswer, called bool
			h = newHarness(t, c.goos, func(cfg *Config) {
				cfg.Gate.OnHealth = func(_ *runtimefile.Runtime, _ control.Health) {
					called = true
					atAnswer = h.m.WillHandOver()
				}
			})
			target := map[string]string{"linux": "linux-x64", "darwin": "macos-arm64"}[c.goos]
			stage(t, h.l, stageOpts{target: target, launcherVersion: c.launcherVersion})
			h.m.Run()
			if !called || atAnswer != c.want {
				t.Errorf("called=%v WillHandOver=%v, want %v", called, atAnswer, c.want)
			}
		})
	}
}

// ---- a roll back begun but not recorded (st-3-fix item 4) -----------------

// The process died after the roll back spent APPLY and before it journaled
// "rolling-back": the journal still says moved-new / health, APPLY is absent.
// The next start finishes the roll back; it never gates the new version, and
// previous/ is not deleted before the old version is back.
func TestDiedBetweenSpendingApplyAndJournalingFinishesTheRollBack(t *testing.T) {
	for _, phase := range []string{PhaseMovedNew, PhaseHealth} {
		t.Run(phase, func(t *testing.T) {
			h := newHarness(t, "linux")
			newUnitInPlace(t, h, phase)
			os.Remove(h.l.ApplyFile())
			r := h.m.Run()
			if r.Action != ActRolledBack {
				t.Fatalf("%+v", r)
			}
			if len(h.srv.spawned) != 0 {
				t.Fatalf("the rejected version was started: %v", h.srv.spawned)
			}
			h.wantUnit("0.6.0")
			if unitVersion(h.l, h.l.FailedUnit()) != "0.6.1" {
				t.Error("the failed version was not kept in failed/")
			}
			// A second start changes nothing.
			before := tree(t, h.l.Staging)
			if r := h.m.Run(); r.Action != ActNone || tree(t, h.l.Staging) != before {
				t.Fatalf("second start: %+v", r)
			}
			h.wantUnit("0.6.0")
		})
	}
}

// The same state with a move that cannot be made: pending, previous/ kept.
func TestDiedInTheGapWithAMoveThatFailsIsPendingAndKeepsPrevious(t *testing.T) {
	var h *harness
	h = newHarness(t, "linux", renameFailing(&h, func(o, n string) bool { return o == h.l.SwapUnit && n == h.l.FailedUnit() }))
	newUnitInPlace(t, h, PhaseHealth)
	os.Remove(h.l.ApplyFile())
	if r := h.m.Run(); r.Action != ActRollbackPending {
		t.Fatalf("%+v", r)
	}
	if unitVersion(h.l, h.l.PreviousUnit()) != "0.6.0" || phaseOf(t, h) != PhaseRollingBack {
		t.Fatalf("previous/ or the journal lost: phase %q", phaseOf(t, h))
	}
}

// A failed journal write at the start of a roll back: nothing is moved, the
// outcome says the roll back was not recorded, and the next start (with the
// folder writable again) reads moved-new / health + no APPLY as a roll back
// begun and finishes it without gating the new version.
func TestFailedRollingBackJournalWriteMovesNothingAndNextStartFinishes(t *testing.T) {
	var h *harness
	calls := 0
	h = newHarness(t, "linux", func(c *Config) {
		c.CloseWindows = func() {
			calls++
			if calls == 2 { // the roll back's (the apply's was the first)
				os.Remove(h.l.ApplyFile())
				os.Chmod(h.l.Staging, 0o555) // SWAP.json cannot be written now
			}
		}
	})
	t.Cleanup(func() { os.Chmod(h.l.Staging, 0o755) })
	stage(t, h.l, stageOpts{})
	h.srv.behave["0.6.1"] = failingGate
	r := h.m.Run()
	if r.Action != ActRollbackPending || r.Text != MsgRollbackNotRecorded {
		t.Fatalf("%+v", r)
	}
	if got := phaseOf(t, h); got != PhaseHealth {
		t.Fatalf("journal says %q", got)
	}
	if unitVersion(h.l, h.l.PreviousUnit()) != "0.6.0" || unitVersion(h.l, h.l.SwapUnit) != "0.6.1" {
		t.Fatal("something was moved")
	}
	if !h.noticed("could not be recorded") {
		t.Errorf("notices %v", h.notices)
	}
	spawned := len(h.srv.spawned)

	os.Chmod(h.l.Staging, 0o755)
	if r := h.m.Run(); r.Action != ActRolledBack {
		t.Fatalf("next start: %+v", r)
	}
	if len(h.srv.spawned) != spawned {
		t.Fatalf("the rejected version was started again: %v", h.srv.spawned)
	}
	h.wantUnit("0.6.0")
}

// Attached to a live server while the roll back is unfinished (rolling-back,
// or the gap above): never gated, never "running"; it reports the unfinished
// roll back and moves nothing.
func TestResumeAttachedWithARollBackBegunReportsItAndMovesNothing(t *testing.T) {
	for _, phase := range []string{PhaseRollingBack, PhaseHealth} {
		t.Run(phase, func(t *testing.T) {
			h := newHarness(t, "linux")
			newUnitInPlace(t, h, phase)
			os.Remove(h.l.ApplyFile())
			before := tree(t, h.l.Staging)
			p := &fakeProc{pid: 4242, done: make(chan struct{})}
			r, ok := h.m.ResumeAttached(p)
			if !ok || r.Action != ActRollbackPending || r.Text != MsgRollbackAttached {
				t.Fatalf("%+v ok=%v", r, ok)
			}
			if tree(t, h.l.Staging) != before || unitVersion(h.l, h.l.SwapUnit) != "0.6.1" || len(h.srv.spawned) != 0 {
				t.Error("something moved")
			}
		})
	}
}
