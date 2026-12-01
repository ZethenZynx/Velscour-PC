"""Render six short, original achievement fanfares from CC0 orchestral samples.

Requires: python -m pip install numpy soundfile
The source WAVs are downloaded into a temporary directory and are not packaged.
"""
from __future__ import annotations

from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlopen

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets/audio/legacy-celebrations"
RATE = 44100
TAG = "1.1.0"
SOURCES = {
    "violin": ("Strings/Violin Section/susVib/VlnEns_susVib_C4_v1.wav", 261.6256),
    "cello": ("Strings/Cello Section/susvib/susvib_G3_v1_1.wav", 195.9977),
    "horn": ("Brass/F Horn/sus/MOHorn_sus_C3_v1_1.wav", 130.8128),
    "trumpet": ("Brass/Trumpet/sus/Sum_SHTrumpet_sus_G3_v1_rr1.wav", 195.9977),
    "timpani": ("Percussion/Timpani/Timpani3_Hit_v3_rr1_Sum.wav", None),
    "harp": ("Strings/Harp/KSHarp_G3_mf.wav", 195.9977),
}
NOTES = {"D3":146.8324,"F3":174.6141,"A3":220.0,"D4":293.6648,"F4":349.2282,"G4":391.9954,"A4":440.0,"D5":587.3295,"F5":698.4565}


def sample_urls(path: str) -> bytes:
    encoded = "/".join(part.replace(" ", "%20").replace("#", "%23") for part in path.split("/"))
    url = f"https://raw.githubusercontent.com/sgossner/VSCO-2-CE/{TAG}/{encoded}"
    with urlopen(url, timeout=60) as response:
        return response.read()


def read_sources(temp: Path):
    result = {}
    for name, (path, root_hz) in SOURCES.items():
        filename = temp / f"{name}.wav"
        filename.write_bytes(sample_urls(path))
        audio, rate = sf.read(filename, dtype="float32", always_2d=True)
        if rate != RATE:
            raise RuntimeError(f"Unexpected rate for {path}: {rate}")
        # Most library samples are stereo; center mono files without widening them artificially.
        if audio.shape[1] == 1:
            audio = np.repeat(audio, 2, axis=1)
        result[name] = (audio, root_hz)
    return result


def add_note(mix, source, root_hz, note_hz, start, length, gain, pan=0.0, attack=0.055, release=0.18):
    audio, _ = source
    start_frame = int(start * RATE)
    requested = min(int(length * RATE), max(0, len(mix) - start_frame))
    if requested <= 0:
        return
    ratio = root_hz / note_hz
    source_indices = np.arange(requested, dtype=np.float64) * ratio
    valid = source_indices < len(audio)
    frames = np.zeros((requested, 2), dtype=np.float32)
    for channel in range(2):
        frames[valid, channel] = np.interp(source_indices[valid], np.arange(len(audio)), audio[:, channel]).astype(np.float32)
    atk = min(requested, max(1, int(attack * RATE)))
    rel = min(requested, max(1, int(release * RATE)))
    envelope = np.ones(requested, dtype=np.float32)
    envelope[:atk] = np.linspace(0.015, 1.0, atk, dtype=np.float32)
    envelope[-rel:] *= np.linspace(1.0, 0.0, rel, dtype=np.float32)
    balance = float(np.clip(pan, -1, 1))
    stereo = np.array([np.sqrt(1 - balance) * 0.7071, np.sqrt(1 + balance) * 0.7071], dtype=np.float32)
    mix[start_frame:start_frame + requested] += frames * envelope[:, None] * float(gain) * stereo[None, :]


def add_hit(mix, source, start, gain, pan=0.0):
    audio, _ = source
    start_frame = int(start * RATE)
    count = min(len(audio), len(mix) - start_frame)
    if count <= 0:
        return
    fade = np.exp(-np.arange(count, dtype=np.float32) / (RATE * 0.62))
    balance = float(np.clip(pan, -1, 1))
    stereo = np.array([np.sqrt(1 - balance) * 0.7071, np.sqrt(1 + balance) * 0.7071], dtype=np.float32)
    mix[start_frame:start_frame + count] += audio[:count] * fade[:, None] * gain * stereo[None, :]


def chord(mix, samples, at, length, pitches, gain, instruments=("cello", "violin")):
    for index, pitch in enumerate(pitches):
        instrument = instruments[index % len(instruments)]
        source = samples[instrument]
        add_note(mix, source, source[1], NOTES[pitch], at, length, gain / max(1, len(pitches)), pan=(index % 3 - 1) * 0.2)


def render_one(samples, points, duration):
    mix = np.zeros((round(duration * RATE), 2), dtype=np.float32)
    # A minor-key D-to-A-to-D motif keeps the cues recognizable while each
    # tier adds orchestral sections and a longer resolution.
    if points == 5:
        melody = [("D4", .03), ("F4", .24), ("A4", .47), ("D5", .71)]
        chord(mix, samples, .02, .85, ("D3", "A3", "D4"), .12)
        for n, (pitch, at) in enumerate(melody):
            src = samples["harp"] if n < 3 else samples["violin"]
            add_note(mix, src, src[1], NOTES[pitch], at, .29, .22, pan=(-.2 + n * .12), attack=.012, release=.12)
    elif points == 10:
        melody = [("D4", .04), ("F4", .27), ("A4", .50), ("G4", .76), ("D5", 1.05)]
        chord(mix, samples, .03, 1.35, ("D3", "A3", "D4", "F4"), .15)
        for n, (pitch, at) in enumerate(melody):
            add_note(mix, samples["violin"], samples["violin"][1], NOTES[pitch], at, .38, .19, pan=(-.28 + n * .12), attack=.04, release=.17)
            if n in (0, 2, 4): add_note(mix, samples["harp"], samples["harp"][1], NOTES[pitch], at, .21, .085, pan=.3, attack=.008, release=.12)
        add_note(mix, samples["horn"], samples["horn"][1], NOTES["D3"], .96, .42, .16, attack=.06, release=.2)
    elif points == 25:
        melody = [("D4", .04), ("F4", .35), ("A4", .68), ("D5", 1.05), ("A4", 1.43)]
        chord(mix, samples, .02, 1.85, ("D3", "A3", "D4", "F4"), .18)
        for n, (pitch, at) in enumerate(melody):
            add_note(mix, samples["violin"], samples["violin"][1], NOTES[pitch], at, .49, .17, pan=(-.25 + n * .11), attack=.05, release=.20)
            if n in (0, 2, 4): add_note(mix, samples["trumpet"], samples["trumpet"][1], NOTES[pitch], at, .28, .11, pan=.15, attack=.035, release=.16)
        add_hit(mix, samples["timpani"], .04, .12); add_hit(mix, samples["timpani"], 1.35, .1, .2)
    elif points == 50:
        melody = [("D4", .03), ("F4", .38), ("A4", .72), ("G4", 1.08), ("D5", 1.45), ("A4", 1.88)]
        chord(mix, samples, .03, 2.35, ("D3", "A3", "D4", "F4", "A4"), .21)
        for n, (pitch, at) in enumerate(melody):
            add_note(mix, samples["violin"], samples["violin"][1], NOTES[pitch], at, .58, .16, pan=(-.3 + n * .1), attack=.055, release=.22)
            if n in (0, 2, 4, 5): add_note(mix, samples["trumpet"], samples["trumpet"][1], NOTES[pitch], at, .42, .13, pan=.18, attack=.035, release=.18)
        for at in (.04, .91, 1.75): add_hit(mix, samples["timpani"], at, .13 if at else .15)
        for at, pitch in ((.1,"D4"),(.96,"A4"),(1.83,"D5")): add_note(mix, samples["horn"], samples["horn"][1], NOTES[pitch], at, .5, .12, attack=.065, release=.22)
    elif points == 100:
        melody = [("D4", .04), ("F4", .55), ("A4", 1.08), ("G4", 1.62), ("D5", 2.18), ("A4", 2.70)]
        chord(mix, samples, .04, 3.24, ("D3", "A3", "D4", "F4", "A4"), .23)
        chord(mix, samples, .5, 2.7, ("D4", "F4", "A4", "D5"), .1, ("violin", "cello"))
        for n, (pitch, at) in enumerate(melody):
            add_note(mix, samples["violin"], samples["violin"][1], NOTES[pitch], at, .75, .17, pan=(-.28 + n * .1), attack=.07, release=.28)
            if n in (0, 2, 4, 5): add_note(mix, samples["trumpet"], samples["trumpet"][1], NOTES[pitch], at, .54, .145, pan=.18, attack=.04, release=.24)
        for at in (.04, 1.1, 2.2): add_hit(mix, samples["timpani"], at, .15)
        for at, pitch in ((.2,"D3"),(1.2,"A3"),(2.25,"D4")): add_note(mix, samples["horn"], samples["horn"][1], NOTES[pitch], at, .75, .16, attack=.09, release=.3)
    else:
        melody = [("D4", .05), ("F4", .62), ("A4", 1.2), ("G4", 1.78), ("D5", 2.36), ("A4", 2.94), ("F4", 3.52), ("D5", 4.1)]
        chord(mix, samples, .04, 4.72, ("D3", "A3", "D4", "F4", "A4"), .24)
        chord(mix, samples, .82, 3.82, ("D4", "F4", "A4", "D5"), .11, ("violin", "cello"))
        for n, (pitch, at) in enumerate(melody):
            add_note(mix, samples["violin"], samples["violin"][1], NOTES[pitch], at, .83, .17, pan=(-.3 + n * .085), attack=.075, release=.32)
            if n in (0, 2, 4, 6, 7): add_note(mix, samples["trumpet"], samples["trumpet"][1], NOTES[pitch], at, .6, .15, pan=.16, attack=.045, release=.26)
            if n in (0, 3, 5, 7): add_note(mix, samples["harp"], samples["harp"][1], NOTES[pitch], at, .26, .055, pan=.3, attack=.01, release=.13)
        for at in (.04, 1.05, 2.05, 3.18, 4.08): add_hit(mix, samples["timpani"], at, .17 if at in (.04, 4.08) else .12)
        for at, pitch in ((.12,"D3"),(1.25,"A3"),(2.38,"D4"),(3.52,"A3"),(4.18,"D4")): add_note(mix, samples["horn"], samples["horn"][1], NOTES[pitch], at, .84, .16, attack=.09, release=.33)

    # Gentle stereo room tail from delayed reflections (no synthesized tones).
    dry = mix.copy()
    for delay, gain, side in ((.12,.11,.2),(.23,.07,-.2),(.37,.04,.1)):
        shift = round(delay * RATE)
        if shift < len(mix):
            mix[shift:] += dry[:-shift] * gain * np.array([1 - side, 1 + side], dtype=np.float32)[None, :]
    peak = float(np.max(np.abs(mix))) or 1.0
    if peak > .84: mix *= .84 / peak
    # Fade the complete cue cleanly to silence; preserve the final musical chord.
    fade_frames = min(round(.24 * RATE), len(mix))
    mix[-fade_frames:] *= np.linspace(1, 0, fade_frames, dtype=np.float32)[:, None]
    return mix


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix="velscour-legacy-cc0-") as temp_dir:
        samples = read_sources(Path(temp_dir))
        for points, duration in ((5, 1.0), (10, 1.5), (25, 2.0), (50, 2.5), (100, 3.5), (250, 5.0)):
            output = render_one(samples, points, duration)
            path = OUT / f"legacy-{points}.ogg"
            sf.write(path, output, RATE, format="OGG", subtype="VORBIS")
            print(f"{path.relative_to(ROOT)} {duration:.1f}s {path.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
