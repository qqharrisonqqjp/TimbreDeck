"""Offline TimbreDeck reference-audio worker. Request: one UTF-8 JSON object."""

import contextlib
import hashlib
import json
import math
import os
from pathlib import Path
import sys
import tempfile


OUTPUT_RATE = 32000
UVR_RATE = 44100
DENOISE_RATE = 16000
LIMIT_SECONDS = 180
VR_MODELS = {"uvr-vr-deecho": ("UVR-De-Echo-Normal.pth", 48),
             "uvr-vr-dereverb": ("UVR-DeEcho-DeReverb.pth", 64)}
WEIGHTS = {
    "enhance/vr/UVR-De-Echo-Normal.pth": "b849dd575643b075c257fb7a96c2ef5a79d7a5e7df74a2b319ad47118f1ee769",
    "enhance/vr/UVR-DeEcho-DeReverb.pth": "e644028ec82865dc0fe082bc6fea85a43f7c71cfe375caee2da2d154aa661ee7",
    "enhance/vr/lib_v5/spec_utils.py": "28d0f8e31649f3ac51618a93e10971e0081902b437df78a260ee76c6c8df1a43",
    "enhance/vr/lib_v5/vr_network/layers_new.py": "8cf6c4a3abc26675c95d87e90f60a097e463bbbc7f40f5c9227d0214755ca6c8",
    "enhance/vr/lib_v5/vr_network/nets_new.py": "9bf3dbb080d48c086beb9bb75c7660ec0654f453422f86868634ba7ee5786051",
    "enhance/vr/lib_v5/vr_network/modelparams/4band_v3.json": "c0104bb7aab6a48b418b9a1e45c8970003d3a2459b2538c5f360a154e1c20484",
    "enhance/UVR-MDX-NET-Voc_FT.onnx": "534b2070fcc7df514b13ef660dc8cbb328679c2374d04354a5c42bb14ecce111",
    "enhance/checkpoints/MossFormer2_SE_48K/last_best_checkpoint.pt": "03692b9f773bbd6bb43b9c5a41f96b1e28affd66e13796b7bec66ad3d8b227c6",
    "enhance/checkpoints/MossFormer2_SS_16K/last_best_checkpoint.pt": "00a3a48bda492db1e829b85dd443f8f43a43039a3e90f1a24962ea9caf14a11a",
    "enhance/checkpoints/MossFormer2_SR_48K/last_best_checkpoint_m.pt": "6cbadb2b6b839e444bb65223c69eea162c8ad08f36e9d0a64144672c4095ab36",
    "enhance/checkpoints/MossFormer2_SR_48K/last_best_checkpoint_g.pt": "0bdd13c21466f5963d9d1f86a9d84fc6196868318fe22c6b0a750f041805adda",
    "speech_frcrn_ans_cirm_16k/configuration.json": "bbf0257214a6a5171a0e20b978fcc1d3646ecfb0e3b50b8062b5b6502b641d70",
    "speech_frcrn_ans_cirm_16k/pytorch_model.bin": "477a2f82019b0a2b5bdd51541405d7e585a1f0355e162f3b46bf5c20d79fd612",
}


def verified_asset(assets, name):
    path = assets / name
    if not path.is_file():
        raise ValueError(f"Missing packaged model file: {name}")
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    if digest.hexdigest() != WEIGHTS[name]:
        raise ValueError(f"Packaged model file failed SHA-256 validation: {name}")
    return path


def absolute_path(value, key):
    if not isinstance(value, str) or not Path(value).is_absolute():
        raise ValueError(f"{key} must be an absolute path")
    return Path(value)


def read_request():
    request = json.loads(sys.stdin.buffer.read(64 * 1024 + 1).decode("utf-8-sig"))
    if not isinstance(request, dict):
        raise ValueError("Expected a JSON request object")
    mode = request.get("mode")
    inputs = request.get("inputs")
    gap_ms = request.get("gapMs")
    rate = request.get("sampleRate", OUTPUT_RATE)
    expected_rate = UVR_RATE if mode in VR_MODELS else {"mossformer": 48000, "mossformer-sr": 48000, "mossformer-se-sr": 48000,
                     "mossformer-ss": 16000, "uvr": 44100, "uvr-stems": 44100}.get(mode, OUTPUT_RATE)
    if type(rate) is not int or rate not in (expected_rate, OUTPUT_RATE) or (
            (mode in ("mossformer-ss", "uvr", "uvr-stems") or mode in VR_MODELS) and rate != expected_rate):
        raise ValueError("Invalid output sample rate")
    if mode not in ("denoise", "uvr", "both", "mossformer", "lavasr", "lavasr-denoise",
                    "mossformer-sr", "mossformer-se-sr", "mossformer-ss", "uvr-stems", *VR_MODELS):
        raise ValueError("Unknown cleaning mode")
    if not isinstance(inputs, list) or not 1 <= len(inputs) <= 24:
        raise ValueError("Expected 1–24 input WAVs")
    if type(gap_ms) is not int or not 0 <= gap_ms <= 3000:
        raise ValueError("Gap must be an integer between 0 and 3000 ms")
    if mode == "mossformer-ss" and len(inputs) != 1:
        raise ValueError("Speaker separation expects one recording per job")
    files = [absolute_path(value, "input") for value in inputs]
    output = absolute_path(request.get("output"), "output")
    engine = absolute_path(request.get("engineRoot"), "engineRoot")
    assets = absolute_path(request.get("assets"), "assets")
    if os.path.lexists(output) or not output.parent.is_dir() or output.suffix.lower() != ".wav":
        raise ValueError("Expected a new WAV output in an existing folder")
    return mode, files, output, gap_ms, engine, assets, rate


def resample(data, source_rate, target_rate):
    if source_rate == target_rate:
        return data
    divisor = math.gcd(source_rate, target_rate)
    return resample_poly(data, target_rate // divisor, source_rate // divisor, axis=0)


def frames_at_rate(frames, source_rate, target_rate):
    return (2 * frames * target_rate + source_rate) // (2 * source_rate)


def fit_frames(data, length):
    if len(data) < length:
        padding = [(0, length - len(data))] + [(0, 0)] * (data.ndim - 1)
        return np.pad(data, padding)
    return data[:length]


def finite_samples(data, stage):
    if data.size == 0 or not np.isfinite(data).all():
        raise ValueError(f"{stage} returned empty or invalid sample data")
    return data


def windowed(data, process, size, overlap, stage):
    """Join model windows using a short linear crossfade; retain exact input length."""
    output = np.empty_like(data, dtype=np.float32)
    step = size - overlap
    fade = np.linspace(0, 1, overlap, dtype=np.float32).reshape((-1,) + (1,) * (data.ndim-1))
    for start in range(0, len(data), step):
        end = min(start + size, len(data))
        result = finite_samples(process(data[start:end]), stage)
        if result.shape != data[start:end].shape:
            raise ValueError(f"{stage} returned the wrong frame count")
        if start:
            end_overlap = start + overlap
            output[start:end_overlap] *= 1 - fade
            output[start:end_overlap] += result[:overlap] * fade
            output[end_overlap:end] = result[overlap:]
        else:
            output[:end] = result
        if end == len(data):
            break
    return output


def load_denoiser(assets, device):
    from modelscope.models.audio.ans.frcrn import FRCRN

    config_path = verified_asset(assets, "speech_frcrn_ans_cirm_16k/configuration.json")
    weights_path = verified_asset(assets, "speech_frcrn_ans_cirm_16k/pytorch_model.bin")
    config = json.loads(config_path.read_text(encoding="utf-8"))["model"]
    del config["type"]
    model = FRCRN(**config)
    model.load_state_dict(torch.load(str(weights_path), map_location="cpu", weights_only=True))
    model.eval().to(device)

    def denoise(samples):
        # Match the ModelScope pipeline's active-level normalization, then restore
        # each input's gain so relative loudness between clips is preserved.
        power = samples.astype(np.float64) ** 2
        active = power[power > power.mean()]
        rms = math.sqrt(float(active.mean() if active.size else power.mean()))
        if not rms:
            return samples
        gain = (10 ** (-25 / 20)) / rms

        def infer(segment):
            # FRCRN's overlap-add geometry requires a 320-sample multiple.
            # At least one second and an extra analysis hop cover short clips.
            padded = max(16000, (len(segment) + 639) // 320 * 320)
            normalized = fit_frames(np.ascontiguousarray(segment * gain, dtype=np.float32), padded)
            tensor = torch.from_numpy(normalized[None, :]).to(device)
            with torch.inference_mode():
                enhanced = model(tensor)[4][0].detach().cpu().numpy()
            return enhanced[: len(segment)] / gain

        return windowed(samples, infer, 4 * DENOISE_RATE, DENOISE_RATE // 4, "FRCRN")

    return denoise


def load_uvr(assets, device):
    """UVR 5.6 / MDX-Net Voc_FT: run the original ONNX model on NVIDIA CUDA."""
    import onnxruntime as ort

    if device.type != "cuda":
        raise ValueError("UVR MDX-Net requires NVIDIA CUDA")
    model = verified_asset(assets, "enhance/UVR-MDX-NET-Voc_FT.onnx")
    torch.cuda.init()  # Make the bundled CUDA/cuDNN libraries visible to ORT.
    session = ort.InferenceSession(str(model), providers=["CUDAExecutionProvider"])
    session.disable_fallback()
    if session.get_providers()[0] != "CUDAExecutionProvider":
        raise ValueError("UVR MDX-Net could not initialize the CUDA execution provider")
    inp = session.get_inputs()[0]
    n_fft, hop, compensation = 7680, 1024, 1.021
    bands, cols = 3072, 256
    if list(inp.shape[1:]) != [4, bands, cols]:
        raise ValueError(f"Unexpected MDX-Net input shape: {inp.shape}")
    taper = torch.hann_window(n_fft, device=device)
    print(f"UVR 5.6 Voc_FT provider={session.get_providers()[0]} GPU={torch.cuda.get_device_name(device)}", file=sys.stderr)

    def separate(samples):
        if samples.shape[1] == 1:
            samples = np.repeat(samples, 2, axis=1)
        chunk = hop * (cols - 1)
        trim = n_fft // 2
        stride = chunk - 2 * trim

        def predict(block):
            t = torch.from_numpy(np.ascontiguousarray(fit_frames(block, stride).T)).to(device)
            t = torch.nn.functional.pad(t, (trim, trim))
            spec = torch.stft(t, n_fft, hop, window=taper, return_complex=True)
            x = torch.view_as_real(spec[:, :bands]).permute(0, 3, 1, 2).reshape(1, 4, bands, cols)
            x = x.contiguous().cpu().numpy()
            x[:, :, :3] = 0
            y = session.run(None, {inp.name: x})[0]
            y = torch.from_numpy(y).to(device).reshape(2, 2, bands, cols).permute(0, 2, 3, 1)
            spec = torch.view_as_complex(y.contiguous())
            spec = torch.nn.functional.pad(spec, (0, 0, 0, n_fft // 2 + 1 - bands))
            wav = torch.istft(spec, n_fft, hop, window=taper, length=chunk)
            return (wav[:, trim:trim+len(block)].T * compensation).cpu().numpy()

        return windowed(samples, predict, stride, UVR_RATE // 4, "UVR MDX-Net")

    return separate


def load_vr(mode, assets, device):
    """Run UVR 5.6's two VR 5.1 masks with the upstream 4-band parameters."""
    base = "enhance/vr/"
    name, capacity = VR_MODELS[mode]
    model_file = verified_asset(assets, base + name)
    for name_py in ("spec_utils.py", "vr_network/layers_new.py", "vr_network/nets_new.py"):
        verified_asset(assets, base + "lib_v5/" + name_py)
    config = verified_asset(assets, base + "lib_v5/vr_network/modelparams/4band_v3.json")
    cfg = json.loads(config.read_text(encoding="utf-8"))
    bands = list(cfg["band"].values())
    if len(bands) != 4 or sum(b["crop_stop"]-b["crop_start"] for b in bands) != cfg["bins"]:
        raise ValueError("Invalid UVR multiband configuration")
    sys.path.insert(0, str(assets / base))
    from lib_v5.vr_network.nets_new import CascadedNet

    model = CascadedNet(cfg["bins"] * 2, nout=capacity, nout_lstm=128)
    model.load_state_dict(torch.load(str(model_file), map_location="cpu", weights_only=True), strict=True)
    model.eval().to(device)
    print(f"UVR 5.6 VR {name} device={device}" + (f" GPU={torch.cuda.get_device_name(device)}" if device.type == "cuda" else ""), file=sys.stderr)
    frame_span = 512
    margin = model.offset
    valid = frame_span - 2 * margin
    windows = [torch.hann_window(b["n_fft"], device=device) for b in bands]

    def infer(segment):
        if not np.any(segment):
            return np.zeros_like(segment)
        scale = [frames_at_rate(len(segment), UVR_RATE, b["sr"]) for b in bands]
        # Give the transform an integral common hop at each rate. This retains
        # the final samples when blending windows and writing PCM WAV.
        hops = (scale[-1] + bands[-1]["hl"] - 1) // bands[-1]["hl"]
        originals = [fit_frames(resample(segment, UVR_RATE, b["sr"]), hops*b["hl"]) for b in bands]
        with torch.inference_mode():
            spectra = [
                torch.stft(torch.as_tensor(np.ascontiguousarray(x.T),device=device), b["n_fft"], b["hl"],
                           window=w, pad_mode="constant", return_complex=True)
                for x,b,w in zip(originals,bands,windows)
            ]
            tiles = [spec[:,b["crop_start"]:b["crop_stop"]] for spec,b in zip(spectra,bands)]
            combined = torch.cat(tiles, dim=1)
            combined = torch.nn.functional.pad(combined, (0,0,0,1))
            # Apply the published pre-filter across the high end of the model grid.
            low, high = cfg["pre_filter_start"], cfg["pre_filter_stop"]
            length = combined.shape[-1]
            gain = torch.ones(combined.shape[1], device=device)
            gain[low-1:high] = torch.linspace(1,0,high-low+1,device=device)
            gain[high:] = 0
            combined *= gain[None,:,None]
            magnitude = combined.abs()
            largest = magnitude.max()
            if largest.item() <= 1.e-9:
                return np.zeros_like(segment)
            tail = (-length) % valid
            padded = torch.nn.functional.pad(magnitude/largest, (margin, margin+tail))
            tiles = padded.unfold(-1, frame_span, valid).permute(2,0,1,3)
            masks = [model.predict_mask(batch.contiguous()) for batch in tiles.split(3)]
            mask = torch.cat(masks, dim=0).permute(1,2,0,3).flatten(-2)[...,:length]
            kept = combined * mask
            cursor = 0
            mixed = np.zeros_like(segment)
            for b,w,spec in zip(bands,windows,spectra):
                lo,hi = b["crop_start"],b["crop_stop"]
                recon = torch.zeros_like(spec)
                recon[:,lo:hi] = kept[:,cursor:cursor+hi-lo]
                cursor += hi-lo
                f = torch.arange(spec.shape[1],device=device)
                filt = torch.ones_like(f,dtype=torch.float32)
                if "lpf_start" in b:
                    start,stop = b["lpf_start"]-1,b["lpf_stop"]-1
                    filt *= ((stop-f)/(stop-start)).clamp(0,1)
                if "hpf_start" in b:
                    start,stop=b["hpf_stop"],b["hpf_start"]
                    filt *= ((f-start)/(stop-start)).clamp(0,1)
                recon *= filt[None,:,None]
                pcm = torch.istft(recon,b["n_fft"], b["hl"],window=w,length=hops*b["hl"]).T.cpu().numpy()
                mixed += fit_frames(resample(pcm,b["sr"],UVR_RATE),len(segment))
        return mixed

    def separate(samples):
        if samples.shape[1] == 1:
            samples = np.repeat(samples, 2, axis=1)
        return windowed(samples, infer, UVR_RATE * 12, UVR_RATE // 3, "UVR VR Architecture")

    return separate


def load_clearvoice(task, name, assets, device):
    from clearvoice import ClearVoice
    base = "enhance/checkpoints/" + name + "/"
    filenames = ("last_best_checkpoint_m.pt", "last_best_checkpoint_g.pt") if task == "speech_super_resolution" else ("last_best_checkpoint.pt",)
    for filename in filenames:
        verified_asset(assets, base + filename)
    if (assets / base / "last_best_checkpoint").read_text(encoding="ascii").splitlines() != list(filenames):
        raise ValueError("Unexpected ClearVoice checkpoint list")
    model = ClearVoice(task=task, model_names=[name])
    actual = next(model.models[0].model.parameters()).device
    if actual.type != device.type:
        raise ValueError(f"{name} started on {actual}, expected {device}")
    print(f"{name} device={actual}" + (f" GPU={torch.cuda.get_device_name(actual)}" if actual.type == "cuda" else ""), file=sys.stderr)
    return model


def load_speakers(assets, device):
    model = load_clearvoice("speech_separation", "MossFormer2_SS_16K", assets, device).models[0].model
    size, overlap = 32000, 8000

    def separate(data):
        result = np.empty((len(data), 2), dtype=np.float32)
        fade = np.linspace(0, 1, overlap, dtype=np.float32)[:, None]
        for start in range(0, len(data), size - overlap):
            end = min(start + size, len(data))
            segment = data[start:end]
            if np.any(segment):
                tensor = torch.from_numpy(fit_frames(segment, size)[None, :]).to(device)
                with torch.inference_mode():
                    tracks = np.stack([t[0, :len(segment)].cpu().numpy() for t in model(tensor)], axis=1)
                finite_samples(tracks, "MossFormer2 SS")
            else:
                tracks = np.zeros((len(segment), 2), dtype=np.float32)
            if start:
                old, new = result[start:start+overlap], tracks[:overlap]
                a = old / np.maximum(np.linalg.norm(old, axis=0), 1e-8)
                b = new / np.maximum(np.linalg.norm(new, axis=0), 1e-8)
                similarity = np.abs(a.T @ b)
                if similarity[0, 1] + similarity[1, 0] > similarity[0, 0] + similarity[1, 1]:
                    tracks = tracks[:, ::-1]
                result[start:start+overlap] = old * (1-fade) + tracks[:overlap] * fade
                result[start+overlap:end] = tracks[overlap:]
            else:
                result[:end] = tracks
            if end == len(data):
                break
        # The raw separation network can emit gains well above the input level.
        # Apply a shared gain to preserve relative speaker loudness, never clip.
        peak = float(np.max(np.abs(result)))
        mixture_rms = float(np.linalg.norm(data))
        stem_rms = float(np.linalg.norm(result.sum(axis=1)))
        if peak > 0:
            result *= min(0.98 / peak, mixture_rms / max(stem_rms, 1e-8))
        return result

    return separate


def load_enhancer(mode, engine, assets, device):
    if mode.startswith("mossformer"):
        se = load_clearvoice("speech_enhancement", "MossFormer2_SE_48K", assets, device) if mode != "mossformer-sr" else None
        sr = load_clearvoice("speech_super_resolution", "MossFormer2_SR_48K", assets, device) if mode != "mossformer" else None

        def process(samples, rate):
            data = resample(samples, rate, 48000)
            def infer(x):
                if not np.any(x):
                    return x
                padded = fit_frames(x, max(len(x) + 4096, 12000)).astype(np.float32, copy=False)
                with torch.inference_mode():
                    if se:
                        padded = np.asarray(se(padded[None, :])).reshape(-1).astype(np.float32, copy=False)
                    if sr:
                        padded = np.asarray(sr(padded[None, :])).reshape(-1)
                return padded[:len(x)]
            return windowed(data, infer, 48000*4, 4800, "ClearVoice"), 48000

        return process
    from LavaSR.model import LavaEnhance2
    from LavaSR.enhancer.linkwitz_merge import FastLRMerge
    model = LavaEnhance2(str(engine / "lavasr"), str(device))
    def process(samples, rate):
        model.bwe_model.lr_refiner = FastLRMerge(device=str(device), cutoff=min(rate, 16000)//2, transition_bins=1024)
        data = resample(samples, rate, 48000)
        def infer(x):
            # Vocos emits whole hops and the denoiser can trim its tail.
            # Supply lead-out padding; crop only after the model returns enough audio.
            audio = torch.as_tensor(resample(np.pad(x, (0, 6144)), 48000, 16000), device=device).unsqueeze(0)
            with torch.inference_mode():
                wave = model.enhance(audio, denoise=mode=="lavasr-denoise", batch=False)
            return wave.detach().cpu().numpy().reshape(-1)[:len(x)]
        return windowed(data, infer, 48000*8, 4800, "LavaSR"), 48000
    return process


def process_request(mode, files, output, gap_ms, engine, assets, output_rate):
    global np, sf, resample_poly, torch
    import numpy as np
    import soundfile as sf
    from scipy.signal import resample_poly
    import torch

    entries = []
    for index, file in enumerate(files, 1):
        try:
            info = sf.info(str(file))
            if info.format not in ("WAV", "WAVEX", "RF64") or not 1 <= info.channels <= 2:
                raise ValueError("Expected mono or stereo WAV")
            if info.frames <= 0 or not 8000 <= info.samplerate <= 192000:
                raise ValueError("WAV is empty or uses an unsupported sample rate")
        except Exception as exc:
            raise ValueError(f"Input {index} could not be read: {exc}") from exc
        entries.append((file, info, frames_at_rate(info.frames, info.samplerate, output_rate)))
    gap_frames = gap_ms * output_rate // 1000
    expected = sum(entry[2] for entry in entries) + gap_frames * (len(entries) - 1)
    if expected > LIMIT_SECONDS * output_rate:
        raise ValueError(f"Joined reference is longer than {LIMIT_SECONDS} seconds")

    device_name = os.environ.get("TIMBREDECK_CLEAN_DEVICE", "auto")
    if device_name not in ("auto", "cpu", "cuda"):
        raise ValueError("Unsupported cleaning device")
    if device_name == "auto":
        device_name = "cuda" if torch.cuda.is_available() else "cpu"
    device = torch.device(device_name)
    torch.set_num_threads(min(4, os.cpu_count() or 1))
    if device.type == "cuda" and not torch.cuda.is_available():
        raise ValueError("CUDA was requested but is not available")
    uvr = load_uvr(assets, device) if mode in ("uvr", "both", "uvr-stems") else None
    vr = load_vr(mode, assets, device) if mode in VR_MODELS else None
    denoise = load_denoiser(assets, device) if mode == "denoise" else None
    speakers = load_speakers(assets, device) if mode == "mossformer-ss" else None
    enhance = load_enhancer("mossformer" if mode == "both" else mode, engine, assets, device) if mode not in ("denoise", "uvr", "uvr-stems", "mossformer-ss", *VR_MODELS) else None
    secondary = {"mossformer-ss": "speaker-2.wav", "uvr-stems": "background.wav"}.get(mode)
    channels = 2 if mode in ("uvr", "uvr-stems", *VR_MODELS) else 1
    targets = [output] + ([output.with_name(secondary)] if secondary else [])
    if any(os.path.lexists(path) for path in targets):
        raise ValueError("Expected unused output paths")
    pending = []
    try:
        with contextlib.ExitStack() as stack:
            destinations = []
            for target in targets:
                handle, staging = tempfile.mkstemp(prefix=".clean-", suffix=".wav", dir=str(output.parent))
                os.close(handle)
                pending.append((staging, target))
                destinations.append(stack.enter_context(sf.SoundFile(
                    staging, "w", samplerate=output_rate, channels=channels, format="WAV", subtype="PCM_16")))
            for index, (file, info, length) in enumerate(entries, 1):
                try:
                    samples, rate = sf.read(str(file), dtype="float32", always_2d=True)
                    if samples.shape != (info.frames, info.channels) or rate != info.samplerate:
                        raise ValueError("WAV changed during processing")
                    finite_samples(samples, "WAV decoder")
                    other = None
                    if uvr:
                        mixture = resample(samples, rate, UVR_RATE)
                        samples, rate = uvr(mixture), UVR_RATE
                        if mode == "uvr-stems":
                            other = mixture - samples
                        elif mode == "both":
                            samples = samples.mean(axis=1)
                    elif vr:
                        samples, rate = vr(resample(samples, rate, UVR_RATE)), UVR_RATE
                    else:
                        samples = samples.mean(axis=1)
                    if speakers:
                        separation = speakers(resample(samples, rate, DENOISE_RATE))
                        samples, other, rate = separation[:, 0], separation[:, 1], DENOISE_RATE
                    if denoise:
                        samples = denoise(resample(samples, rate, DENOISE_RATE))
                        rate = DENOISE_RATE
                    if enhance:
                        samples, rate = enhance(samples, rate)
                    for track, destination in zip([samples, other] if secondary else [samples], destinations):
                        track = finite_samples(resample(track, rate, output_rate), "Sample converter")
                        if index > 1 and gap_frames:
                            destination.write(np.zeros((gap_frames, channels), dtype=np.float32))
                        destination.write(np.clip(fit_frames(track, length), -1.0, 32767 / 32768))
                except Exception as exc:
                    raise ValueError(f"Input {index} processing failed: {exc}") from exc
        for staging, target in pending:
            if os.name == "nt":
                os.rename(staging, target)
            else:
                os.link(staging, target)
    finally:
        for staging, _ in pending:
            if os.path.exists(staging):
                os.unlink(staging)
    return {"mode": mode, "device": str(device), "clips": len(files), "frames": expected, "sampleRate": output_rate}


def main():
    sys.dont_write_bytecode = True
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    os.environ["TORCH_FORCE_WEIGHTS_ONLY_LOAD"] = "1"
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TRANSFORMERS_OFFLINE"] = "1"
    try:
        request = read_request()
        # The packaged ClearVoice wrapper resolves its relative checkpoint paths from cwd.
        os.chdir(request[4])
        with contextlib.redirect_stdout(sys.stderr):
            result = process_request(*request)
    except Exception as exc:
        print(f"Audio cleaning failed: {exc}", file=sys.stderr)
        return 1
    print(json.dumps(result))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
