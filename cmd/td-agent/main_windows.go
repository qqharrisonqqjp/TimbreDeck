// Windows argv-based bridge. Both GUI and AI resolve the same local layout.
package main

import (
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"syscall"
	"time"
	"unsafe"
)

type session struct {
	URL      string
	Instance string
	PID      int
}

type layout struct {
	Root        string
	Stage       string
	Data        string
	Studio      string
	Tools       string
	ASRAssets   string
	CleanAssets string
	STSAssets   string
}

var desktopEntry = "cli" // The portable builder links the GUI entry from the same launcher.

var loop = regexp.MustCompile(`^http://127\.0\.0\.1:[1-9][0-9]{0,4}$`)

func regular(path string) bool {
	info, err := os.Stat(path)
	return err == nil && info.Mode().IsRegular()
}
func resolve(root, override string) (layout, error) {
	out := layout{Root: root, Stage: root, Studio: filepath.Join(root, "Start.exe"),
		Tools: filepath.Join(root, "tools"), Data: filepath.Join(root, "StudioData")}
	if override != "" {
		out.Data = override
	}
	if !filepath.IsAbs(out.Data) {
		return out, errors.New("TD_STUDIO_DATA requires an absolute path")
	}
	asset := func(name, kind string) string {
		if value := os.Getenv(name); value != "" && filepath.IsAbs(value) {
			return filepath.Clean(value)
		}
		return filepath.Join(root, "assets", kind)
	}
	out.ASRAssets = asset("TIMBREDECK_ASR_ASSETS", "asr")
	out.CleanAssets = asset("TIMBREDECK_CLEAN_ASSETS", "clean")
	out.STSAssets = asset("TIMBREDECK_STS_ASSETS", "sts")
	return out, nil
}
func sessionURL(data string) string {
	b, e := os.ReadFile(filepath.Join(data, "cache", "agent-session.json"))
	if e != nil || len(b) > 4096 {
		return ""
	}
	var m session
	if json.Unmarshal(b, &m) != nil || !loop.MatchString(m.URL) || len(m.Instance) != 32 || m.PID <= 0 {
		return ""
	}
	if _, e = hex.DecodeString(m.Instance); e != nil {
		return ""
	}
	c := http.Client{Transport: &http.Transport{DisableKeepAlives: true, Proxy: nil}, Timeout: 2 * time.Second,
		CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }}
	r, _ := http.NewRequest("GET", m.URL+"/api/agent/info", nil)
	r.Header.Set("X-TimbreDeck-Agent-Instance", m.Instance)
	resp, e := c.Do(r)
	if e != nil {
		return ""
	}
	defer resp.Body.Close()
	var v struct {
		Product, Instance string
		ApiVersion, PID   int
	}
	if resp.StatusCode == 200 && json.NewDecoder(io.LimitReader(resp.Body, 256<<10)).Decode(&v) == nil &&
		v.Product == "TimbreDeck" && v.ApiVersion == 1 && v.Instance == m.Instance && v.PID == m.PID {
		return m.URL
	}
	return ""
}
func ensure(l layout, idle bool) (string, error) {
	if url := sessionURL(l.Data); url != "" {
		return url, nil
	}
	args := []string{"-no-browser", "-data", l.Data}
	if idle {
		args = append(args, "-agent-idle", "10m")
	}
	c := exec.Command(l.Studio, args...)
	c.Dir = l.Stage
	c.Env = append(os.Environ(), "PYTHONPATH=", "PYTHONHOME=", "PYTHONDONTWRITEBYTECODE=1", "PYTHONUTF8=1", "OMP_NUM_THREADS=4",
		"TIMBREDECK_ASR_ASSETS="+l.ASRAssets, "TIMBREDECK_CLEAN_ASSETS="+l.CleanAssets, "TIMBREDECK_STS_ASSETS="+l.STSAssets,
		"MPLCONFIGDIR="+filepath.Join(l.Data, "cache", "mpl"), "NUMBA_CACHE_DIR="+filepath.Join(l.Data, "cache", "numba"), "MODELSCOPE_CACHE="+filepath.Join(l.Data, "cache", "modelscope"))
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000}
	if e := c.Start(); e != nil {
		return "", e
	}
	done := make(chan error, 1)
	go func() { done <- c.Wait() }()
	for i := 0; i < 36; i++ {
		if url := sessionURL(l.Data); url != "" {
			return url, nil
		}
		select {
		case <-done:
			if url := sessionURL(l.Data); url != "" {
				return url, nil
			}
			return "", errors.New("工作室未能啟動；若另一版本正在使用同一資料夾，請先正常結束該版本。")
		case <-time.After(250 * time.Millisecond):
		}
	}
	return "", errors.New("工作室仍未就緒，請稍後查詢 status。")
}
func run() int {
	app, e := os.Executable()
	if e != nil {
		return 1
	}
	l, e := resolve(filepath.Dir(app), os.Getenv("TD_STUDIO_DATA"))
	if e != nil {
		fmt.Fprintln(os.Stderr, e)
		return 2
	}
	args := os.Args[1:]
	if desktopEntry == "desktop" {
		args = append([]string{"open-studio"}, args...)
	}
	if len(args) > 0 {
		switch args[0] {
		case "launcher-info":
			if len(args) != 1 {
				return 2
			}
			if json.NewEncoder(os.Stdout).Encode(l) != nil {
				return 1
			}
			return 0
		case "ensure-running", "open-studio":
			visible := args[0] == "open-studio"
			printOnly := visible && len(args) == 2 && args[1] == "--print-url"
			if len(args) != 1 && !printOnly {
				return 2
			}
			url, e := ensure(l, true)
			if e == nil && visible && !printOnly {
				e = exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", url).Start()
			}
			if e != nil {
				if desktopEntry == "desktop" && !printOnly {
					desktopError(e.Error())
				}
				_ = json.NewEncoder(os.Stdout).Encode(map[string]any{"ok": false, "error": e.Error()})
				return 1
			}
			_ = json.NewEncoder(os.Stdout).Encode(map[string]any{"ok": true, "ready": true, "url": url})
			return 0
		}
	}
	file, operation := "td_agent.py", "cli"
	inbox, exports := filepath.Join(l.Root, "AI-Inbox"), filepath.Join(l.Root, "AI-Exports")
	if len(args) > 0 && args[0] == "mcp" {
		file, operation = "td_mcp.py", "mcp"
		for _, dir := range []string{inbox, exports} {
			if e := os.MkdirAll(dir, 0700); e != nil {
				fmt.Fprintln(os.Stderr, e)
				return 1
			}
		}
		args = append([]string{"--input-root", inbox, "--output-dir", exports}, args[1:]...)
	}
	worker := filepath.Join(l.Tools, "TimbreDeck-AI-Worker.exe")
	var c *exec.Cmd
	if regular(worker) {
		c = exec.Command(worker, append([]string{operation}, args...)...)
	} else {
		// Older developer installs still use the original source-based bridge.
		if !regular(filepath.Join(l.Tools, file)) {
			fmt.Fprintln(os.Stderr, "Missing TimbreDeck-AI-Worker.exe. Extract the complete portable ZIP again.")
			return 1
		}
		py := filepath.Join(os.Getenv("APPDATA"), "uv", "python", "cpython-3.11-windows-x86_64-none", "python.exe")
		if !regular(py) {
			py = "python.exe"
		}
		c = exec.Command(py, append([]string{"-B", "-X", "utf8", filepath.Join(l.Tools, file)}, args...)...)
	}
	c.Stdin, c.Stdout, c.Stderr = os.Stdin, os.Stdout, os.Stderr
	c.Env = append(os.Environ(), "TD_STUDIO_DATA="+l.Data, "TD_AI_OUTPUT="+exports, "PYTHONUTF8=1", "PYTHONIOENCODING=utf-8")
	if e = c.Run(); e != nil {
		if x, ok := e.(*exec.ExitError); ok {
			return x.ExitCode()
		}
		fmt.Fprintln(os.Stderr, e)
		return 1
	}
	return 0
}
func desktopError(message string) {
	text := syscall.StringToUTF16Ptr(message)
	caption := syscall.StringToUTF16Ptr("TimbreDeck")
	show := syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW")
	_, _, _ = show.Call(0, uintptr(unsafe.Pointer(text)), uintptr(unsafe.Pointer(caption)), 0x10)
}

func main() { os.Exit(run()) }
