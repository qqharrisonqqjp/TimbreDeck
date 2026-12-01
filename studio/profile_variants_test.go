package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"testing"
)

func TestVoiceProfileVariantDefaultsRoundTrip(t *testing.T) {
	s, err := openStudio(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	variants := []string{"v2Pro", "v5dev", "v5turbo"}
	models := map[string]string{}
	for _, v := range variants {
		key := id()
		models[v] = key
		root := s.path("finetunes", key)
		if err := os.MkdirAll(root, 0700); err != nil {
			t.Fatal(err)
		}
		meta := trainedModel{Engine: "gpt-sovits", Model: v, SourceRevision: trainingRevision(v), GPT: "qa.ckpt", SoVITS: "qa.pth", Name: "QA " + v}
		if err := writeJSON(filepath.Join(root, "model.json"), meta); err != nil {
			t.Fatal(err)
		}
		for name, content := range map[string]string{"qa.ckpt": "fixture", "qa.pth": map[string]string{"v2Pro": "qa", "v5dev": "07", "v5turbo": "08"}[v]} {
			if err := os.WriteFile(filepath.Join(root, name), []byte(content+" fixture only"), 0600); err != nil {
				t.Fatal(err)
			}
		}
	}
	ref := id() + id()
	if err := os.WriteFile(s.path("voices", ref+".wav"), toneFixture(), 0600); err != nil {
		t.Fatal(err)
	}
	payload := voiceProfile{Name: "QA profile", Reference: ref, Language: "ja", Transcript: "QA",
		ModelProject: models["v2Pro"], ModelDefaults: map[string]string{"v5dev": models["v5dev"], "v5turbo": models["v5turbo"]}}
	raw := func(p voiceProfile) []byte {
		b, err := json.Marshal(p)
		if err != nil {
			t.Fatal(err)
		}
		return b
	}
	h := s.routes(cleanTestHost)
	result := cleanCall(t, h, "POST", "/api/profiles", raw(payload), 201)
	var saved voiceProfile
	if err := json.Unmarshal(result.Body.Bytes(), &saved); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(saved.ModelProjects, []string{models["v2Pro"], models["v5turbo"], models["v5dev"]}) {
		t.Fatalf("links: %+v", saved.ModelProjects)
	}
	expect := func(v, selected string, base bool, want string) {
		t.Helper()
		q := request{VoiceID: saved.ID, Engine: "gpt-sovits", Variant: v, ModelProject: selected, UseBaseModel: base}
		if _, err := s.resolveProfile(&q); err != nil || q.ModelProject != want || q.Reference != ref {
			t.Fatalf("variant %s: %+v %v", v, q, err)
		}
	}
	for _, v := range variants {
		expect(v, "", false, models[v])
	}
	expect("", "", false, models["v2Pro"])
	expect("v5dev", "", true, "")
	expect("v5dev", models["v5dev"], false, models["v5dev"])
	saved.ModelDefaults["v5dev"] = models["v5turbo"]
	cleanCall(t, h, "PUT", "/api/profiles/"+saved.ID, raw(saved), 422)
	expect("v5dev", "", false, models["v5dev"])
	saved.ModelDefaults["v5dev"] = ""
	saved.ModelDefaults["v2Pro"] = ""
	cleanCall(t, h, "PUT", "/api/profiles/"+saved.ID, raw(saved), 200)
	expect("v2Pro", "", false, "")
	expect("v5dev", "", false, "")
	expect("v5turbo", "", false, models["v5turbo"])
	saved.ModelDefaults["bogus"] = ""
	cleanCall(t, h, "PUT", "/api/profiles/"+saved.ID, raw(saved), 422)
	if err := os.Remove(s.path("finetunes", models["v5turbo"], "qa.ckpt")); err != nil {
		t.Fatal(err)
	}
	expect("v5turbo", "", false, "")
}
