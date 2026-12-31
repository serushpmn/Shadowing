# Shadowing

A focused text-to-speech web app for language practice, narration, and
shadowing exercises. Generate natural-sounding speech with precise pauses that
are written directly into the exported MP3 or WAV file.

## Features

- Natural English and German neural voices
- Insert `0.4s`, `1s`, or `2s` pauses with one click
- Custom pause markers for precise timing
- In-browser playback and replay controls
- MP3 and WAV downloads
- Batch processing for up to 100 text entries
- ZIP download for generated batch files
- One continuous audio file with configurable pauses between lines
- Optional local speech generation with Kyutai Pocket TTS
- No account or database required

## Available voices

| Language | Voice | Locale |
| --- | --- | --- |
| English | Ava | American |
| English | Andrew | American |
| English | Emma | American |
| English | Brian | American |
| English | Jenny | American |
| English | Sonia | British |
| English | Ryan | British |
| English | Libby | British |
| Deutsch | Tanja | Germany |
| Deutsch | Christoph | Germany |
| Deutsch | Ingrid | Austria |
| Deutsch | Jonas | Austria |
| Deutsch | Leni | Switzerland |
| Deutsch | Jan | Switzerland |
| English (offline) | Alba | Pocket TTS |
| Deutsch (offline) | Jürgen | Pocket TTS |
| Deutsch (offline) | Jürgen, higher quality and slower | Pocket TTS `german_24l` |

Online voices use Microsoft Edge neural TTS. Offline Pocket TTS voices appear
when the optional package is installed.

## Getting started

### Prerequisites

- Python 3.10 or newer
- Internet access for Microsoft Edge TTS

The optional Pocket TTS package currently supports Python 3.10–3.14. The
Edge TTS app remains usable without it, including on newer Python versions.

### Installation

```bash
git clone https://github.com/serushpmn/Shadowing.git
cd Shadowing

python -m venv .venv
```

Activate the virtual environment:

**Windows**

```powershell
.venv\Scripts\Activate.ps1
```

**macOS/Linux**

```bash
source .venv/bin/activate
```

Install dependencies:

```bash
pip install -r requirements.txt
```

To enable offline Pocket TTS voices, install its optional dependency as well:

```bash
pip install -r requirements-local.txt
```

Pocket TTS downloads model weights on first use. Accept the terms on the
[Hugging Face model page](https://huggingface.co/kyutai/pocket-tts) and log in
with `hf auth login` if prompted. After the models are cached, speech generation
runs locally.

### Run locally

```bash
python server.py
```

Open <http://127.0.0.1:7860>.

## Usage

### Single text

1. Select a voice.
2. Choose English or Deutsch and enter text in the editor.
3. Place the cursor where a pause is needed and select `0.4s`, `1s`, or `2s`.
4. Generate the audio.
5. Play, seek, replay, stop, or download the result.

You can also write pause markers directly:

```text
Hello. [pause:1s] How are you today?
```

Pause durations may range from `0` to `30` seconds.

German text supports characters such as `ä`, `ö`, `ü`, and `ß`, along with dates
and numbers. For example:

```text
Am Mittwoch, dem 3. Oktober, fahren wir um 14:30 Uhr los. Die Straße ist 2,5 Kilometer lang.
```

### Batch text

The Batch tab accepts:

- Blank-line-separated texts
- Numbered lines such as `1. ...`
- Separator blocks using `---`
- `Sample 17` / `Sample 18` style blocks

Use **Organize** to review and edit detected entries, then **Generate All**.
Generated files can be downloaded individually or together as a ZIP archive.

The **one complete file** option combines multiple lines into a continuous audio
track with a fixed pause between each line.

## Technology

- [Python](https://www.python.org/) and [FastAPI](https://fastapi.tiangolo.com/)
- [edge-tts](https://github.com/rany2/edge-tts) for Microsoft neural voices
- [Kyutai Pocket TTS](https://github.com/kyutai-labs/pocket-tts) as an optional offline engine
- [FFmpeg](https://ffmpeg.org/) via `imageio-ffmpeg` for pause stitching and export
- Vanilla HTML, CSS, and JavaScript

## How it works

The server parses text into spoken and pause segments, synthesizes each spoken
segment, and combines the returned audio with exact silence. The resulting PCM
is exported as MP3 or WAV before being returned to the browser.

## Project structure

```text
.
├── server.py          # FastAPI application and API routes
├── tts_engine.py      # Voice synthesis and audio processing
├── requirements.txt   # Python dependencies
├── requirements-local.txt # Optional Pocket TTS dependency
├── engines/           # Edge and Pocket PCM synthesis adapters
├── tests/
│   └── test_tts_engine.py # Offline engine and input-validation tests
└── static/
    ├── index.html     # Web interface
    ├── app.js         # Playback and batch behavior
    ├── styles.css     # Interface styles
    └── zip.js         # ZIP download support
```

## Privacy

Text is sent to the configured Microsoft Edge TTS service for synthesis. The
application does not include a database or account system. Pocket TTS synthesis
runs locally after model download. Generated text and audio are not stored
persistently by this project.

## Model and voice licenses

The [Kyutai Pocket TTS model repository](https://huggingface.co/kyutai/pocket-tts)
declares **CC-BY-4.0**. Its model access page includes the applicable terms.
Voice recordings have their own terms: Alba MacKenna's entry is **CC0** per the
Kyutai [voice repository](https://huggingface.co/kyutai/tts-voices), while the
built-in Jürgen prompt is hosted in the Pocket TTS model repository, marked
**CC-BY-4.0**. Other voice assets can have different conditions; check the
Hugging Face [per-voice license information](https://huggingface.co/kyutai/tts-voices)
before redistribution.

## Troubleshooting

**The app opens but audio generation fails**

- Confirm the computer has internet access.
- Reinstall dependencies with `pip install -r requirements.txt`.
- Make sure the text is under 4,000 characters for a single request.

**The audio format is invalid or missing**

- Use `mp3` or `wav` as the requested format.
- If FFmpeg errors appear, reinstall `imageio-ffmpeg`:

  ```bash
  pip install --upgrade imageio-ffmpeg
  ```

## Tests

Install pytest in the active environment with `python -m pip install pytest`,
then run `python -m pytest`.

## License

No license has been added to this repository. Add a `LICENSE` file before
redistributing or publishing a release.
