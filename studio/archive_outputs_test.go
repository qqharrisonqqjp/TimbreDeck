package main

import (
	"archive/zip"
	"context"
	"encoding/json"
	"mime"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestArchiveOutputScopeAndVerification(t *testing.T) {
	s, err := openStudio(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	key := strings.Repeat("1", 32)
	record := recording{ID: key, Created: time.Now(), Input: request{Engine: "gpt-sovits", Variant: "v5dev", AudioName: "參考", Text: "測試台詞。"}, Model: "v5dev"}
	p := s.path("outputs", key)
	if err := os.MkdirAll(p, 0700); err != nil {
		t.Fatal(err)
	}
	for name, contents := range map[string][]byte{"speech.wav": cleanFixtureWAV(32000), "execution.json": []byte("{}")} {
		if err := os.WriteFile(filepath.Join(p, name), contents, 0600); err != nil {
			t.Fatal(err)
		}
	}
	if err := writeJSON(filepath.Join(p, "record.json"), record); err != nil {
		t.Fatal(err)
	}
	ref := s.path("voices", strings.Repeat("c", 64)+".wav")
	if err := os.WriteFile(ref, cleanFixtureWAV(32000), 0600); err != nil {
		t.Fatal(err)
	}
	plan, items, err := s.archiveCandidates()
	if err != nil || plan.Count != 1 || !strings.HasPrefix(items[0].entry, "v5dev/v5dev_參考_TTS_測試台詞。_") {
		t.Fatal(plan, items, err)
	}
	stale := httptest.NewRecorder()
	req := httptest.NewRequest("POST", "/api/archives", strings.NewReader(`{"name":"Test ZIP","token":"stale"}`))
	s.startArchive(stale, req)
	if stale.Code != 409 || !installedFile(items[0].source) {
		t.Fatal("stale preview changed data", stale.Code)
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if err := s.publishArchive(ctx, key, "Cancelled.zip", plan, items); err == nil || !installedFile(items[0].source) {
		t.Fatal("cancellation should leave the source")
	}
	if err := s.publishArchive(context.Background(), key, "封存.zip", plan, items); err != nil {
		t.Fatal(err)
	}
	if installedFile(items[0].source) || !installedFile(ref) || !installedFile(filepath.Join(p, "record.json")) ||
		!installedFile(filepath.Join(p, "execution.json")) {
		t.Fatal("not all of the expected files were preserved")
	}
	a, err := zip.OpenReader(s.path(archiveDir, key, "archive.zip"))
	if err != nil {
		t.Fatal(err)
	}
	defer a.Close()
	digests, err := a.Open("SHA256.json")
	if err != nil {
		t.Fatal(err)
	}
	defer digests.Close()
	var m map[string]string
	if err := json.NewDecoder(digests).Decode(&m); err != nil || len(m[items[0].entry]) != 64 {
		t.Fatal("ZIP contents could not be verified")
	}
	got := httptest.NewRecorder()
	export := httptest.NewRequest("GET", "/api/archives/"+key+"?name=%E8%A9%A6%E8%81%BD.zip", nil)
	export.SetPathValue("id", key)
	s.downloadArchive(got, export)
	_, names, err := mime.ParseMediaType(got.Header().Get("Content-Disposition"))
	if got.Code != 200 || err != nil || names["filename"] != "試聽.zip" {
		t.Fatal(got.Code, got.Header(), err)
	}
}

func TestArchiveExportNamesAndV5VariantGuard(t *testing.T) {
	if name := exportName("../NUL.txt\r\n:?.wav", "fallback", ".wav"); strings.ContainsAny(name, "\\/\r\n:?") {
		t.Fatal(name)
	}
	if got := exportName("NUL", "fallback", ".zip"); got != "_NUL.zip" {
		t.Fatal(got)
	}
	tmp := filepath.Join(t.TempDir(), "lora.pth")
	if err := os.WriteFile(tmp, []byte("07data"), 0600); err != nil {
		t.Fatal(err)
	}
	if verifyV5Header("v5dev", tmp) != nil || verifyV5Header("v5turbo", tmp) == nil {
		t.Fatal("V5 slots must not accept the other variant")
	}
	_, err := newTTSTarget(request{Engine: "gpt-sovits", Variant: "v5turbo"}, "", "", &trainedModel{Model: "v5dev"})
	if err == nil {
		t.Fatal("resident target mixed up V5 variants")
	}
}
