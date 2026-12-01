package tray

import (
	"strings"
	"testing"
	"unicode/utf16"

	"github.com/doolijb/serene-pub/launcher/internal/supervisor"
)

func units(s string) int { return len(utf16.Encode([]rune(s))) }

func TestViewOfStatusLinesAndTooltips(t *testing.T) {
	cases := []struct {
		name string
		st   supervisor.Status
		text string
		tip  string
		prog bool
		rb   bool
	}{
		{"plain starting", supervisor.Status{State: supervisor.StateStarting, Text: "Starting…"},
			"Starting…", "Serene Pub — Starting…", true, false},
		{"a step", supervisor.Status{State: supervisor.StateStarting, Text: "Starting: updating the database for this version"},
			"Starting: updating the database for this version", "Serene Pub — Starting: updating the database for this version", true, false},
		{"engine step with its detail", supervisor.Status{State: supervisor.StateStarting,
			Text: "Starting: moving your pub to a newer database engine", Detail: "Step 3 of 8: copying your data out."},
			"Starting: moving your pub to a newer database engine",
			"Serene Pub — Starting: moving your pub to a newer database engine. Step 3 of 8: copying your data out.", true, false},
		{"running", supervisor.Status{State: supervisor.StateRunning, Text: "Running at http://localhost:3000"},
			"Running at http://localhost:3000", "Serene Pub — Running at http://localhost:3000", false, false},
		{"attention", supervisor.Status{State: supervisor.StateRunning, Text: "Needs attention: the database move stopped"},
			"Needs attention: the database move stopped", "Serene Pub — Needs attention: the database move stopped", false, false},
		// An update: Show progress and Roll back now come with the gate (CanRollBack),
		// not with the whole of StateUpdating.
		{"finishing an update", supervisor.Status{State: supervisor.StateUpdating, Text: "Finishing update…", CanRollBack: true},
			"Finishing update…", "Serene Pub — Finishing update…", true, true},
		{"an update's step", supervisor.Status{State: supervisor.StateUpdating,
			Text: "Finishing update: updating the database for this version", Detail: "Migration 3 of 9.", CanRollBack: true},
			"Finishing update: updating the database for this version",
			"Serene Pub — Finishing update: updating the database for this version. Migration 3 of 9.", true, true},
		{"updating, before the new version is in place", supervisor.Status{State: supervisor.StateUpdating, Text: "Updating to v0.6.1…"},
			"Updating to v0.6.1…", "Serene Pub — Updating to v0.6.1…", false, false},
		{"rolling back", supervisor.Status{State: supervisor.StateUpdating, Text: "Rolling back: closing the window…"},
			"Rolling back: closing the window…", "Serene Pub — Rolling back: closing the window…", false, false},
		{"will quit", supervisor.Status{State: supervisor.StateUpdating, Text: "Will quit when the update finishes"},
			"Will quit when the update finishes", "Serene Pub — Will quit when the update finishes", false, false},
	}
	for _, c := range cases {
		v := viewOf(c.st)
		if v.text != c.text || v.tooltip != c.tip || v.progress != c.prog || v.rollback != c.rb {
			t.Errorf("%s: %+v", c.name, v)
		}
	}
	if v := viewOf(supervisor.Status{State: supervisor.StateStopped, Text: "Stopped"}); !v.startShow || v.startTitle != LabelStart {
		t.Errorf("stopped %+v", v)
	}
	if v := viewOf(supervisor.Status{State: supervisor.StateError, Text: "x"}); !v.startShow || v.startTitle != LabelRestart {
		t.Errorf("error %+v", v)
	}
}

func TestTooltipFitsWindowsOnACharacterBoundary(t *testing.T) {
	// The text comes from the server: never assume its length.
	long := supervisor.Status{State: supervisor.StateStarting, Text: "Starting: " + strings.Repeat("é", 300),
		Detail: strings.Repeat("x", 300)}
	if got := viewOf(long).tooltip; units(got) > TooltipMax || !strings.HasSuffix(got, "…") {
		t.Errorf("%d units: %q", units(got), got)
	}
	// Astral characters take two UTF-16 units and are never split.
	astral := truncateUTF16(strings.Repeat("😀", 100), 11)
	if units(astral) > 11 || strings.ContainsRune(astral, '�') || astral != strings.Repeat("😀", 5)+"…" {
		t.Errorf("%d units: %q", units(astral), astral)
	}
	// Exactly at the limit is kept whole; one over is cut.
	exact := strings.Repeat("a", TooltipMax)
	if truncateUTF16(exact, TooltipMax) != exact {
		t.Error("cut a tooltip that fits")
	}
	if got := truncateUTF16(exact+"a", TooltipMax); units(got) != TooltipMax || !strings.HasSuffix(got, "…") {
		t.Errorf("%d units", units(got))
	}
	if truncateUTF16("", 5) != "" || truncateUTF16("abc", 1) != "…" {
		t.Error("edge cases")
	}
}

// A tray that is not up yet never blocks the supervisor, and when it comes up
// it shows the latest status, not the stale first ones.
func TestPublishKeepsTheLatestStatus(t *testing.T) {
	tr := New(nil)
	for i := 0; i < 100; i++ {
		tr.Publish(supervisor.Status{State: supervisor.StateStarting, Text: "Starting: step " + string(rune('A'+i%26))})
	}
	tr.Publish(supervisor.Status{State: supervisor.StateRunning, Text: "Running at http://localhost:3000"})
	st, ok := tr.take()
	if !ok || st.Text != "Running at http://localhost:3000" {
		t.Fatalf("got %+v ok=%v", st, ok)
	}
	if _, ok := tr.take(); ok {
		t.Error("the status was delivered twice")
	}
	select {
	case <-tr.wake:
	default:
		t.Error("no wake-up left for a tray that was not listening")
	}
}

// A one-off notice survives newer statuses that were never shown.
func TestPublishKeepsAnUnshownNotice(t *testing.T) {
	tr := New(nil)
	tr.Publish(supervisor.Status{State: supervisor.StateRunning, Text: "Running at x", Notice: "Updated to v1"})
	tr.Publish(supervisor.Status{State: supervisor.StateStarting, Text: "Starting…"})
	if st, _ := tr.take(); st.Notice != "Updated to v1" || st.Text != "Starting…" {
		t.Fatalf("%+v", st)
	}
}

// Restart is clicked (the handler hides it), the start fails at once, and the
// final status equals the one that was shown before the click: Restart must
// come back — it is the only way out of the state that says "start it again".
func TestRestartComesBackWhenTheStatusIsUnchangedAfterTheClick(t *testing.T) {
	pending := viewOf(supervisor.Status{State: supervisor.StateError, Text: "The roll back could not move Serene Pub's files"})
	shown := pending
	if op := startOp(false, shown, pending); op != opNone {
		t.Fatalf("an unchanged status must touch nothing, got %v", op)
	}
	shown = afterStartClick(shown) // the click handler
	if op := startOp(false, shown, pending); op != opShow {
		t.Fatalf("Restart stayed hidden: %v", op)
	}
	// A status that has no Restart leaves it hidden; one that has it shows it.
	if op := startOp(false, shown, viewOf(supervisor.Status{State: supervisor.StateStarting, Text: "Starting…"})); op != opNone {
		t.Errorf("starting: %v", op)
	}
}

func TestRollBackNowComesBackWhenTheGateStillOffersIt(t *testing.T) {
	gate := viewOf(supervisor.Status{State: supervisor.StateUpdating, Text: "Finishing update…", CanRollBack: true})
	shown := afterRollbackClick(gate)
	if op := rollbackOp(false, shown, gate); op != opShow {
		t.Fatalf("%v", op)
	}
	if op := rollbackOp(false, shown, viewOf(supervisor.Status{State: supervisor.StateUpdating, Text: "Rolling back the update…"})); op != opNone {
		t.Errorf("rolling back: %v", op)
	}
}
