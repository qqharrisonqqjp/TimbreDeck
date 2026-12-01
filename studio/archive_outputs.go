package main

import (
	"archive/zip"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const archiveDir = "archives"

type archiveItem struct {
	source, entry string
	info          os.FileInfo
}

type archivePlan struct {
	Count int    `json:"count"`
	Bytes int64  `json:"bytes"`
	Token string `json:"token"`
}

type savedArchive struct {
	ID      string    `json:"id"`
	Name    string    `json:"name"`
	Count   int       `json:"count"`
	Bytes   int64     `json:"bytes"`
	Created time.Time `json:"created"`
}

func (s *studio) archiveCandidates() (archivePlan, []archiveItem, error) {
	var plan archivePlan
	var items []archiveItem
	h := sha256.New()
	for _, group := range []string{"outputs", cleanOutputDir, autoDatasetDir, "training-runs"} {
		dirs, err := os.ReadDir(s.path(group))
		if errors.Is(err, os.ErrNotExist) {
			continue
		}
		if err != nil || !s.managedPath(s.path(group)) {
			return plan, nil, fmt.Errorf("未能讀取 %s", group)
		}
		for _, dir := range dirs {
			key := dir.Name()
			if !dir.IsDir() || !hexID(key, 32) || !s.managedPath(s.path(group, key)) {
				continue
			}
			var model, name string
			var files []string
			switch group {
			case "outputs":
				var x recording
				if readJSON(s.path(group, key, "record.json"), &x) != nil || x.ID != key {
					continue
				}
				model, name, files = preferred(x.FineTuneName, x.Model, x.Input.Variant, x.Input.Engine), x.exportStem(), []string{"speech.wav", "parts.zip"}
			case cleanOutputDir:
				x, ok := s.readCleanRecording(key)
				if !ok {
					continue
				}
				model, name, files = x.Mode, x.exportStem(), []string{"clean.wav"}
				if x.Secondary != "" {
					files = append(files, x.Secondary+".wav")
				}
			case autoDatasetDir:
				if _, ok := s.readAutoDataset(key); !ok {
					continue
				}
				model, name, files = "共用資料集", "訓練集_共用", []string{"dataset.zip"}
			case "training-runs":
				var x trainingRun
				if readJSON(s.path(group, key, "record.json"), &x) != nil || x.ID != key || x.Status == "running" {
					continue
				}
				model = preferred(x.Variant, "v2Pro")
				name, files = "訓練集_"+model, []string{"dataset.zip"}
			}
			for _, file := range files {
				src := s.path(group, key, file)
				info, err := os.Lstat(src)
				if errors.Is(err, os.ErrNotExist) {
					continue
				}
				if err != nil || !info.Mode().IsRegular() || !s.managedPath(src) {
					return plan, nil, errors.New("輸出檔案位置不符，未作任何清理。")
				}
				ext := filepath.Ext(file)
				if group == cleanOutputDir && file != "clean.wav" {
					ext = "_" + file
				}
				// Unique for identical names, also across reruns.
				entry := namePart(model, "未知模型", 38) + "/" + namePart(name, "輸出", 87) + "_" + key + ext
				items = append(items, archiveItem{src, entry, info})
				fmt.Fprintf(h, "%s\x00%s\x00%d\x00%d\x00", src, entry, info.Size(), info.ModTime().UnixNano())
				plan.Bytes += info.Size()
			}
		}
	}
	plan.Count, plan.Token = len(items), fmt.Sprintf("%x", h.Sum(nil))
	return plan, items, nil
}

func (s *studio) planArchive(w http.ResponseWriter, _ *http.Request) {
	s.files.Lock()
	defer s.files.Unlock()
	plan, _, err := s.archiveCandidates()
	if err != nil {
		fail(w, 500, err.Error())
		return
	}
	send(w, 200, plan)
}

func (s *studio) startArchive(w http.ResponseWriter, r *http.Request) {
	var q struct {
		Name, Token string
	}
	if !decode(w, r, &q) {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.busy() {
		fail(w, 409, "請等候目前作業完成。")
		return
	}
	s.files.Lock()
	plan, items, err := s.archiveCandidates()
	s.files.Unlock()
	if err != nil || plan.Count == 0 || plan.Token != q.Token || plan.Count > 10000 {
		fail(w, 409, "沒有可封存的檔案，或清單已有變動／超過上限。請重新確認。")
		return
	}
	ctx, j, _ := s.reserveLocked("timbredeck", "archive")
	go func() {
		s.finish(s.publishArchive(ctx, j.ID, exportName(q.Name, "TimbreDeck_輸出封存", ".zip"), plan, items))
	}()
	send(w, 202, j)
}

func (s *studio) publishArchive(ctx context.Context, id, name string, plan archivePlan, items []archiveItem) error {
	dir := s.path(archiveDir)
	if err := s.ensureManagedDirectory(dir); err != nil {
		return err
	}
	if free, err := freeSpace(dir); err != nil || free < plan.Bytes+(32<<20) {
		return errors.New("磁碟空間不足以先建立封存 ZIP；原檔保留。")
	}
	temp, err := os.MkdirTemp(dir, ".archive-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(temp)
	pending := filepath.Join(temp, "archive.zip")
	if err := createVerifiedArchive(ctx, pending, items); err != nil {
		return fmt.Errorf("ZIP 未通過校驗，原檔保留：%w", err)
	}
	zipInfo, err := os.Stat(pending)
	if err != nil {
		return err
	}
	if err := writeJSON(filepath.Join(temp, "record.json"), savedArchive{id, name, plan.Count, zipInfo.Size(), time.Now().UTC()}); err != nil {
		return err
	}
	s.files.Lock()
	defer s.files.Unlock()
	for _, item := range items {
		if !s.managedPath(item.source) || !archiveUnchanged(item) {
			return errors.New("原檔有變動，未清理任何檔案。")
		}
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	final := filepath.Join(dir, id)
	if err := os.Rename(temp, final); err != nil {
		return err
	}
	paths := make([]string, len(items))
	for i, item := range items {
		paths[i] = item.source
	}
	// ZIP is already durable and readable before detaching any original. The
	// existing removal transaction rolls renamed files back if a rename fails.
	if err := removeResources(paths, func() error { return nil }); err != nil {
		return fmt.Errorf("已保留驗證 ZIP，但原檔清理未完成：%w", err)
	}
	return nil
}

func archiveUnchanged(item archiveItem) bool {
	now, e := os.Lstat(item.source)
	return e == nil && now.Mode().IsRegular() && os.SameFile(now, item.info) &&
		now.Size() == item.info.Size() && now.ModTime() == item.info.ModTime()
}

func createVerifiedArchive(ctx context.Context, pending string, items []archiveItem) error {
	out, err := os.Create(pending)
	if err != nil {
		return err
	}
	z := zip.NewWriter(out)
	digests := map[string]string{}
	err = func() error {
		for _, item := range items {
			if !archiveUnchanged(item) {
				return errors.New("file changed")
			}
			if _, exists := digests[item.entry]; exists {
				return errors.New("duplicate ZIP entry")
			}
			method := uint16(zip.Deflate)
			if strings.HasSuffix(item.entry, ".zip") {
				method = zip.Store
			}
			entry, err := z.CreateHeader(&zip.FileHeader{Name: item.entry, Method: method})
			if err != nil {
				return err
			}
			f, err := cleanOpen(item.source)
			if err != nil {
				return err
			}
			hash := sha256.New()
			n, err := io.Copy(io.MultiWriter(hash, entry), checkingReader{ctx, f})
			if err := errors.Join(err, f.Close()); err != nil {
				return err
			}
			if n != item.info.Size() || !archiveUnchanged(item) {
				return errors.New("file changed")
			}
			digests[item.entry] = fmt.Sprintf("%x", hash.Sum(nil))
		}
		entry, err := z.Create("SHA256.json")
		if err != nil {
			return err
		}
		return json.NewEncoder(entry).Encode(digests)
	}()
	if err = errors.Join(err, z.Close(), out.Sync(), out.Close()); err != nil {
		return err
	}
	verify, err := zip.OpenReader(pending)
	if err != nil {
		return err
	}
	defer verify.Close()
	if len(verify.File) != len(digests)+1 {
		return errors.New("archive inventory mismatch")
	}
	for _, f := range verify.File {
		r, err := f.Open()
		if err != nil {
			return err
		}
		hash := sha256.New()
		_, err = io.Copy(hash, checkingReader{ctx, r})
		if err = errors.Join(err, r.Close()); err != nil {
			return err
		}
		if f.Name != "SHA256.json" && digests[f.Name] != fmt.Sprintf("%x", hash.Sum(nil)) {
			return errors.New("archive checksum mismatch")
		}
	}
	return nil
}

func (s *studio) listArchives(w http.ResponseWriter, _ *http.Request) {
	rows := []savedArchive{}
	entries, err := os.ReadDir(s.path(archiveDir))
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		fail(w, 500, "未能讀取封存。")
		return
	}
	for _, d := range entries {
		var row savedArchive
		if d.IsDir() && hexID(d.Name(), 32) && s.managedPath(s.path(archiveDir, d.Name())) &&
			readJSON(s.path(archiveDir, d.Name(), "record.json"), &row) == nil && row.ID == d.Name() &&
			installedFile(s.path(archiveDir, row.ID, "archive.zip")) {
			rows = append(rows, row)
		}
	}
	send(w, 200, rows)
}

func (s *studio) downloadArchive(w http.ResponseWriter, r *http.Request) {
	key := r.PathValue("id")
	var row savedArchive
	if !hexID(key, 32) || !s.managedPath(s.path(archiveDir, key)) ||
		readJSON(s.path(archiveDir, key, "record.json"), &row) != nil || row.ID != key {
		http.NotFound(w, r)
		return
	}
	s.serveTrainingZIP(w, r, s.path(archiveDir, key, "archive.zip"), row.Name)
}
