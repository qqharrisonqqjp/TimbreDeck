"""Exercise the shipped CLI and stdio MCP against an isolated Studio with generated audio."""

import hashlib
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory
import time
from urllib.request import Request, urlopen
import wave


CLI = Path(sys.argv[1]).resolve()
BASELINE = "--baseline" in sys.argv


def wav(path, sample):
    with wave.open(str(path), "wb") as out:
        out.setparams((1, 2, 16000, 0, "NONE", "NONE"))
        out.writeframes(struct.pack("<h", sample) * 32000)


def rpc(method, ident=None, **params):
    return {"jsonrpc": "2.0", "method": method, **({"id": ident} if ident is not None else {}), "params": params}


def call(ident, name, **args):
    return rpc("tools/call", ident, name="timbredeck_" + name, arguments=args)


def json_http(url, path, method="GET"):
    with urlopen(Request(url + path, method=method, headers={"X-TimbreDeck": "1", "Origin": url}), timeout=10) as res:
        return json.load(res)


with TemporaryDirectory(prefix="td-agent-parity-") as folder:
    root = Path(folder).resolve()
    inputs, outputs = root / "AI-Inbox", root / "AI-Exports"
    inputs.mkdir()
    outputs.mkdir()
    voice, back, private = inputs / "對白.wav", inputs / "背景.wav", root / "private.wav"
    wav(voice, 10000)
    wav(back, 2000)
    wav(private, 1000)
    original = [hashlib.sha256(p.read_bytes()).hexdigest() for p in (voice, back)]
    env = {k: v for k, v in os.environ.items() if k not in
           {"TD_STUDIO_URL", "TD_AI_OUTPUT", "TIMBREDECK_ASR_ASSETS", "TIMBREDECK_CLEAN_ASSETS", "TIMBREDECK_STS_ASSETS"}}
    env.update(TD_STUDIO_DATA=str(root / "isolated"), PYTHONUTF8="1")

    def cli(*args, expected=0):
        proc = subprocess.run([str(CLI), *args], env=env, capture_output=True, timeout=55)
        res = json.loads(proc.stdout)
        assert proc.returncode == expected and res["ok"] == (expected == 0), (res, proc.stderr)
        return res

    url = cli("ensure-running")["url"]
    try:
        def mcp(*extra):
            messages = [rpc("initialize", 1, protocolVersion="2025-11-25"), rpc("notifications/initialized"),
                        rpc("tools/list", 2), *extra]
            proc = subprocess.run([str(CLI), "mcp", "--input-root", str(inputs), "--output-dir", str(outputs)],
                                  env=env, capture_output=True, timeout=120, input=b"".join(
                                      json.dumps(msg).encode() + b"\n" for msg in messages))
            assert proc.returncode == 0, proc.stderr
            return {row["id"]: row["result"] for row in map(json.loads, proc.stdout.splitlines())}

        caps = cli("capabilities")
        fmt = mcp()
        names = {spec["name"] for spec in fmt[2]["tools"]}
        if BASELINE:
            assert "cutter" not in caps["actions"] and "models" not in caps["actions"]
            assert "timbredeck_cutter" not in names and "timbredeck_models" not in names
            print("BASELINE 0.2.0: Cutter and model discovery absent from both CLI capabilities and MCP tools/list")
        else:
            assert {"cutter", "models", "sts"}.issubset(caps["actions"]) and caps["stsVoiceProfile"]
            assert all(type(item["engineInstalled"]) is bool for item in caps["engines"].values())
            info = json_http(url, "/api/agent/info")
            schemas = {spec["name"]: spec["inputSchema"]["properties"] for spec in fmt[2]["tools"]}
            assert set(info["cleanModes"]) == set(schemas["timbredeck_clean"]["mode"]["enum"])
            assert set(caps["cutter"]["outputFormats"]) == set(schemas["timbredeck_cutter"]["format"]["enum"])
            catalog = cli("models")
            for key, path in [("asr", "/api/asr/models"), ("sts", "/api/sts/models")]:
                studio = json_http(url, path)
                assert {row["id"] for row in studio} == {row["id"] for row in catalog[key]}
                assert "path" not in str(catalog[key]).lower()
            print("PASS: compiled model discovery matches Studio ASR/STS IDs and clean modes; no file paths")

            timeline = [{"source": str(voice), "start_ms": 250, "end_ms": 1250, "at_ms": 250, "fade_in_ms": 200},
                        {"source": str(back), "track": "background", "end_ms": 500, "at_ms": 500}]
            cmd = ["cutter", "--output-dir", str(outputs)]
            for item in timeline:
                cmd.extend(("--clip", json.dumps(item)))
            rendered = cli(*cmd)
            artifact = rendered["artifacts"][0]
            assert rendered["durationMs"] == 1250
            with wave.open(artifact["path"], "rb") as audio:
                assert (audio.getnchannels(), audio.getframerate(), audio.getnframes()) == (2, 48000, 60000)
                for ms, expected in [(100, 0), (250, 0), (350, 5000), (600, 12000), (1100, 10000)]:
                    audio.setpos(ms * 48)
                    assert struct.unpack("<hh", audio.readframes(1)) == (expected, expected)
            assert artifact["sha256"] == hashlib.sha256(Path(artifact["path"]).read_bytes()).hexdigest()
            print("PASS: compiled CLI cut, silence, fade, stereo mix and SHA-256 verified against exact samples")

            replies = mcp(call(3, "models", variant="v5turbo"),
                          call(4, "cutter", clips=timeline, track="background"),
                          call(5, "cutter", clips=[{"source": str(private)}]),
                          call(6, "cutter", clips=[{"source": str(voice), "end_ms": True}]),
                          rpc("resources/list", 7))
            assert replies[3]["structuredContent"]["asr"] == catalog["asr"]
            separated = replies[4]["structuredContent"]
            assert separated["track"] == "background" and separated["durationMs"] == 1000
            link = replies[7]["resources"][0]
            assert link["uri"] == separated["artifacts"][0]["uri"] and link["mimeType"] == "audio/wav"
            assert replies[5]["isError"] and replies[6]["isError"]
            assert original == [hashlib.sha256(p.read_bytes()).hexdigest() for p in (voice, back)]
            print("PASS: compiled MCP independent background export and resource link; rejects private paths and invalid clip fields")

            duplicate = json.dumps({"source": str(voice), "at_ms": 0})
            assert cli("cutter", "--clip", duplicate, "--clip", duplicate, expected=1)["error"]["code"] == "usage"
            if caps["cutter"]["ffmpeg"]:
                files = mcp(call(3, "cutter", clips=timeline, effect="speed", effect_value=2,
                                 pitch=1, format="flac"))
                effect = files[3]["structuredContent"]
                assert not files[3]["isError"], effect
                made = effect["artifacts"][0]
                assert effect["durationMs"] < 1250 and made["type"] == "audio/flac"
                assert Path(made["path"]).read_bytes().startswith(b"fLaC")
                decoded = cli("cutter", "--clip", json.dumps({"source": made["path"]}), "--output-dir", str(outputs))
                with wave.open(decoded["artifacts"][0]["path"], "rb") as audio:
                    assert audio.getnframes() > 0 and audio.getframerate() == 48000
                print("PASS: FFmpeg speed/pitch, FLAC export via compiled MCP and FLAC re-import")
            else:
                result = cli(*cmd, "--format", "flac", expected=1)
                assert result["error"]["code"] == "ffmpeg_missing"
                print("PASS: without FFmpeg, PCM still works and compressed export reports dependency")
    finally:
        json_http(url, "/api/studio/exit", method="POST")
        # Exit acknowledges before the Windows process releases studio.lock.
        lock = root / "isolated/config/studio.lock"
        for _ in range(100):
            try:
                lock.unlink(missing_ok=True)
                break
            except PermissionError:
                time.sleep(0.05)
