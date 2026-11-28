package main

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
)

// Start.exe and the Windows launcher use the same portable asset layout.
func applicationAssets(group, variable string) (string, error) {
	if p := strings.TrimSpace(os.Getenv(variable)); p != "" {
		if !filepath.IsAbs(p) {
			return "", errors.New("資產位置必須係本機絕對路徑。")
		}
		return filepath.Clean(p), nil
	}
	exe, err := os.Executable()
	if err != nil {
		return "", err
	}
	return filepath.Join(filepath.Dir(exe), "assets", group), nil
}
