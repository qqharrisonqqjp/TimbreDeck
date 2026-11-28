package main

import (
	"mime"
	"net/http"
	"strings"
	"unicode"
)

func namePart(raw, fallback string, limit int) string {
	r := []rune(strings.Map(func(c rune) rune {
		if strings.ContainsRune(`<>:"/\|?*`, c) || unicode.IsControl(c) || unicode.Is(unicode.Cf, c) {
			return '_'
		}
		return c
	}, strings.TrimSpace(raw)))
	if len(r) > limit {
		r = r[:limit]
	}
	name := strings.Trim(string(r), " ._")
	stem, _, _ := strings.Cut(name, ".")
	switch strings.ToUpper(stem) {
	case "CON", "PRN", "AUX", "NUL", "COM0", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9", "LPT0", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9", "COM¹", "COM²", "COM³", "LPT¹", "LPT²", "LPT³":
		name = "_" + name
	}
	if name == "" {
		return fallback
	}
	return name
}

func exportName(raw, fallback, ext string) string {
	raw = strings.TrimSpace(raw)
	if strings.HasSuffix(strings.ToLower(raw), ext) {
		raw = raw[:len(raw)-len(ext)]
	}
	return namePart(raw, fallback, 112) + ext
}

func attachExport(w http.ResponseWriter, r *http.Request, fallback, ext string) {
	name := exportName(r.URL.Query().Get("name"), fallback, ext)
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": name}))
}

func preferred(vals ...string) string {
	for _, v := range vals {
		if strings.TrimSpace(v) != "" {
			return v
		}
	}
	return ""
}

func (x recording) exportStem() string {
	i := x.Input
	sts := i.SourceSpeech != "" || i.Mode == "voice-convert"
	kind := "TTS"
	if sts {
		kind = "STS"
	}
	model := namePart(preferred(x.FineTuneName, x.Model, i.Variant, i.Engine), "未知模型", 32)
	audio := namePart(preferred(i.AudioName, x.VoiceName, i.Speaker), "參考錄音", 26)
	line := namePart(firstSentence(i.Text), "", 44)
	return strings.TrimSuffix(strings.Join([]string{model, audio, kind, line}, "_"), "_")
}

func (x cleanRecording) exportStem() string {
	return "去除雜聲_" + namePart(x.Mode, "清理", 25) + "_" + namePart(x.AudioName, "錄音", 48)
}
