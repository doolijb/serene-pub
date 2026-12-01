package supervisor

import (
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/doolijb/serene-pub/launcher/internal/control"
	"github.com/doolijb/serene-pub/launcher/internal/runtimefile"
	"github.com/doolijb/serene-pub/launcher/internal/update"
)

// Status lines the health body decides (the others live where they happen).
const (
	TextStarting  = "Starting…"
	TextAttention = "Needs attention: the database move stopped"
)

// How often the status watch asks the server (see watchHealth).
const (
	watchStartingEvery = 500 * time.Millisecond // while starting: the gate's own cadence
	watchReadyEvery    = 5 * time.Second        // while ready: only to notice starting or attention change
)

// startingText is "Starting: ‹label›" with the label's first letter lowered
// when the first word is an ordinary capitalised word ("Updating the
// database…" → "updating the database…"). A word that is not (all capitals,
// a digit, or "Serene") is kept as the server wrote it. A step with no label
// — or no step at all, as from an older server — is plain "Starting…".
func startingText(step *control.StartupStep) string {
	if step == nil || step.Label == "" {
		return TextStarting
	}
	return "Starting: " + lowerFirst(step.Label)
}

func lowerFirst(label string) string {
	r, n := utf8.DecodeRuneInString(label)
	if r == utf8.RuneError || !unicode.IsUpper(r) {
		return label
	}
	word := label
	for i, c := range label {
		if c == ' ' {
			word = label[:i]
			break
		}
	}
	if word == "Serene" {
		return label
	}
	for _, c := range word[n:] {
		if !unicode.IsLower(c) {
			return label
		}
	}
	return string(unicode.ToLower(r)) + label[n:]
}

// liveStatus is the status line of a server that answered "ready" (or whose
// controls were refused, so nothing more is known): the attention line when
// the server asks for it, otherwise where it runs.
func liveStatus(h control.Health, rt *runtimefile.Runtime) Status {
	if h.Attention == control.AttentionEngineStopped {
		return Status{State: StateRunning, Text: TextAttention}
	}
	return Status{State: StateRunning, Text: runningText(rt)}
}

// statusFromHealth is the status a health answer asks for, keeping the
// notice and Roll back flag of cur. Only "starting" and "ready" speak for the
// status line; recovery and failed are decisions the start gate makes.
func statusFromHealth(h control.Health, rt *runtimefile.Runtime, cur Status) (Status, bool) {
	var next Status
	switch h.State {
	case control.StateStarting:
		next = Status{State: StateStarting, Text: startingText(h.StartupStep)}
		if h.StartupStep != nil && h.StartupStep.Label != "" {
			next.Detail = h.StartupStep.Detail
		}
	case control.StateReady:
		next = liveStatus(h, rt)
	default:
		return cur, false
	}
	next.Notice, next.CanRollBack = cur.Notice, cur.CanRollBack
	return next, true
}

// healthOwnsLine: the status line is one the health body may rewrite — the
// plain starting state, or a running line it wrote itself. Never "Stopped",
// "Stopping…", "Running in recovery mode", an error, or an update's lines.
func healthOwnsLine(cur Status, rt *runtimefile.Runtime) bool {
	switch cur.State {
	case StateStarting:
		return true
	case StateRunning:
		return cur.Text == runningText(rt) || cur.Text == TextAttention
	}
	return false
}

// applyHealth puts a health answer on the status line — only when p is still
// the owned process, the supervisor is Starting or Running with a line health
// owns, and the text would change. A late answer never overwrites a newer
// state.
func (s *Supervisor) applyHealth(p update.Proc, h control.Health) {
	s.noteClients(p, h)
	s.emitMu.Lock()
	defer s.emitMu.Unlock()
	s.mu.Lock()
	cur, rt := s.status, s.rt
	if s.proc != p || s.quitting || !healthOwnsLine(cur, rt) {
		s.mu.Unlock()
		return
	}
	next, ok := statusFromHealth(h, rt, cur)
	if !ok || next == cur {
		s.mu.Unlock()
		return
	}
	s.status = next
	f := s.o.OnStatus
	s.mu.Unlock()
	if f != nil {
		f(next)
	}
}

// noteClients keeps the client count of the owned server's latest answer.
func (s *Supervisor) noteClients(p update.Proc, h control.Health) {
	s.mu.Lock()
	if s.proc == p {
		s.lastClients = h.Clients
	}
	s.mu.Unlock()
}

// watchHealth keeps the status line true after the start gate has ended: it
// asks health every watchStartingEvery while the server is starting and every
// watchReadyEvery while it is ready (to notice "starting" returning after Try
// again, and attention appearing or clearing). It asks nothing while the
// status is one health does not own, and ends when p is no longer the owned
// process or has exited. One request at a time, 5 s at most each.
func (s *Supervisor) watchHealth(p update.Proc) { go s.watchLoop(p) }

func (s *Supervisor) watchLoop(p update.Proc) {
	startingEvery, readyEvery := s.watchStarting, s.watchReady
	if startingEvery == 0 {
		startingEvery = watchStartingEvery
	}
	if readyEvery == 0 {
		readyEvery = watchReadyEvery
	}
	snapshot := func() (owned bool, cur Status, rt *runtimefile.Runtime) {
		s.mu.Lock()
		defer s.mu.Unlock()
		return s.proc == p && !s.quitting, s.status, s.rt
	}
	for {
		owned, cur, _ := snapshot()
		if !owned {
			return
		}
		every := readyEvery
		if cur.State == StateStarting {
			every = startingEvery
		}
		select {
		case <-p.Done():
			return
		case <-time.After(every):
		}
		owned, cur, rt := snapshot()
		if !owned {
			return
		}
		if !healthOwnsLine(cur, rt) {
			continue
		}
		if rt == nil {
			if rt = s.srv.Runtime(); rt == nil || rt.Pid != p.Pid() {
				continue
			}
		}
		h, err := s.srv.Health(ctxTimeout(5*time.Second), rt)
		if err != nil || (h.Pid != 0 && h.Pid != p.Pid()) {
			continue
		}
		s.applyHealth(p, h)
	}
}
