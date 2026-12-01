package update

import (
	"context"
	"testing"
	"time"

	"github.com/doolijb/serene-pub/launcher/internal/control"
	"github.com/doolijb/serene-pub/launcher/internal/runtimefile"
)

// scriptServer answers health from a list; the last answer repeats.
type scriptServer struct {
	answers []control.Health
	n       int
}

func (s *scriptServer) Spawn() (Proc, error) { return nil, nil }
func (s *scriptServer) Runtime() *runtimefile.Runtime {
	return &runtimefile.Runtime{Schema: 1, Pid: 9, Port: 3000, ControlURL: "http://127.0.0.1:3000", OpenURL: "http://localhost:3000"}
}
func (s *scriptServer) Health(context.Context, *runtimefile.Runtime) (control.Health, error) {
	h := s.answers[min(s.n, len(s.answers)-1)]
	s.n++
	return h, nil
}
func (s *scriptServer) Accepts(*runtimefile.Runtime) bool     { return true }
func (s *scriptServer) Stop(*runtimefile.Runtime, Proc) error { return nil }
func (s *scriptServer) Alive(int) bool                        { return true }

type gateProc struct{ done chan struct{} }

func (p gateProc) Pid() int              { return 9 }
func (p gateProc) Done() <-chan struct{} { return p.done }
func (p gateProc) ExitCode() int         { return 0 }

func runGate(answers []control.Health, onHealth func(*runtimefile.Runtime, control.Health)) GateResult {
	return Gate(&scriptServer{answers: answers}, gateProc{done: make(chan struct{})}, GateOptions{
		OnHealth: onHealth, Sleep: func(time.Duration) {},
	})
}

// OnHealth only watches: every answer reaches it, and the gate decides the
// same with it as without it — an engine-stopped attention is still healthy
// (PG8), a failed state still fails, recovery is still recovery.
func TestOnHealthSeesEveryAnswerAndChangesNoDecision(t *testing.T) {
	step := &control.StartupStep{Key: "update", Label: "Updating the database for this version"}
	cases := map[string][]control.Health{
		"ready after starting": {{State: "starting", StartupStep: step}, {State: "starting"}, {State: "ready"}},
		"attention is healthy": {{State: "starting", StartupStep: step}, {State: "ready", Attention: control.AttentionEngineStopped}},
		"recovery":             {{State: "starting"}, {State: "recovery"}},
		"failed":               {{State: "starting"}, {State: "failed", FailedTasks: []string{"pipelines"}}},
	}
	for name, answers := range cases {
		t.Run(name, func(t *testing.T) {
			var seen []string
			with := runGate(answers, func(_ *runtimefile.Runtime, h control.Health) { seen = append(seen, h.State) })
			without := runGate(answers, nil)
			if with.Outcome != without.Outcome || with.Reason != without.Reason || with.Health.State != without.Health.State {
				t.Fatalf("with %v/%q, without %v/%q", with.Outcome, with.Reason, without.Outcome, without.Reason)
			}
			if len(seen) != len(answers) {
				t.Fatalf("saw %v for %d answers", seen, len(answers))
			}
		})
	}
	if got := runGate(cases["attention is healthy"], nil); got.Outcome != Healthy {
		t.Fatalf("attention must stay healthy: %v", got.Outcome)
	}
}
