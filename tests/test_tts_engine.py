import asyncio
import io
import threading
import wave

import pytest
from pydantic import ValidationError

from engines import edge
from server import CombinedSpeakRequest, SpeakRequest
import tts_engine
from tts_engine import DEFAULT_VOICE, Segment


def test_parse_segments_splits_text_and_preserves_pauses():
    assert tts_engine.parse_segments("Hello [pause:1.5s] world") == [
        Segment("text", "Hello"),
        Segment("pause", 1.5),
        Segment("text", "world"),
    ]


def test_parse_segments_validates_empty_text_and_pause_limit():
    with pytest.raises(ValueError, match="Enter text to speak"):
        tts_engine.parse_segments("[pause:1s]")
    with pytest.raises(ValueError, match="Geben Sie einen Text"):
        tts_engine.parse_segments("[pause:1s]", language="de")
    with pytest.raises(ValueError, match="cannot exceed 30 seconds"):
        tts_engine.parse_segments("Hello [pause:31s]")


def test_request_models_reject_invalid_input():
    with pytest.raises(ValidationError):
        SpeakRequest(text="")
    with pytest.raises(ValidationError):
        SpeakRequest(text="x" * 4001)
    with pytest.raises(ValidationError):
        CombinedSpeakRequest(texts=[])
    with pytest.raises(ValidationError):
        CombinedSpeakRequest(texts=["Hello"], gap_seconds=61)


def test_generate_speech_validates_before_calling_engine(monkeypatch):
    calls = []

    async def fake_synthesize(text, voice):
        calls.append((text, voice))
        return b"\x01\x00"

    monkeypatch.setattr(tts_engine, "synthesize_edge_pcm", fake_synthesize)
    with pytest.raises(ValueError, match="Unknown voice"):
        asyncio.run(tts_engine.generate_speech("Hello", voice="missing"))
    with pytest.raises(ValueError, match="Format must be mp3 or wav"):
        asyncio.run(tts_engine.generate_speech("Hello", output_format="ogg"))
    assert calls == []


def test_generate_speech_stitches_pauses_with_fake_engine(monkeypatch):
    synthesized = []

    async def fake_synthesize(text, voice):
        synthesized.append((text, voice))
        return b"\x01\x00"

    monkeypatch.setattr(tts_engine, "synthesize_edge_pcm", fake_synthesize)
    audio, media_type = asyncio.run(
        tts_engine.generate_speech(
            "First [pause:0.1s] second",
            voice=DEFAULT_VOICE,
            output_format="wav",
        )
    )

    with wave.open(io.BytesIO(audio), "rb") as wav_file:
        assert media_type == "audio/wav"
        assert wav_file.getnchannels() == 1
        assert wav_file.getsampwidth() == 2
        assert wav_file.getframerate() == 24000
        assert wav_file.getnframes() == 2402
        pcm = wav_file.readframes(wav_file.getnframes())

    assert pcm[:2] == b"\x01\x00"
    assert pcm[2:-2] == b"\x00" * 4800
    assert pcm[-2:] == b"\x01\x00"
    assert set(synthesized) == {("First", DEFAULT_VOICE), ("second", DEFAULT_VOICE)}


def test_mp3_encoding_runs_off_the_event_loop(monkeypatch):
    caller_thread = threading.get_ident()
    encoding_threads = []

    async def fake_synthesize(text, voice):
        return b"\x01\x00"

    def fake_encode(wav_bytes):
        encoding_threads.append(threading.get_ident())
        return b"mp3"

    monkeypatch.setattr(tts_engine, "synthesize_edge_pcm", fake_synthesize)
    monkeypatch.setattr(tts_engine, "_wav_to_mp3", fake_encode)
    audio, media_type = asyncio.run(
        tts_engine.generate_speech("Hello", output_format="mp3")
    )

    assert (audio, media_type) == (b"mp3", "audio/mpeg")
    assert encoding_threads[0] != caller_thread


def test_generate_mp3_with_fake_engine(monkeypatch):
    async def fake_synthesize(text, voice):
        return b"\x00\x00" * 4800

    monkeypatch.setattr(tts_engine, "synthesize_edge_pcm", fake_synthesize)
    audio, media_type = asyncio.run(
        tts_engine.generate_speech("Hello", output_format="mp3")
    )

    assert media_type == "audio/mpeg"
    assert audio
    assert not audio.startswith(b"RIFF")


def test_edge_mp3_decode_with_fake_communicate(monkeypatch):
    mp3_bytes = tts_engine._wav_to_mp3(tts_engine._pcm_to_wav(b"\x00\x00" * 4800))

    class FakeCommunicate:
        def __init__(self, text, voice, *, max_retries, retry_delay):
            pass

        async def stream(self):
            yield {"type": "audio", "data": mp3_bytes}

    monkeypatch.setattr(edge.edge_tts, "Communicate", FakeCommunicate)
    monkeypatch.setattr(edge, "EDGE_TTS_SEMAPHORE", asyncio.Semaphore(3))

    pcm = asyncio.run(edge.synthesize_pcm("Hello", "en-US-test"))

    assert pcm
    assert len(pcm) % 2 == 0


def test_edge_requests_are_limited_and_use_two_backoff_retries(monkeypatch):
    class FakeCommunicate:
        active = 0
        maximum_active = 0
        retry_settings = []

        def __init__(self, text, voice, *, max_retries, retry_delay):
            self.retry_settings.append((max_retries, retry_delay))

        async def stream(self):
            type(self).active += 1
            type(self).maximum_active = max(type(self).maximum_active, type(self).active)
            try:
                await asyncio.sleep(0.01)
                yield {"type": "audio", "data": b"mp3"}
            finally:
                type(self).active -= 1

    caller_thread = threading.get_ident()
    decoder_threads = []

    def fake_decode(mp3_bytes):
        decoder_threads.append(threading.get_ident())
        return b"\x01\x00"

    monkeypatch.setattr(edge.edge_tts, "Communicate", FakeCommunicate)
    monkeypatch.setattr(edge, "EDGE_TTS_SEMAPHORE", asyncio.Semaphore(3))
    monkeypatch.setattr(edge, "_mp3_to_pcm", fake_decode)

    async def synthesize_five():
        return await asyncio.gather(
            *(edge.synthesize_pcm("Hello", "en-US-test") for _ in range(5))
        )

    assert asyncio.run(synthesize_five()) == [b"\x01\x00"] * 5
    assert FakeCommunicate.maximum_active == 3
    assert FakeCommunicate.retry_settings == [(2, 0.5)] * 5
    assert all(thread_id != caller_thread for thread_id in decoder_threads)
