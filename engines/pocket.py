"""Optional Kyutai Pocket TTS adapter returning 24 kHz mono 16-bit PCM."""

from __future__ import annotations

import asyncio
import importlib.util
import threading
from typing import Any

_VOICE_CONFIG = {
    "pocket-en-alba": ("english", "alba"),
    "pocket-de-juergen": ("german", "juergen"),
    "pocket-de-juergen-24l": ("german_24l", "juergen"),
}
_MODEL_LOCKS = {
    "english": threading.Lock(),
    "german": threading.Lock(),
    "german_24l": threading.Lock(),
}
_MODELS: dict[str, Any] = {}
_VOICE_STATES: dict[tuple[str, str], Any] = {}


def is_available() -> bool:
    return (
        importlib.util.find_spec("pocket_tts") is not None
        and importlib.util.find_spec("torch") is not None
    )


def _synthesize_sync(text: str, language: str, voice_name: str) -> bytes:
    import numpy as np
    import torch
    from pocket_tts import TTSModel

    with _MODEL_LOCKS[language]:
        model = _MODELS.get(language)
        if model is None:
            model = TTSModel.load_model(language=language)
            if model.sample_rate != 24000:
                raise RuntimeError(
                    f"Pocket TTS returned {model.sample_rate} Hz; expected 24000 Hz."
                )
            _MODELS[language] = model

        state_key = (language, voice_name)
        voice_state = _VOICE_STATES.get(state_key)
        if voice_state is None:
            voice_state = model.get_state_for_audio_prompt(voice_name)
            _VOICE_STATES[state_key] = voice_state

        audio = model.generate_audio(voice_state, text)
        samples = audio.detach().to(device="cpu", dtype=torch.float32).numpy()
        samples = np.asarray(samples).reshape(-1)
        pcm = (np.clip(samples, -1.0, 1.0) * 32767).astype("<i2")
        return pcm.tobytes()


async def synthesize_pcm(text: str, voice: str) -> bytes:
    try:
        language, voice_name = _VOICE_CONFIG[voice]
    except KeyError as exc:
        raise ValueError("Unknown Pocket TTS voice selected.") from exc
    if not is_available():
        raise RuntimeError(
            "Pocket TTS is not installed. Install requirements-local.txt to enable offline voices."
        )
    return await asyncio.to_thread(_synthesize_sync, text, language, voice_name)
