package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestResolveUsesOneInstallation(t *testing.T) {
	dir := t.TempDir()
	for _, name := range []string{"TIMBREDECK_ASR_ASSETS", "TIMBREDECK_CLEAN_ASSETS", "TIMBREDECK_STS_ASSETS"} {
		t.Setenv(name, "")
	}
	write := func(relative string) {
		file := filepath.Join(dir, relative)
		if err := os.MkdirAll(filepath.Dir(file), 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file, []byte("fixture"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	write("Start.exe")
	a, err := resolve(dir, "")
	if err != nil || a.Studio != filepath.Join(dir, "Start.exe") || a.Data != filepath.Join(dir, "StudioData") ||
		a.ASRAssets != filepath.Join(dir, "assets", "asr") || a.CleanAssets != filepath.Join(dir, "assets", "clean") ||
		a.STSAssets != filepath.Join(dir, "assets", "sts") {
		t.Fatalf("portable launch mismatch: %+v %v", a, err)
	}
	write("source/local-active.txt")
	write("source/sts-active.txt")
	write("source/Start-STS.exe")
	b, err := resolve(dir, "")
	if err != nil || b != a {
		t.Fatalf("obsolete marker changed canonical layout: %+v %v", b, err)
	}
	special := filepath.Join(dir, "工作區")
	t.Setenv("TIMBREDECK_ASR_ASSETS", filepath.Join(special, "asr"))
	c, err := resolve(dir, special)
	if err != nil || c.Data != special || c.ASRAssets != filepath.Join(special, "asr") {
		t.Fatal("override ignored")
	}
	if _, err = resolve(dir, "relative"); err == nil {
		t.Fatal("relative override accepted")
	}
}
