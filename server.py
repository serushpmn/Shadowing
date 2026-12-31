"""Lightweight Shadowing TTS server."""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from tts_engine import (
    DEFAULT_VOICE,
    DEFAULT_VOICES,
    available_voices,
    generate_combined_speech,
    generate_speech,
)

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"

app = FastAPI(title="Shadowing", docs_url=None, redoc_url=None)


class SpeakRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=4000)
    voice: str = DEFAULT_VOICE
    format: str = "mp3"


class CombinedSpeakRequest(BaseModel):
    texts: list[str] = Field(..., min_length=1, max_length=100)
    gap_seconds: float = Field(5.0, ge=0, le=60)
    voice: str = DEFAULT_VOICE
    format: str = "mp3"


def _audio_response(audio: bytes, media_type: str, filename_stem: str) -> Response:
    extension = "wav" if media_type == "audio/wav" else "mp3"
    return Response(
        content=audio,
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{filename_stem}.{extension}"',
            "Cache-Control": "no-store",
        },
    )


@app.get("/api/voices")
async def list_voices() -> dict:
    return {
        "voices": available_voices(),
        "default": DEFAULT_VOICE,
        "defaults": DEFAULT_VOICES,
    }


@app.post("/api/speak")
async def speak(body: SpeakRequest) -> Response:
    try:
        audio, media_type = await generate_speech(
            text=body.text,
            voice=body.voice,
            output_format=body.format,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001 - surface engine failures cleanly
        raise HTTPException(
            status_code=502,
            detail=f"Speech generation failed: {exc}",
        ) from exc

    return _audio_response(audio, media_type, "shadowing")


@app.post("/api/speak-combined")
async def speak_combined(body: CombinedSpeakRequest) -> Response:
    try:
        audio, media_type = await generate_combined_speech(
            texts=body.texts,
            voice=body.voice,
            gap_seconds=body.gap_seconds,
            output_format=body.format,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001 - surface engine failures cleanly
        raise HTTPException(
            status_code=502,
            detail=f"Combined speech generation failed: {exc}",
        ) from exc

    return _audio_response(audio, media_type, "shadowing_continuous")


@app.get("/")
async def index() -> FileResponse:
    return FileResponse(STATIC / "index.html")


app.mount("/static", StaticFiles(directory=STATIC), name="static")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("server:app", host="127.0.0.1", port=7860, reload=True)
