package control

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/doolijb/serene-pub/launcher/internal/runtimefile"
)

const tok = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"

func TestClientSendsBearerAndNoOrigin(t *testing.T) {
	var shut bool
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer "+tok || r.Header.Get("Origin") != "" {
			w.WriteHeader(404)
			return
		}
		switch {
		case r.Method == "GET" && r.URL.Path == "/api/launcher/health":
			w.Write([]byte(`{"version":"0.6.1","ready":false,"state":"starting","pid":7,"startedAt":"x","extra":1}`))
		case r.Method == "POST" && r.URL.Path == "/api/launcher/shutdown":
			shut = true
			w.WriteHeader(202)
			w.Write([]byte(`{"ok":true}`))
		default:
			w.WriteHeader(404)
		}
	}))
	defer srv.Close()
	c := New(&runtimefile.Runtime{ControlURL: srv.URL, Token: tok})
	h, err := c.Health(context.Background())
	if err != nil || h.State != StateStarting || h.Pid != 7 || h.Ready {
		t.Fatalf("health %+v %v", h, err)
	}
	if err := c.Shutdown(context.Background()); err != nil || !shut {
		t.Fatalf("shutdown %v %v", err, shut)
	}
	c.Token = "wrong"
	if _, err := c.Health(context.Background()); err != ErrRefused {
		t.Fatalf("wrong token: %v", err)
	}
}

func TestHealthCarriesFailedTasksAndClients(t *testing.T) {
	bodies := map[string]string{
		"/new": `{"version":"0.6.1","ready":false,"state":"failed","pid":7,"startedAt":"x","failedTasks":["pipelines"],"clients":2}`,
		"/old": `{"version":"0.6.0","ready":true,"state":"ready","pid":7,"startedAt":"x"}`,
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(bodies[r.Header.Get("X-Case")]))
	}))
	defer srv.Close()
	get := func(which string) Health {
		c := New(&runtimefile.Runtime{ControlURL: srv.URL, Token: tok})
		c.HTTP.Transport = caseTransport{which}
		h, err := c.Health(context.Background())
		if err != nil {
			t.Fatal(err)
		}
		return h
	}
	h := get("/new")
	if h.State != StateFailed || len(h.FailedTasks) != 1 || h.FailedTasks[0] != "pipelines" || h.Clients == nil || *h.Clients != 2 {
		t.Fatalf("new server: %+v", h)
	}
	// An older server says nothing about clients: unknown, not zero.
	if h := get("/old"); h.Clients != nil || h.State != StateReady {
		t.Fatalf("old server: %+v", h)
	}
}

type caseTransport struct{ which string }

func (c caseTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	r = r.Clone(r.Context())
	r.Header.Set("X-Case", c.which)
	return http.DefaultTransport.RoundTrip(r)
}

func TestHealthStartupStepAndAttention(t *testing.T) {
	bodies := map[string]string{
		"/step": `{"version":"0.6.1","ready":false,"state":"starting","pid":7,"startedAt":"x",` +
			`"startupStep":{"key":"engine","label":"Moving your pub to a newer database engine","index":2,"count":4,"startedAt":"y","detail":"Step 3 of 8: copying your data out."},"attention":null}`,
		"/attn":      `{"version":"0.6.1","ready":true,"state":"ready","pid":7,"startedAt":"x","startupStep":null,"attention":"engine-stopped"}`,
		"/none":      `{"version":"0.6.0","ready":true,"state":"ready","pid":7,"startedAt":"x"}`,
		"/unknown":   `{"version":"0.7.0","ready":true,"state":"ready","pid":7,"startedAt":"x","attention":"something-new"}`,
		"/malformed": `{"version":"0.7.0","ready":false,"state":"starting","pid":7,"startedAt":"x","startupStep":"nope","attention":5}`,
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(bodies[strings.TrimSuffix(r.URL.Path, "/api/launcher/health")]))
	}))
	defer srv.Close()
	get := func(name string) Health {
		c := New(&runtimefile.Runtime{ControlURL: srv.URL + name, Token: tok})
		h, err := c.Health(context.Background())
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		return h
	}
	if h := get("/step"); h.StartupStep == nil || h.StartupStep.Key != "engine" || h.StartupStep.Index != 2 ||
		h.StartupStep.Count != 4 || h.StartupStep.Detail != "Step 3 of 8: copying your data out." ||
		h.StartupStep.Label != "Moving your pub to a newer database engine" || h.Attention != "" {
		t.Errorf("step %+v", h)
	}
	if h := get("/attn"); h.StartupStep != nil || h.Attention != AttentionEngineStopped || h.State != StateReady {
		t.Errorf("attention %+v", h)
	}
	if h := get("/none"); h.StartupStep != nil || h.Attention != "" || h.State != StateReady {
		t.Errorf("an older server %+v", h)
	}
	if h := get("/unknown"); h.Attention != "" || h.State != StateReady {
		t.Errorf("unknown attention must be ignored: %+v", h)
	}
	// A malformed field never fails the body; the step has no label.
	if h := get("/malformed"); h.State != StateStarting || h.Attention != "" || (h.StartupStep != nil && h.StartupStep.Label != "") {
		t.Errorf("malformed %+v", h)
	}
}
