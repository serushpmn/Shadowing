"""Text-to-speech with embedded pause markers using Microsoft Edge neural voices."""

from __future__ import annotations

import asyncio
import io
import os
import re
import subprocess
import tempfile
import wave
from dataclasses import dataclass
from pathlib import Path

import edge_tts
import imageio_ffmpeg

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()

PAUSE_RE = re.compile(
    r"\[pause\s*:\s*(?P<seconds>\d+(?:\.\d+)?)\s*(?:s|sec|secs|seconds)?\]",
    re.IGNORECASE,
)

SAMPLE_RATE = 24000
CHANNELS = 1
SAMPWIDTH = 2

VOICES: list[dict[str, str]] = [
    {
        "id": "en-US-AvaMultilingualNeural",
        "label": "Ava — American, natural",
        "locale": "en-US",
    },
    {
        "id": "en-US-AndrewMultilingualNeural",
        "label": "Andrew — American, warm",
        "locale": "en-US",
    },
    {
        "id": "en-US-EmmaMultilingualNeural",
        "label": "Emma — American, clear",
        "locale": "en-US",
    },
    {
        "id": "en-US-BrianMultilingualNeural",
        "label": "Brian — American, casual",
        "locale": "en-US",
    },
    {
        "id": "en-US-JennyNeural",
        "label": "Jenny — American, friendly",
        "locale": "en-US",
    },
    {
        "id": "en-GB-SoniaNeural",
        "label": "Sonia — British, clear",
        "locale": "en-GB",
    },
    {
        "id": "en-GB-RyanNeural",
        "label": "Ryan — British, warm",
        "locale": "en-GB",
    },
    {
        "id": "en-GB-LibbyNeural",
        "label": "Libby — British, friendly",
        "locale": "en-GB",
    },
]

VOICE_IDS = {voice["id"] for voice in VOICES}
DEFAULT_VOICE = "en-US-AvaMultilingualNeural"


@dataclass(frozen=True)
class Segment:
    kind: str  # "text" | "pause"
    value: str | float


def parse_segments(text: str) -> list[Segment]:
    """Split input into spoken text segments and pause durations (seconds)."""
    segments: list[Segment] = []
    last = 0

    for match in PAUSE_RE.finditer(text):
        before = text[last : match.start()]
        if before.strip():
            segments.append(Segment("text", before.strip()))
        seconds = float(match.group("seconds"))
        if seconds < 0:
            raise ValueError("Pause duration cannot be negative.")
        if seconds > 30:
            raise ValueError("Pause duration cannot exceed 30 seconds.")
        segments.append(Segment("pause", seconds))
        last = match.end()

    trailing = text[last:]
    if trailing.strip():
        segments.append(Segment("text", trailing.strip()))

    if not any(segment.kind == "text" for segment in segments):
        raise ValueError("Enter some English text to speak.")

    return segments


async def synthesize_mp3(text: str, voice: str) -> bytes:
    communicate = edge_tts.Communicate(text, voice)
    buffer = bytearray()
    async for chunk in communicate.stream():
        if chunk["type"] == "audio":
            buffer.extend(chunk["data"])
    if not buffer:
        raise RuntimeError("No audio was returned by the speech engine.")
    return bytes(buffer)


def _mp3_to_pcm(mp3_bytes: bytes) -> bytes:
    with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as src:
        src.write(mp3_bytes)
        src_path = src.name
    wav_path = src_path + ".wav"

    try:
        result = subprocess.run(
            [
                FFMPEG,
                "-y",
                "-i",
                src_path,
                "-acodec",
                "pcm_s16le",
                "-ar",
                str(SAMPLE_RATE),
                "-ac",
                str(CHANNELS),
                wav_path,
            ],
            check=False,
            capture_output=True,
        )
        if result.returncode != 0:
            detail = result.stderr.decode("utf-8", errors="replace")[-400:]
            raise RuntimeError(f"Failed to decode speech audio. {detail}")

        with wave.open(wav_path, "rb") as wav_file:
            return wav_file.readframes(wav_file.getnframes())
    finally:
        for path in (src_path, wav_path):
            try:
                os.unlink(path)
            except OSError:
                pass


def _silence_pcm(duration_s: float) -> bytes:
    frame_count = max(0, int(SAMPLE_RATE * duration_s))
    return b"\x00" * frame_count * CHANNELS * SAMPWIDTH


def _pcm_to_wav(pcm: bytes) -> bytes:
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav_file:
        wav_file.setnchannels(CHANNELS)
        wav_file.setsampwidth(SAMPWIDTH)
        wav_file.setframerate(SAMPLE_RATE)
        wav_file.writeframes(pcm)
    return buffer.getvalue()


def _wav_to_mp3(wav_bytes: bytes) -> bytes:
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as src:
        src.write(wav_bytes)
        src_path = src.name
    mp3_path = src_path + ".mp3"

    try:
        result = subprocess.run(
            [
                FFMPEG,
                "-y",
                "-i",
                src_path,
                "-codec:a",
                "libmp3lame",
                "-qscale:a",
                "2",
                mp3_path,
            ],
            check=False,
            capture_output=True,
        )
        if result.returncode != 0:
            detail = result.stderr.decode("utf-8", errors="replace")[-400:]
            raise RuntimeError(f"Failed to encode MP3. {detail}")
        return Path(mp3_path).read_bytes()
    finally:
        for path in (src_path, mp3_path):
            try:
                os.unlink(path)
            except OSError:
                pass


def _validate_voice_and_format(voice: str, output_format: str) -> str:
    if voice not in VOICE_IDS:
        raise ValueError("Unknown voice selected.")
    fmt = output_format.lower().strip()
    if fmt not in {"mp3", "wav"}:
        raise ValueError("Format must be mp3 or wav.")
    return fmt


async def text_to_pcm(text: str, voice: str) -> bytes:
    """Synthesize one text (including inline pause markers) to PCM bytes."""
    segments = parse_segments(text)
    pcm_parts: list[bytes] = []

    text_indices = [i for i, segment in enumerate(segments) if segment.kind == "text"]
    tasks = [
        synthesize_mp3(str(segments[index].value), voice) for index in text_indices
    ]
    mp3_parts = await asyncio.gather(*tasks)
    mp3_by_index = dict(zip(text_indices, mp3_parts, strict=True))

    for index, segment in enumerate(segments):
        if segment.kind == "pause":
            pcm_parts.append(_silence_pcm(float(segment.value)))
            continue
        pcm_parts.append(_mp3_to_pcm(mp3_by_index[index]))

    return b"".join(pcm_parts)


def _encode_pcm(pcm: bytes, fmt: str) -> tuple[bytes, str]:
    wav_bytes = _pcm_to_wav(pcm)
    if fmt == "wav":
        return wav_bytes, "audio/wav"
    return _wav_to_mp3(wav_bytes), "audio/mpeg"


async def generate_speech(
    text: str,
    voice: str = DEFAULT_VOICE,
    output_format: str = "mp3",
) -> tuple[bytes, str]:
    """Generate speech audio with pauses baked into the file.

    Returns (audio_bytes, media_type).
    """
    fmt = _validate_voice_and_format(voice, output_format)
    pcm = await text_to_pcm(text, voice)
    return _encode_pcm(pcm, fmt)


async def generate_combined_speech(
    texts: list[str],
    voice: str = DEFAULT_VOICE,
    gap_seconds: float = 5.0,
    output_format: str = "mp3",
) -> tuple[bytes, str]:
    """Generate one continuous file: each text, then silence, then the next.

    Inline [pause:Ns] markers inside each text are still honored.
    Items are synthesized sequentially to avoid rate limits.
    """
    fmt = _validate_voice_and_format(voice, output_format)

    cleaned = [text.strip() for text in texts if text and text.strip()]
    if not cleaned:
        raise ValueError("Enter at least one English text.")
    if len(cleaned) > 100:
        raise ValueError("Combined file supports at most 100 texts.")
    if gap_seconds < 0 or gap_seconds > 60:
        raise ValueError("Gap between lines must be between 0 and 60 seconds.")

    for text in cleaned:
        if len(text) > 4000:
            raise ValueError("Each text must be 4000 characters or fewer.")

    pcm_parts: list[bytes] = []
    for index, text in enumerate(cleaned):
        pcm_parts.append(await text_to_pcm(text, voice))
        if index < len(cleaned) - 1 and gap_seconds > 0:
            pcm_parts.append(_silence_pcm(gap_seconds))
        if index < len(cleaned) - 1:
            await asyncio.sleep(0.15)

    return _encode_pcm(b"".join(pcm_parts), fmt)
