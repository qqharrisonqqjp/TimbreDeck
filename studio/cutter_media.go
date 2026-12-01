package main

import (
	"context"
	"fmt"
	"io"
	"math"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

const cutterMaxUpload = 80 << 20

var cutterFormats = map[string][]string{
	"mp3":  {"-c:a", "libmp3lame", "-b:a", "192k", "-f", "mp3"},
	"m4a":  {"-c:a", "aac", "-b:a", "192k", "-f", "ipod"},
	"aac":  {"-c:a", "aac", "-b:a", "192k", "-f", "adts"},
	"flac": {"-c:a", "flac", "-f", "flac"},
	"ogg":  {"-c:a", "libvorbis", "-q:a", "5", "-f", "ogg"},
}
var cutterCodecSlot = make(chan struct{}, 1)

func cutterInputFormat(b []byte) string {
	switch {
	case len(b) >= 12 && string(b[:4]) == "RIFF" && string(b[8:12]) == "WAVE":
		return "wav"
	case len(b) >= 4 && string(b[:4]) == "fLaC":
		return "flac"
	case len(b) >= 4 && string(b[:4]) == "OggS":
		return "ogg"
	}
	return mediaDemuxer(b)
}

func cutterEffect(r *http.Request) (string, bool) {
	param := func(k string, low, high float64) (float64, bool) {
		v, err := strconv.ParseFloat(r.URL.Query().Get(k), 64)
		return v, err == nil && v >= low && v <= high
	}
	switch r.PathValue("effect") {
	case "normalize":
		v, ok := param("value", -30, -10)
		return fmt.Sprintf("loudnorm=I=%.2f:TP=-1.5:LRA=11", v), ok
	case "eq":
		v, ok := param("value", -12, 12)
		return fmt.Sprintf("equalizer=f=1500:t=q:w=1:g=%.2f", v), ok
	case "compress":
		v, ok := param("value", -45, 0)
		return fmt.Sprintf("acompressor=threshold=%.7f:ratio=3:attack=15:release=150", math.Pow(10, v/20)), ok
	case "clean":
		v, ok := param("value", 0, 100)
		return fmt.Sprintf("afftdn=nr=%.2f", math.Max(.01, v*.30)), ok
	case "speed":
		speed, a := param("value", .5, 2)
		pitch, b := param("pitch", -12, 12)
		if !a || !b {
			return "", false
		}
		rate := math.Round(48000 * math.Pow(2, pitch/12))
		tempo := speed * 48000 / rate
		filters := []string{"aresample=48000", fmt.Sprintf("asetrate=%.0f", rate), "aresample=48000"}
		for tempo < .5 {
			filters = append(filters, "atempo=0.5")
			tempo *= 2
		}
		for tempo > 2 {
			filters = append(filters, "atempo=2")
			tempo /= 2
		}
		return strings.Join(append(filters, fmt.Sprintf("atempo=%.8f", tempo)), ","), true
	default:
		return "", false
	}
}

// Audio-only converters take uploaded bytes, never a caller-controlled path or command.
func (s *studio) cutterMedia(w http.ResponseWriter, r *http.Request) {
	format := r.PathValue("format")
	encode := format != ""
	effect := r.PathValue("effect") != ""
	codec, ok := cutterFormats[format]
	if encode && !ok {
		fail(w, 400, "未支援呢個輸出格式。")
		return
	}
	filter, valid := cutterEffect(r)
	if effect && !valid {
		fail(w, 400, "請檢查效果參數。")
		return
	}
	select {
	case cutterCodecSlot <- struct{}{}:
	default:
		fail(w, 409, "音訊轉換忙碌，請稍後重試。")
		return
	}
	held := true
	release := func() {
		if held {
			<-cutterCodecSlot
			held = false
		}
	}
	defer release()
	ff, err := exec.LookPath("ffmpeg")
	if err != nil {
		fail(w, 503, "未找到 FFmpeg。PCM WAV 本機剪接仍可使用。")
		return
	}
	dir, err := os.MkdirTemp(s.path("cache"), "cutter-")
	if err != nil {
		fail(w, 500, "開唔到音訊暫存。")
		return
	}
	defer os.RemoveAll(dir)
	in := filepath.Join(dir, "input")
	f, err := os.Create(in)
	if err != nil {
		fail(w, 500, "開唔到音訊暫存。")
		return
	}
	_, err = io.Copy(f, http.MaxBytesReader(w, r.Body, cutterMaxUpload))
	closeErr := f.Close()
	if err != nil || closeErr != nil {
		fail(w, 400, "讀取音檔失敗，單檔上限 80 MiB。")
		return
	}
	f, err = os.Open(in)
	if err != nil {
		fail(w, 500, "讀取音訊暫存失敗。")
		return
	}
	var head [32]byte
	n, _ := io.ReadFull(f, head[:])
	f.Close()
	kind := cutterInputFormat(head[:n])
	if kind == "" || ((encode || effect) && kind != "wav") {
		fail(w, 400, "未能識別音訊容器。")
		return
	}
	if encode || effect {
		seconds, _, e := wavInfo(in)
		if e != nil || seconds > 360 {
			fail(w, 400, "請提交 6 分鐘以內嘅 PCM WAV。")
			return
		}
	}
	ctx, cancel := context.WithTimeout(r.Context(), 95*time.Second)
	defer cancel()
	args := []string{"-nostdin", "-v", "error", "-protocol_whitelist", "file,pipe", "-threads", "1", "-f", kind}
	if kind == "mov" {
		args = append(args, "-enable_drefs", "0")
	}
	args = append(args, "-i", in, "-map", "0:a:0", "-vn", "-sn", "-dn", "-filter_threads", "1", "-ar", "48000", "-ac", "2")
	if encode {
		args = append(args, codec...)
	} else {
		if effect {
			args = append(args, "-af", filter)
		}
		args = append(args, "-c:a", "pcm_s16le", "-t", "361", "-f", "wav")
	}
	out := filepath.Join(dir, "output")
	if exec.CommandContext(ctx, ff, append(args, "-y", out)...).Run() != nil {
		fail(w, 422, "處理失敗；請確認有可用音軌及編碼器。")
		return
	}
	if !encode {
		seconds, _, e := wavInfo(out)
		if e != nil || seconds > 360 {
			fail(w, 422, "音軌超過 6 分鐘或者冇有效聲音。")
			return
		}
		format = "wav"
	}
	audio, err := os.Open(out)
	if err != nil {
		fail(w, 500, "讀取處理結果失敗。")
		return
	}
	defer audio.Close()
	types := map[string]string{"wav": "audio/wav", "mp3": "audio/mpeg", "m4a": "audio/mp4", "aac": "audio/aac", "flac": "audio/flac", "ogg": "audio/ogg"}
	w.Header().Set("Content-Type", types[format])
	release()
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(45 * time.Second))
	http.ServeContent(w, r, "output."+format, time.Time{}, audio)
}
