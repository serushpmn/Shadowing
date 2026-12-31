"""Microsoft Edge TTS adapter returning 24 kHz mono 16-bit PCM."""

from __future__ import annotations

import asyncio
import os
import subprocess
import tempfile
import wave

import edge_tts
import imageio_ffmpeg

SAMPLE_RATE = 24000
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
EDGE_TTS_SEMAPHORE = asyncio.Semaphore(3)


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
                "1",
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


async def synthesize_pcm(text: str, voice: str) -> bytes:
    communicate = edge_tts.Communicate(
        text,
        voice,
        max_retries=2,
        retry_delay=0.5,
    )
    buffer = bytearray()
    async with EDGE_TTS_SEMAPHORE:
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                buffer.extend(chunk["data"])
    if not buffer:
        raise RuntimeError("No audio was returned by the speech engine.")
    return await asyncio.to_thread(_mp3_to_pcm, bytes(buffer))
