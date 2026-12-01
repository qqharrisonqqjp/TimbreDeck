"""Bounded, non-destructive Audio Cutter rendering for the headless AI channel."""

from array import array
import io
import sys
import wave


RATE = 48_000
MAX_MS = 360_000
MAX_BYTES = 80 << 20
MAX_CLIPS = 24
TRACKS = ("dialogue", "background")
FORMATS = {"wav": "audio/wav", "mp3": "audio/mpeg", "m4a": "audio/mp4", "aac": "audio/aac",
           "flac": "audio/flac", "ogg": "audio/ogg"}
INPUTS = frozenset(FORMATS) | {"mp4", "mov"}
EFFECTS = {"normalize": (-30, -10), "eq": (-12, 12), "compress": (-45, 0),
           "clean": (0, 100), "speed": (0.5, 2)}
CLIP_FIELDS = {"start_ms": (0, MAX_MS), "end_ms": (1, MAX_MS), "at_ms": (0, MAX_MS),
               "fade_in_ms": (0, 2000), "fade_out_ms": (0, 2000), "gain_start_percent": (0, 100)}


def clips(items):
    if not 1 <= len(items) <= MAX_CLIPS:
        raise ValueError("Provide 1 to 24 explicit clips.")
    for item in items:
        if (not isinstance(item, dict) or set(item) - {"source", "track", *CLIP_FIELDS}
                or not isinstance(item.get("source"), str) or not 1 <= len(item["source"]) <= 4096):
            raise ValueError("Each clip needs a source and only documented Cutter fields.")
        if item.get("track", "dialogue") not in TRACKS:
            raise ValueError("Use the dialogue or background track.")
        for key, (lo, hi) in CLIP_FIELDS.items():
            if key in item and (type(item[key]) is not int or not lo <= item[key] <= hi):
                raise ValueError(f"Clip {key} must be an integer from {lo} through {hi}.")
        if item.get("end_ms", MAX_MS) <= item.get("start_ms", 0):
            raise ValueError("Clip end_ms must be after start_ms.")
    return items


def pcm(data):
    try:
        if data[:4] != b"RIFF" or len(data) != int.from_bytes(data[4:8], "little") + 8:
            raise ValueError("Invalid WAV container.")
        with wave.open(io.BytesIO(data), "rb") as src:
            channels, width, rate, frames = src.getparams()[:4]
            if width != 2 or channels not in (1, 2) or not 1 <= rate <= 192000 or not 0 < frames <= rate * MAX_MS // 1000:
                raise ValueError("Use a mono/stereo 16-bit PCM WAV up to six minutes or enable FFmpeg.")
            samples = array("h")
            samples.frombytes(src.readframes(frames))
            if len(samples) != frames * channels:
                raise ValueError("WAV has incomplete frames.")
            if sys.byteorder != "little":
                samples.byteswap()
        return samples, channels, rate, frames
    except (wave.Error, EOFError) as exc:
        raise ValueError("Unsupported WAV encoding.") from exc


def render(edits, sources, scope, check_deadline):
    placed, cursors = [], dict.fromkeys(TRACKS, 0)
    for clip, key in edits:
        track = clip.get("track", "dialogue")
        _, _, rate, frames = sources[key]
        start = clip.get("start_ms", 0) * RATE // 1000
        available = frames * RATE // rate
        end = clip["end_ms"] * RATE // 1000 if "end_ms" in clip else available
        if not 0 <= start < end <= available:
            raise ValueError("Trim range is outside the available source audio.")
        at = clip["at_ms"] * RATE // 1000 if "at_ms" in clip else cursors[track]
        stop = at + end - start
        if stop > MAX_MS * RATE // 1000:
            raise ValueError("Timeline exceeds six minutes.")
        if any(t == track and at < b and a < stop for t, a, b, *_ in placed):
            raise ValueError("Clips on the same track overlap. Use separate tracks for layering.")
        cursors[track] = max(cursors[track], stop)
        placed.append((track, at, stop, start, key, clip))
    active = [row for row in placed if scope in ("mix", row[0])]
    if not active:
        raise ValueError("The selected track has no clips.")
    # Stereo mix. With at most one clip per track at any point, the second
    # addition is the final sum, so saturating samples here cannot lose a third contribution.
    length = max(row[2] for row in active)
    output = array("h", [0]) * (length * 2)
    single_track = len({row[0] for row in active}) == 1
    for track, at, stop, start, key, clip in sorted(active, key=lambda row: (row[0] != "background", row[1])):
        samples, channels, rate, frames = sources[key]
        duration = stop - at
        fade_in = clip.get("fade_in_ms", 0) * RATE // 1000
        fade_out = clip.get("fade_out_ms", 0) * RATE // 1000
        gain_start = clip.get("gain_start_percent", 100) / 100
        check_deadline()
        if (single_track and rate == RATE and channels == 2
                and not fade_in and not fade_out and gain_start == 1):
            output[2 * at:2 * stop] = samples[2 * start:2 * (start + duration)]
            continue
        for i in range(duration):
            if i % RATE == 0:
                check_deadline()
            native, fraction = divmod((start + i) * rate, RATE)
            here = native * channels
            nxt = min(native + 1, frames - 1) * channels
            envelope = min(1, i / fade_in if fade_in else 1, (duration - i - 1) / fade_out if fade_out else 1)
            gain = envelope * (gain_start + (1 - gain_start) * i / max(1, duration - 1))
            for channel in range(2):
                ch = min(channel, channels - 1)
                value = samples[here + ch] + (samples[nxt + ch] - samples[here + ch]) * fraction / RATE
                pos = 2 * (at + i) + channel
                output[pos] = max(-32768, min(32767, output[pos] + round(value * gain)))
    if sys.byteorder != "little":
        output.byteswap()
    stream = io.BytesIO()
    with wave.open(stream, "wb") as target:
        target.setparams((2, 2, RATE, length, "NONE", "not compressed"))
        target.writeframes(output.tobytes())
    return stream.getvalue(), round(length * 1000 / RATE, 3)
