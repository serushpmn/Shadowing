(() => {
  const MAX_BATCH_ITEMS = 100;
  const MAX_ITEM_CHARS = 4000;
  const QUEUE_GAP_MS = 180;
  const DEFAULT_ITEM_MS = 3500;

  const languageEl = document.getElementById("language");
  const voiceEl = document.getElementById("voice");
  const formatEl = document.getElementById("format");
  const batchFormatEl = document.getElementById("batch-format");
  const textEl = document.getElementById("text");
  const textLabelEl = document.getElementById("text-label");
  const generateBtn = document.getElementById("generate");
  const statusEl = document.getElementById("status");
  const charCountEl = document.getElementById("char-count");
  const playerPanel = document.getElementById("player-panel");
  const audioEl = document.getElementById("audio");
  const playPauseBtn = document.getElementById("play-pause");
  const stopBtn = document.getElementById("stop");
  const replayBtn = document.getElementById("replay");
  const downloadLink = document.getElementById("download");
  const seekEl = document.getElementById("seek");
  const currentTimeEl = document.getElementById("current-time");
  const durationEl = document.getElementById("duration");
  const playbackSpeedEl = document.getElementById("playback-speed");
  const loopToggle = document.getElementById("loop-toggle");
  const themeToggle = document.getElementById("theme-toggle");
  const singleLive = document.getElementById("single-live");
  const singleLiveTitle = document.getElementById("single-live-title");
  const singleLiveMeta = document.getElementById("single-live-meta");
  const singleLiveBar = document.getElementById("single-live-bar");

  const panelSingle = document.getElementById("panel-single");
  const panelBatch = document.getElementById("panel-batch");
  const batchPasteEl = document.getElementById("batch-paste");
  const batchDetectCountEl = document.getElementById("batch-detect-count");
  const batchEntriesEl = document.getElementById("batch-entries");
  const batchEntryCountEl = document.getElementById("batch-entry-count");
  const batchOrganizeBtn = document.getElementById("batch-organize");
  const batchAddEntryBtn = document.getElementById("batch-add-entry");
  const batchClearBtn = document.getElementById("batch-clear");
  const batchGenerateBtn = document.getElementById("batch-generate");
  const batchPauseBtn = document.getElementById("batch-pause");
  const batchCancelBtn = document.getElementById("batch-cancel");
  const batchDownloadAllBtn = document.getElementById("batch-download-all");
  const batchRetryFailedBtn = document.getElementById("batch-retry-failed");
  const batchContinuousBtn = document.getElementById("batch-continuous");
  const batchGapEl = document.getElementById("batch-gap");
  const continuousPlayer = document.getElementById("continuous-player");
  const continuousAudio = document.getElementById("continuous-audio");
  const continuousPlayBtn = document.getElementById("continuous-play");
  const continuousReplayBtn = document.getElementById("continuous-replay");
  const continuousSeekEl = document.getElementById("continuous-seek");
  const continuousCurrentTimeEl = document.getElementById("continuous-current-time");
  const continuousDurationEl = document.getElementById("continuous-duration");
  const continuousSpeedEl = document.getElementById("continuous-speed");
  const continuousLoopBtn = document.getElementById("continuous-loop");
  const continuousDownload = document.getElementById("continuous-download");
  const continuousLive = document.getElementById("continuous-live");
  const continuousLiveTitle = document.getElementById("continuous-live-title");
  const continuousLiveMeta = document.getElementById("continuous-live-meta");
  const continuousLiveBar = document.getElementById("continuous-live-bar");
  const batchResultsEl = document.getElementById("batch-results");
  const batchStatusEl = document.getElementById("batch-status");
  const batchProgressLabel = document.getElementById("batch-progress-label");
  const batchProgressState = document.getElementById("batch-progress-state");
  const batchProgressBar = document.getElementById("batch-progress-bar");
  const batchProgressPct = document.getElementById("batch-progress-pct");
  const batchCurrentLabel = document.getElementById("batch-current-label");
  const batchElapsedEl = document.getElementById("batch-elapsed");
  const batchEtaEl = document.getElementById("batch-eta");
  const batchAvgEl = document.getElementById("batch-avg");
  const batchRemainingEl = document.getElementById("batch-remaining");
  const statusHub = document.getElementById("status-hub");

  let objectUrl = null;
  let continuousObjectUrl = null;
  let continuousFormat = null;
  let seeking = false;
  let continuousSeeking = false;
  let continuousBusy = false;
  let activeTextTarget = textEl;
  let entrySeq = 0;
  let etaTicker = null;
  let continuousTicker = null;
  let voices = [];
  let defaultVoices = {};

  function applyTheme(theme) {
    if (theme === "light" || theme === "dark") {
      document.documentElement.dataset.theme = theme;
    } else {
      delete document.documentElement.dataset.theme;
    }
    const resolvedTheme =
      theme === "light" || theme === "dark"
        ? theme
        : window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";
    themeToggle.textContent = resolvedTheme === "dark" ? "Light theme" : "Dark theme";
    themeToggle.setAttribute("aria-pressed", resolvedTheme === "dark" ? "true" : "false");
  }

  applyTheme(localStorage.getItem("shadowing-theme"));

  /** @type {{ id: string, title: string|null, text: string, status: string, error: string|null, blob: Blob|null, objectUrl: string|null, format: string|null, audioEl: HTMLAudioElement|null }[]} */
  let batchItems = [];

  const queueState = {
    running: false,
    paused: false,
    cancelled: false,
    activeId: null,
    startedAt: null,
    pendingTotal: 0,
    doneInRun: 0,
  };

  const timing = {
    samples: [],
  };

  function uid() {
    entrySeq += 1;
    return `item-${Date.now()}-${entrySeq}`;
  }

  function setStatus(message, isError = false) {
    statusEl.textContent = message;
    statusEl.classList.toggle("error", isError);
  }

  function setBatchStatus(message, isError = false) {
    batchStatusEl.textContent = message;
    batchStatusEl.classList.toggle("error", isError);
  }

  function formatClock(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
    const total = Math.floor(seconds);
    const m = Math.floor(total / 60);
    const s = String(total % 60).padStart(2, "0");
    return `${m}:${s}`;
  }

  function formatDuration(ms) {
    if (!Number.isFinite(ms) || ms < 0) return "—";
    const total = Math.max(0, Math.ceil(ms / 1000));
    if (total < 60) return `${total}s`;
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}m ${String(s).padStart(2, "0")}s`;
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function averageItemMs() {
    if (timing.samples.length === 0) return DEFAULT_ITEM_MS;
    const recent = timing.samples.slice(-12);
    return recent.reduce((sum, value) => sum + value, 0) / recent.length;
  }

  function recordSample(ms) {
    if (!Number.isFinite(ms) || ms <= 0) return;
    timing.samples.push(ms);
    if (timing.samples.length > 40) timing.samples.shift();
  }

  function estimateCharsMs(text) {
    const chars = Math.max(12, text.trim().length);
    return Math.max(1800, Math.min(12000, chars * 45));
  }

  function setBusy(button, busy) {
    if (!button) return;
    button.classList.toggle("is-busy", busy);
  }

  function updateCharCount() {
    charCountEl.textContent = `${textEl.value.length} / ${MAX_ITEM_CHARS}`;
  }

  function insertPauseInto(target, seconds) {
    if (!target) return;
    const marker = `[pause:${seconds}s]`;
    const start = target.selectionStart ?? target.value.length;
    const end = target.selectionEnd ?? target.value.length;
    const value = target.value;
    const before = value.slice(0, start);
    const after = value.slice(end);
    const needsLeadingSpace = before.length > 0 && !/\s$/.test(before);
    const needsTrailingSpace = after.length > 0 && !/^\s/.test(after);
    const insertion = `${needsLeadingSpace ? " " : ""}${marker}${needsTrailingSpace ? " " : ""}`;
    target.value = before + insertion + after;
    const caret = before.length + insertion.length;
    target.focus();
    target.setSelectionRange(caret, caret);
    target.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function revokeObjectUrl() {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
  }

  function revokeItemUrl(item) {
    if (item.objectUrl) {
      URL.revokeObjectURL(item.objectUrl);
      item.objectUrl = null;
    }
    item.format = null;
  }

  function revokeAllBatchUrls() {
    for (const item of batchItems) {
      revokeItemUrl(item);
    }
  }

  function revokeContinuousUrl() {
    if (continuousObjectUrl) {
      URL.revokeObjectURL(continuousObjectUrl);
      continuousObjectUrl = null;
    }
    continuousFormat = null;
  }

  function stopEtaTicker() {
    if (etaTicker) {
      clearInterval(etaTicker);
      etaTicker = null;
    }
  }

  function stopContinuousTicker() {
    if (continuousTicker) {
      clearInterval(continuousTicker);
      continuousTicker = null;
    }
  }

  function syncTransport() {
    const hasAudio = Boolean(audioEl.src);
    const playing = !audioEl.paused && !audioEl.ended;
    if (playing) {
      playPauseBtn.textContent = "Pause";
    } else if (audioEl.currentTime > 0 && !audioEl.ended) {
      playPauseBtn.textContent = "Resume";
    } else {
      playPauseBtn.textContent = "Play";
    }
    playPauseBtn.disabled = !hasAudio;
    stopBtn.disabled = !hasAudio;
    replayBtn.disabled = !hasAudio;
  }

  function syncProgress() {
    if (!seeking) {
      seekEl.value = String(audioEl.currentTime || 0);
    }
    currentTimeEl.textContent = formatClock(audioEl.currentTime || 0);
    durationEl.textContent = formatClock(audioEl.duration || 0);
  }

  function syncContinuousProgress() {
    if (!continuousSeeking) {
      continuousSeekEl.value = String(continuousAudio.currentTime || 0);
    }
    continuousCurrentTimeEl.textContent = formatClock(continuousAudio.currentTime || 0);
    continuousDurationEl.textContent = formatClock(continuousAudio.duration || 0);
  }

  function updateInputLanguage() {
    const language = languageEl.value;
    const isGerman = language === "de";
    const htmlLanguage = isGerman ? "de" : "en";
    textEl.lang = htmlLanguage;
    batchPasteEl.lang = htmlLanguage;
    batchEntriesEl.querySelectorAll("textarea").forEach((area) => {
      area.lang = htmlLanguage;
      area.placeholder = isGerman ? "Text für diesen Eintrag" : "Text for this entry";
    });
    textLabelEl.textContent = isGerman ? "Zu sprechender Text" : "Text to speak";
    textEl.placeholder = isGerman
      ? "Text eingeben. Cursor an die gewünschte Stelle setzen und eine Pause einfügen."
      : "Type a sentence. Place the cursor where you want silence, then add a pause.";
  }

  function populateVoices() {
    const language = languageEl.value;
    const languageVoices = voices.filter((voice) =>
      voice.locale.startsWith(language === "de" ? "de-" : "en-"),
    );
    const savedVoice = localStorage.getItem(`shadowing-voice-${language}`);
    const preferredVoice =
      defaultVoices[language] ||
      (language === "en" ? "en-US-AvaMultilingualNeural" : "");
    voiceEl.innerHTML = "";
    for (const voice of languageVoices) {
      const option = document.createElement("option");
      option.value = voice.id;
      const engineLabel = voice.engine === "pocket" ? "Offline" : "Online";
      option.textContent = `${voice.label} · ${engineLabel}`;
      voiceEl.appendChild(option);
    }
    voiceEl.value = languageVoices.some((voice) => voice.id === savedVoice)
      ? savedVoice
      : languageVoices.some((voice) => voice.id === preferredVoice)
        ? preferredVoice
        : languageVoices[0]?.id || "";
    if (voiceEl.value) {
      localStorage.setItem(`shadowing-voice-${language}`, voiceEl.value);
    }
  }

  async function loadVoices() {
    const response = await fetch("/api/voices");
    if (!response.ok) throw new Error("Could not load voices.");
    const data = await response.json();
    voices = data.voices;
    defaultVoices = data.defaults || { en: data.default };
    populateVoices();
  }

  async function requestSpeech(text, format) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 90000);
    try {
      const response = await fetch("/api/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          voice: voiceEl.value,
          format,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let detail = "Speech generation failed.";
        try {
          const err = await response.json();
          detail = err.detail || detail;
        } catch {
          /* ignore */
        }
        throw new Error(detail);
      }

      return await response.blob();
    } catch (error) {
      if (error.name === "AbortError") {
        throw new Error("Timed out while generating speech.");
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function requestCombinedSpeech(texts, format, gapSeconds) {
    const controller = new AbortController();
    const timeoutMs = Math.max(120000, texts.length * 45000);
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch("/api/speak-combined", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          texts,
          gap_seconds: gapSeconds,
          voice: voiceEl.value,
          format,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let detail = "Combined speech generation failed.";
        try {
          const err = await response.json();
          detail = err.detail || detail;
        } catch {
          /* ignore */
        }
        throw new Error(detail);
      }

      return await response.blob();
    } catch (error) {
      if (error.name === "AbortError") {
        throw new Error("Timed out while generating speech.");
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  function setMode(mode) {
    const isBatch = mode === "batch";
    panelSingle.hidden = isBatch;
    panelBatch.hidden = !isBatch;
    document.body.classList.toggle("mode-batch", isBatch);
    document.querySelectorAll(".mode-tab").forEach((tab) => {
      const active = tab.dataset.mode === mode;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
    });
    activeTextTarget = isBatch ? batchPasteEl : textEl;
  }

  function splitPlainBatchText(raw) {
    const text = String(raw || "").replace(/\r\n/g, "\n").trim();
    if (!text) return [];

    if (/^\s*-{3,}\s*$/m.test(text) || /^\s*={3,}\s*$/m.test(text)) {
      return text
        .split(/^\s*-{3,}\s*$|^\s*={3,}\s*$/m)
        .map((part) => part.trim())
        .filter(Boolean);
    }

    const nonEmptyLines = text.split("\n").map((line) => line.trim()).filter(Boolean);
    const numberedLines = nonEmptyLines.map((line) => line.match(/^(\d+)[.)]\s+(.+)$/));
    if (
      numberedLines.length >= 2 &&
      numberedLines.every((match, index) => match && Number(match[1]) === index + 1)
    ) {
      return numberedLines.map((match) => match[2].trim());
    }

    if (/\n\s*\n/.test(text)) {
      return text
        .split(/\n\s*\n+/)
        .map((part) => part.trim())
        .filter(Boolean);
    }

    return text
      .split("\n")
      .map((part) => part.trim())
      .filter(Boolean);
  }

  function parseSampleBlocks(raw) {
    const text = String(raw || "").replace(/\r\n/g, "\n").trim();
    if (!text) return [];

    const headerMatches = text.match(/^Sample\s+\d+\s*$/gim) || [];
    if (headerMatches.length === 0) return [];

    const chunks = text
      .split(/^(?=Sample\s+\d+\s*$)/im)
      .map((part) => part.trim())
      .filter(Boolean);

    return chunks
      .map((chunk, index) => {
        const lines = chunk
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean);
        if (lines.length === 0) return null;

        const titleMatch = lines[0].match(/^Sample\s+\d+$/i);
        const title = titleMatch ? titleMatch[0].replace(/\s+/g, " ") : null;
        const bodyLines = title ? lines.slice(1) : lines;
        const body = bodyLines.join("\n").trim();
        if (!body) return null;

        return {
          title: title || `Sample ${index + 1}`,
          text: body.slice(0, MAX_ITEM_CHARS),
        };
      })
      .filter(Boolean);
  }

  function parseBatchEntries(raw) {
    const samples = parseSampleBlocks(raw);
    if (samples.length > 0) {
      return samples.map((sample) => ({
        title: sample.title,
        text: sample.text,
        kind: "sample",
      }));
    }

    return splitPlainBatchText(raw).map((text, index) => ({
      title: null,
      text,
      kind: "text",
      index,
    }));
  }

  function updateDetectCount() {
    const entries = parseBatchEntries(batchPasteEl.value);
    const samples = entries.filter((entry) => entry.kind === "sample").length;
    if (samples > 0) {
      batchDetectCountEl.textContent = `${samples} sample${samples === 1 ? "" : "s"} detected`;
      return;
    }
    const count = entries.length;
    batchDetectCountEl.textContent = `${count} text${count === 1 ? "" : "s"} detected`;
  }

  function createItem(text = "", status = "waiting", title = null) {
    return {
      id: uid(),
      title,
      text,
      status,
      error: null,
      blob: null,
      objectUrl: null,
      format: null,
      audioEl: null,
    };
  }

  function countByStatus(status) {
    return batchItems.filter((item) => item.status === status).length;
  }

  function refreshEtaDisplay() {
    const avg = averageItemMs();
    batchAvgEl.textContent = `~${(avg / 1000).toFixed(1)}s`;

    const remainingItems =
      countByStatus("waiting") + (countByStatus("processing") > 0 ? 1 : 0);
    batchRemainingEl.textContent = String(remainingItems);

    if (queueState.startedAt && (queueState.running || queueState.paused)) {
      const elapsed = Date.now() - queueState.startedAt;
      batchElapsedEl.textContent = formatClock(elapsed / 1000);
      const etaMs = remainingItems * avg;
      batchEtaEl.textContent = queueState.paused ? "Paused" : formatDuration(etaMs);
    } else if (!queueState.running) {
      if (!queueState.startedAt) {
        batchElapsedEl.textContent = "0:00";
      }
      const waiting = batchItems.filter((item) => item.text.trim() && item.status !== "completed").length;
      batchEtaEl.textContent = waiting > 0 ? `~${formatDuration(waiting * avg)}` : "—";
      batchRemainingEl.textContent = String(waiting);
    }
  }

  function updateBatchProgress() {
    const total = batchItems.length;
    const completed = countByStatus("completed");
    const failed = countByStatus("failed");
    const processing = countByStatus("processing");
    const waiting = countByStatus("waiting");
    const finished = completed + failed;
    const percent = total === 0 ? 0 : Math.round((finished / total) * 100);

    batchEntryCountEl.textContent = String(total);
    batchProgressLabel.textContent = `${completed} / ${total} completed`;
    batchProgressPct.textContent = `${percent}%`;
    batchProgressBar.style.width = `${percent}%`;

    const active = queueState.running || continuousBusy;
    statusHub.classList.toggle("is-active", active);
    batchProgressBar.classList.toggle("is-active", queueState.running && !queueState.paused);
    setBusy(batchGenerateBtn, queueState.running);
    setBusy(batchContinuousBtn, continuousBusy);

    if (queueState.cancelled && queueState.running) {
      batchProgressState.textContent = "Cancelling…";
    } else if (queueState.paused) {
      batchProgressState.textContent = "Paused";
    } else if (continuousBusy) {
      batchProgressState.textContent = "Building one file";
    } else if (queueState.running) {
      batchProgressState.textContent = processing ? "Processing" : "Running";
    } else if (total === 0) {
      batchProgressState.textContent = "Idle";
    } else if (waiting === 0 && processing === 0 && finished > 0) {
      batchProgressState.textContent = failed ? "Finished with errors" : "Done";
    } else {
      batchProgressState.textContent = "Ready";
    }

    const activeItem = batchItems.find((item) => item.id === queueState.activeId);
    if (activeItem) {
      const idx = batchItems.findIndex((item) => item.id === activeItem.id) + 1;
      const preview = activeItem.text.trim().slice(0, 42);
      batchCurrentLabel.textContent = `Item ${idx}: ${preview}${activeItem.text.trim().length > 42 ? "…" : ""}`;
    } else if (continuousBusy) {
      batchCurrentLabel.textContent = "Merging lines into one continuous audio file";
    } else if (queueState.paused) {
      batchCurrentLabel.textContent = "Queue paused — completed files are kept";
    } else if (queueState.running) {
      batchCurrentLabel.textContent = "Preparing next item…";
    } else if (completed > 0 && failed === 0 && waiting === 0) {
      batchCurrentLabel.textContent = "All items finished";
    } else {
      batchCurrentLabel.textContent = "Ready when you are";
    }

    const hasCompleted = completed > 0;
    const hasFailed = failed > 0;
    batchDownloadAllBtn.disabled = !hasCompleted;
    batchRetryFailedBtn.disabled = !hasFailed || queueState.running || continuousBusy;
    batchGenerateBtn.disabled = queueState.running || continuousBusy || total === 0;
    batchPauseBtn.disabled = !queueState.running;
    batchPauseBtn.textContent = queueState.paused ? "Resume" : "Pause";
    batchCancelBtn.disabled = !queueState.running;
    batchOrganizeBtn.disabled = queueState.running || continuousBusy;
    batchAddEntryBtn.disabled = queueState.running || continuousBusy;
    batchClearBtn.disabled = queueState.running || continuousBusy;
    const readyTexts = batchItems.filter((item) => item.text.trim()).length;
    batchContinuousBtn.disabled =
      queueState.running || continuousBusy || readyTexts === 0;

    refreshEtaDisplay();
  }

  function renderEntries() {
    batchEntriesEl.innerHTML = "";
    if (batchItems.length === 0) {
      const empty = document.createElement("p");
      empty.className = "batch-empty";
      empty.textContent = "No entries yet. Paste texts above, then organize.";
      batchEntriesEl.appendChild(empty);
      updateBatchProgress();
      return;
    }

    batchItems.forEach((item, index) => {
      const row = document.createElement("div");
      row.className = `batch-entry${item.status === "processing" ? " is-processing" : ""}`;
      row.dataset.id = item.id;

      const head = document.createElement("div");
      head.className = "batch-entry-head";

      const label = document.createElement("span");
      label.className = "batch-entry-label";
      label.textContent = item.title || String(index + 1).padStart(3, "0");

      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "ghost-btn";
      removeBtn.textContent = "Remove";
      removeBtn.disabled = queueState.running || continuousBusy;
      removeBtn.addEventListener("click", () => {
        if (queueState.running || continuousBusy) return;
        revokeItemUrl(item);
        batchItems = batchItems.filter((entry) => entry.id !== item.id);
        renderEntries();
        renderResults();
      });

      head.append(label, removeBtn);

      const area = document.createElement("textarea");
      area.rows = 2;
      area.maxLength = MAX_ITEM_CHARS;
      area.value = item.text;
      area.lang = languageEl.value;
      area.placeholder = languageEl.value === "de" ? "Text für diesen Eintrag" : "Text for this entry";
      area.disabled = queueState.running && item.status === "processing";
      area.addEventListener("focus", () => {
        activeTextTarget = area;
      });
      area.addEventListener("input", () => {
        item.text = area.value;
        if (item.status === "completed" || item.status === "failed") {
          item.status = "waiting";
          item.error = null;
          revokeItemUrl(item);
          item.blob = null;
          renderResults();
        }
        updateBatchProgress();
      });

      row.append(head, area);
      batchEntriesEl.appendChild(row);
    });

    const processingRow = batchEntriesEl.querySelector(".batch-entry.is-processing");
    if (processingRow) {
      processingRow.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }

    updateBatchProgress();
  }

  function statusLabel(status) {
    switch (status) {
      case "waiting":
        return "Waiting";
      case "processing":
        return "Processing";
      case "completed":
        return "Completed";
      case "failed":
        return "Failed";
      default:
        return String(status);
    }
  }

  function filenameForIndex(index, extension) {
    return `${String(index + 1).padStart(3, "0")}_audio.${extension}`;
  }

  function filenameForItem(item, index, extension) {
    if (item.title && /^Sample\s+\d+$/i.test(item.title.trim())) {
      const safe = item.title.trim().replace(/\s+/g, "_");
      return `${safe}.${extension}`;
    }
    if (item.title) {
      const safe = item.title
        .trim()
        .replace(/\s+/g, "_")
        .replace(/[^\w\-]+/g, "");
      if (safe) return `${safe}.${extension}`;
    }
    return filenameForIndex(index, extension);
  }

  function itemLines(item) {
    return String(item.text || "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
  }

  function renderResults() {
    batchResultsEl.innerHTML = "";

    batchItems.forEach((item, index) => {
      const show =
        item.status !== "waiting" ||
        item.blob ||
        item.error ||
        queueState.running ||
        countByStatus("completed") + countByStatus("failed") > 0;
      if (!show && !queueState.running) return;

      const card = document.createElement("article");
      card.className = `batch-result status-${item.status}`;
      card.dataset.id = item.id;

      const top = document.createElement("div");
      top.className = "batch-result-top";

      const title = document.createElement("div");
      title.className = "batch-result-title";
      const heading = item.title || String(index + 1).padStart(3, "0");
      title.innerHTML = `<strong>${heading}</strong> <span class="pill">${statusLabel(item.status)}</span>`;

      const snippet = document.createElement("p");
      snippet.className = "batch-result-text";
      snippet.textContent = item.text || "(empty)";
      snippet.title = item.text || "";

      top.append(title, snippet);

      const actions = document.createElement("div");
      actions.className = "batch-result-actions";

      if (item.status === "completed" && item.objectUrl) {
        const audio = document.createElement("audio");
        audio.preload = "metadata";
        audio.src = item.objectUrl;
        item.audioEl = audio;

        const playBtn = document.createElement("button");
        playBtn.type = "button";
        playBtn.className = "transport-btn";
        playBtn.textContent = "Play";

        const syncItemTransport = () => {
          if (!audio.paused && !audio.ended) {
            playBtn.textContent = "Pause";
          } else if (audio.currentTime > 0 && !audio.ended) {
            playBtn.textContent = "Resume";
          } else {
            playBtn.textContent = "Play";
          }
        };

        playBtn.addEventListener("click", async () => {
          document.querySelectorAll(".batch-result audio").forEach((other) => {
            if (other !== audio) other.pause();
          });
          if (audio.paused || audio.ended) {
            try {
              await audio.play();
            } catch (error) {
              setBatchStatus(error.message || "Playback failed.", true);
            }
          } else {
            audio.pause();
          }
          syncItemTransport();
        });

        const replayBtnItem = document.createElement("button");
        replayBtnItem.type = "button";
        replayBtnItem.className = "transport-btn";
        replayBtnItem.textContent = "Replay";
        replayBtnItem.addEventListener("click", async () => {
          audio.currentTime = 0;
          try {
            await audio.play();
          } catch (error) {
            setBatchStatus(error.message || "Playback failed.", true);
          }
          syncItemTransport();
        });

        const downloadBtn = document.createElement("a");
        downloadBtn.className = "transport-btn";
        downloadBtn.href = item.objectUrl;
        downloadBtn.download = filenameForItem(
          item,
          index,
          item.format === "wav" ? "wav" : "mp3",
        );
        downloadBtn.textContent = "Download";

        audio.addEventListener("play", syncItemTransport);
        audio.addEventListener("pause", syncItemTransport);
        audio.addEventListener("ended", syncItemTransport);

        actions.append(playBtn, replayBtnItem, downloadBtn, audio);
      }

      const regenerateBtn = document.createElement("button");
      regenerateBtn.type = "button";
      regenerateBtn.className = "transport-btn";
      regenerateBtn.textContent = item.status === "failed" ? "Retry" : "Regenerate";
      regenerateBtn.disabled = queueState.running || continuousBusy;
      regenerateBtn.addEventListener("click", () => {
        if (queueState.running || continuousBusy) return;
        regenerateOne(item);
      });
      actions.append(regenerateBtn);

      if (item.error) {
        const error = document.createElement("p");
        error.className = "batch-item-error";
        error.textContent = item.error;
        card.append(top, actions, error);
      } else {
        card.append(top, actions);
      }

      batchResultsEl.appendChild(card);
    });

    updateBatchProgress();
  }

  function organizeFromPaste() {
    if (queueState.running || continuousBusy) return;
    const parts = parseBatchEntries(batchPasteEl.value);
    if (parts.length === 0) {
      setBatchStatus("Paste some texts first.", true);
      return;
    }
    if (parts.length > MAX_BATCH_ITEMS) {
      setBatchStatus(`Only the first ${MAX_BATCH_ITEMS} texts will be kept.`, true);
    }

    revokeAllBatchUrls();
    batchItems = parts
      .slice(0, MAX_BATCH_ITEMS)
      .map((entry) => createItem(entry.text.slice(0, MAX_ITEM_CHARS), "waiting", entry.title));

    const sampleCount = batchItems.filter((item) => item.title).length;
    const gap = Number(batchGapEl.value);
    const eta = formatDuration(
      batchItems.reduce((sum, item) => {
        const lines = Math.max(1, itemLines(item).length);
        return sum + lines * averageItemMs();
      }, 0),
    );
    if (sampleCount > 0) {
      setBatchStatus(
        `${sampleCount} samples ready · each file keeps line pauses (${gap}s) · est. ${eta}`,
      );
    } else {
      setBatchStatus(`${batchItems.length} entries ready · est. ${eta} for Generate All`);
    }
    renderEntries();
    renderResults();
  }

  function addEmptyEntry() {
    if (queueState.running || continuousBusy) return;
    if (batchItems.length >= MAX_BATCH_ITEMS) {
      setBatchStatus(`Limit is ${MAX_BATCH_ITEMS} texts.`, true);
      return;
    }
    batchItems.push(createItem(""));
    renderEntries();
    renderResults();
  }

  function clearBatch() {
    if (queueState.running || continuousBusy) return;
    revokeAllBatchUrls();
    revokeContinuousUrl();
    continuousAudio.removeAttribute("src");
    continuousPlayer.hidden = true;
    continuousLive.hidden = true;
    batchItems = [];
    batchPasteEl.value = "";
    queueState.startedAt = null;
    updateDetectCount();
    setBatchStatus("");
    renderEntries();
    renderResults();
  }

  async function synthesizeItem(item) {
    const text = item.text.trim();
    if (!text) {
      item.status = "failed";
      item.error = "Empty text.";
      return;
    }
    if (text.length > MAX_ITEM_CHARS) {
      item.status = "failed";
      item.error = `Text exceeds ${MAX_ITEM_CHARS} characters.`;
      return;
    }

    const previousBlob = item.blob;
    const previousUrl = item.objectUrl;
    const previousFormat = item.format;
    const outputFormat = batchFormatEl.value;
    item.status = "processing";
    item.error = null;
    queueState.activeId = item.id;
    renderEntries();
    renderResults();

    const lines = itemLines(item);
    const gapSeconds = Number(batchGapEl.value);
    const started = performance.now();
    try {
      const blob =
        lines.length > 1
          ? await requestCombinedSpeech(lines, outputFormat, gapSeconds)
          : await requestSpeech(text, outputFormat);
      recordSample(performance.now() - started + QUEUE_GAP_MS);
      if (previousUrl) URL.revokeObjectURL(previousUrl);
      item.blob = blob;
      item.objectUrl = URL.createObjectURL(blob);
      item.format = outputFormat;
      item.status = "completed";
      item.error = null;
      queueState.doneInRun += 1;
    } catch (error) {
      recordSample(performance.now() - started);
      const message = error.message || "Generation failed.";
      if (previousBlob) {
        item.blob = previousBlob;
        item.objectUrl = previousUrl;
        item.format = previousFormat;
        item.status = "completed";
        item.error = null;
        setBatchStatus(`${message} Previous audio was kept.`, true);
      } else {
        item.blob = null;
        item.objectUrl = null;
        item.format = null;
        item.status = "failed";
        item.error = message;
        queueState.doneInRun += 1;
      }
    } finally {
      queueState.activeId = null;
      renderEntries();
      renderResults();
    }
  }

  async function runQueue(predicate = (item) => item.status === "waiting") {
    if (queueState.running) return;

    const pending = batchItems.filter(predicate);
    if (pending.length === 0) {
      setBatchStatus("Nothing to generate.", true);
      return;
    }

    queueState.running = true;
    queueState.paused = false;
    queueState.cancelled = false;
    queueState.startedAt = Date.now();
    queueState.pendingTotal = pending.length;
    queueState.doneInRun = 0;

    const eta = formatDuration(pending.length * averageItemMs());
    setBatchStatus(`Generating batch… est. ${eta}`);
    updateBatchProgress();
    renderEntries();
    renderResults();

    stopEtaTicker();
    etaTicker = setInterval(() => {
      updateBatchProgress();
    }, 250);

    for (const item of batchItems) {
      if (!predicate(item)) continue;
      if (queueState.cancelled) break;

      while (queueState.paused && !queueState.cancelled) {
        await sleep(120);
        updateBatchProgress();
      }
      if (queueState.cancelled) break;

      await synthesizeItem(item);
      if (!queueState.cancelled) {
        await sleep(QUEUE_GAP_MS);
      }
    }

    stopEtaTicker();
    queueState.running = false;
    queueState.paused = false;

    const completed = countByStatus("completed");
    const failed = countByStatus("failed");
    const elapsed = queueState.startedAt ? Date.now() - queueState.startedAt : 0;
    if (queueState.cancelled) {
      setBatchStatus(
        `Cancelled after ${formatDuration(elapsed)}. ${completed} completed, ${failed} failed.`,
      );
    } else if (failed > 0) {
      setBatchStatus(
        `Finished in ${formatDuration(elapsed)} with ${failed} failed item${failed === 1 ? "" : "s"}.`,
        true,
      );
    } else {
      setBatchStatus(`All ${completed} items completed in ${formatDuration(elapsed)}.`);
    }

    updateBatchProgress();
    renderEntries();
    renderResults();
  }

  async function regenerateOne(item) {
    item.status = "waiting";
    item.error = null;
    await runQueue((candidate) => candidate.id === item.id);
  }

  async function downloadAllZip() {
    const completed = batchItems
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => item.status === "completed" && item.blob);

    if (completed.length === 0) {
      setBatchStatus("No completed audio to download.", true);
      return;
    }

    const files = [];
    const usedNames = new Set();
    for (const { item, index } of completed) {
      const extension = item.format === "wav" ? "wav" : "mp3";
      const buffer = new Uint8Array(await item.blob.arrayBuffer());
      let name = filenameForItem(item, index, extension);
      if (usedNames.has(name)) {
        name = filenameForIndex(index, extension);
      }
      usedNames.add(name);
      files.push({
        name,
        data: buffer,
      });
    }

    const zipBlob = window.ShadowingZip.createZip(files);
    const url = URL.createObjectURL(zipBlob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "shadowing_batch.zip";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    setBatchStatus(`ZIP ready with ${files.length} file${files.length === 1 ? "" : "s"}.`);
  }

  function syncContinuousTransport() {
    if (!continuousAudio.src) {
      continuousPlayBtn.textContent = "Play";
      return;
    }
    if (!continuousAudio.paused && !continuousAudio.ended) {
      continuousPlayBtn.textContent = "Pause";
    } else if (continuousAudio.currentTime > 0 && !continuousAudio.ended) {
      continuousPlayBtn.textContent = "Resume";
    } else {
      continuousPlayBtn.textContent = "Play";
    }
  }

  async function generateContinuousFile() {
    const texts = batchItems.map((item) => item.text.trim()).filter(Boolean);
    if (texts.length === 0) {
      setBatchStatus("Add at least one text entry first.", true);
      return;
    }
    if (queueState.running || continuousBusy) return;

    const gapSeconds = Number(batchGapEl.value);
    continuousBusy = true;
    continuousPlayer.hidden = true;
    continuousLive.hidden = false;
    continuousLiveBar.classList.add("is-indeterminate");
    continuousLiveBar.style.width = "18%";
    updateBatchProgress();

    const estMs =
      texts.reduce((sum, text) => sum + estimateCharsMs(text), 0) +
      Math.max(0, texts.length - 1) * gapSeconds * 1000 * 0.15 +
      texts.length * 400;
    const startedAt = Date.now();
    continuousLiveTitle.textContent = "Building one file…";
    continuousLiveMeta.textContent = `Est. ${formatDuration(estMs)} · ${texts.length} lines · ${gapSeconds}s gaps`;
    setBatchStatus(
      `Generating one file (${texts.length} lines, ${gapSeconds}s between) · est. ${formatDuration(estMs)}`,
    );

    stopContinuousTicker();
    continuousTicker = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const ratio = Math.min(0.92, elapsed / Math.max(estMs, 1));
      continuousLiveBar.classList.remove("is-indeterminate");
      continuousLiveBar.style.width = `${Math.max(8, ratio * 100)}%`;
      const left = Math.max(0, estMs - elapsed);
      continuousLiveMeta.textContent = `Elapsed ${formatDuration(elapsed)} · ~${formatDuration(left)} left`;
      batchElapsedEl.textContent = formatClock(elapsed / 1000);
      batchEtaEl.textContent = formatDuration(left);
    }, 200);

    try {
      const outputFormat = batchFormatEl.value;
      const blob = await requestCombinedSpeech(texts, outputFormat, gapSeconds);
      revokeContinuousUrl();
      continuousObjectUrl = URL.createObjectURL(blob);
      continuousFormat = outputFormat;

      const extension = continuousFormat === "wav" ? "wav" : "mp3";
      continuousAudio.src = continuousObjectUrl;
      continuousDownload.href = continuousObjectUrl;
      continuousDownload.download = `shadowing_continuous.${extension}`;
      continuousPlayer.hidden = false;
      syncContinuousTransport();

      const elapsed = Date.now() - startedAt;
      continuousLiveBar.style.width = "100%";
      continuousLiveTitle.textContent = "File ready";
      continuousLiveMeta.textContent = `Finished in ${formatDuration(elapsed)}`;
      setBatchStatus(
        `One complete file ready in ${formatDuration(elapsed)} — ${texts.length} lines with ${gapSeconds}s pauses.`,
      );
    } catch (error) {
      continuousLive.hidden = true;
      setBatchStatus(error.message || "Continuous generation failed.", true);
    } finally {
      stopContinuousTicker();
      continuousBusy = false;
      updateBatchProgress();
      setTimeout(() => {
        if (!continuousBusy) continuousLive.hidden = true;
      }, 1600);
    }
  }

  async function generateSingle() {
    const text = textEl.value.trim();
    if (!text) {
      setStatus(
        languageEl.value === "de"
          ? "Bitte geben Sie zuerst einen Text ein."
          : "Enter some text first.",
        true,
      );
      textEl.focus();
      return;
    }

    const estMs = estimateCharsMs(text);
    const startedAt = Date.now();
    generateBtn.disabled = true;
    setBusy(generateBtn, true);
    singleLive.hidden = false;
    singleLiveTitle.textContent = "Generating speech…";
    singleLiveMeta.textContent = `Est. ${formatDuration(estMs)}`;
    singleLiveBar.classList.add("is-indeterminate");
    singleLiveBar.style.width = "20%";
    setStatus("Generating speech…");

    const tick = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const ratio = Math.min(0.9, elapsed / Math.max(estMs, 1));
      singleLiveBar.classList.remove("is-indeterminate");
      singleLiveBar.style.width = `${Math.max(12, ratio * 100)}%`;
      singleLiveMeta.textContent = `Elapsed ${formatDuration(elapsed)} · ~${formatDuration(Math.max(0, estMs - elapsed))} left`;
    }, 200);

    try {
      const blob = await requestSpeech(text, formatEl.value);
      recordSample(Date.now() - startedAt);
      revokeObjectUrl();
      objectUrl = URL.createObjectURL(blob);

      const extension = formatEl.value === "wav" ? "wav" : "mp3";
      audioEl.src = objectUrl;
      downloadLink.href = objectUrl;
      downloadLink.download = `shadowing.${extension}`;
      playerPanel.hidden = false;

      await audioEl.play().catch(() => {
        /* Autoplay can be blocked; user can press Play. */
      });

      singleLiveBar.style.width = "100%";
      singleLiveTitle.textContent = "Ready";
      singleLiveMeta.textContent = `Done in ${formatDuration(Date.now() - startedAt)}`;
      setStatus(`Ready in ${formatDuration(Date.now() - startedAt)}.`);
      syncTransport();
      setTimeout(() => {
        singleLive.hidden = true;
      }, 1200);
    } catch (error) {
      singleLive.hidden = true;
      setStatus(error.message || "Something went wrong.", true);
    } finally {
      clearInterval(tick);
      setBusy(generateBtn, false);
      generateBtn.disabled = false;
    }
  }

  document.querySelectorAll(".mode-tab").forEach((tab) => {
    tab.addEventListener("click", () => setMode(tab.dataset.mode));
  });

  textEl.addEventListener("input", updateCharCount);
  textEl.addEventListener("focus", () => {
    activeTextTarget = textEl;
  });
  batchPasteEl.addEventListener("input", updateDetectCount);
  batchPasteEl.addEventListener("focus", () => {
    activeTextTarget = batchPasteEl;
  });
  languageEl.addEventListener("change", () => {
    updateInputLanguage();
    populateVoices();
  });
  voiceEl.addEventListener("change", () => {
    if (voiceEl.value) {
      localStorage.setItem(`shadowing-voice-${languageEl.value}`, voiceEl.value);
    }
  });

  document.querySelectorAll(".pause-btn").forEach((button) => {
    button.addEventListener("click", () => {
      insertPauseInto(activeTextTarget, button.dataset.pause);
      if (activeTextTarget === textEl) updateCharCount();
    });
  });

  generateBtn.addEventListener("click", generateSingle);
  themeToggle.addEventListener("click", () => {
    const currentTheme =
      document.documentElement.dataset.theme ||
      (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    const nextTheme = currentTheme === "dark" ? "light" : "dark";
    localStorage.setItem("shadowing-theme", nextTheme);
    applyTheme(nextTheme);
  });
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (!localStorage.getItem("shadowing-theme")) applyTheme("system");
  });
  playbackSpeedEl.addEventListener("change", () => {
    audioEl.preservesPitch = true;
    audioEl.playbackRate = Number(playbackSpeedEl.value);
  });
  continuousSpeedEl.addEventListener("change", () => {
    continuousAudio.preservesPitch = true;
    continuousAudio.playbackRate = Number(continuousSpeedEl.value);
  });
  loopToggle.addEventListener("click", () => {
    audioEl.loop = !audioEl.loop;
    loopToggle.textContent = audioEl.loop ? "Loop on" : "Loop off";
    loopToggle.setAttribute("aria-pressed", audioEl.loop ? "true" : "false");
  });
  continuousLoopBtn.addEventListener("click", () => {
    continuousAudio.loop = !continuousAudio.loop;
    continuousLoopBtn.textContent = continuousAudio.loop ? "Loop on" : "Loop off";
    continuousLoopBtn.setAttribute("aria-pressed", continuousAudio.loop ? "true" : "false");
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || (!event.ctrlKey && !event.metaKey) || event.isComposing) return;
    event.preventDefault();
    if (panelSingle.hidden) {
      if (batchItems.length === 0) organizeFromPaste();
      if (batchItems.length > 0) batchGenerateBtn.click();
    } else if (!generateBtn.disabled) {
      generateSingle();
    }
  });
  batchOrganizeBtn.addEventListener("click", organizeFromPaste);
  batchAddEntryBtn.addEventListener("click", addEmptyEntry);
  batchClearBtn.addEventListener("click", clearBatch);
  batchGenerateBtn.addEventListener("click", () => {
    for (const item of batchItems) {
      if (item.status !== "completed") {
        if (item.status === "failed") {
          item.status = "waiting";
          item.error = null;
        } else if (item.status !== "waiting") {
          item.status = "waiting";
        }
      }
    }
    runQueue((item) => item.status === "waiting");
  });
  batchPauseBtn.addEventListener("click", () => {
    if (!queueState.running) return;
    queueState.paused = !queueState.paused;
    setBatchStatus(
      queueState.paused ? "Paused. Completed files are kept." : "Resumed.",
    );
    updateBatchProgress();
  });
  batchCancelBtn.addEventListener("click", () => {
    if (!queueState.running) return;
    queueState.cancelled = true;
    queueState.paused = false;
    setBatchStatus("Cancelling…");
    updateBatchProgress();
  });
  batchDownloadAllBtn.addEventListener("click", downloadAllZip);
  batchContinuousBtn.addEventListener("click", generateContinuousFile);

  continuousPlayBtn.addEventListener("click", async () => {
    if (!continuousAudio.src) return;
    if (continuousAudio.paused || continuousAudio.ended) {
      try {
        await continuousAudio.play();
      } catch (error) {
        setBatchStatus(error.message || "Playback failed.", true);
      }
    } else {
      continuousAudio.pause();
    }
    syncContinuousTransport();
  });

  continuousReplayBtn.addEventListener("click", async () => {
    if (!continuousAudio.src) return;
    continuousAudio.currentTime = 0;
    try {
      await continuousAudio.play();
    } catch (error) {
      setBatchStatus(error.message || "Playback failed.", true);
    }
    syncContinuousTransport();
  });

  continuousAudio.addEventListener("play", syncContinuousTransport);
  continuousAudio.addEventListener("pause", syncContinuousTransport);
  continuousAudio.addEventListener("ended", syncContinuousTransport);
  continuousAudio.addEventListener("loadedmetadata", () => {
    continuousSeekEl.max = String(continuousAudio.duration || 0);
    continuousAudio.preservesPitch = true;
    continuousAudio.playbackRate = Number(continuousSpeedEl.value);
    syncContinuousProgress();
  });
  continuousAudio.addEventListener("timeupdate", syncContinuousProgress);
  continuousSeekEl.addEventListener("input", () => {
    continuousSeeking = true;
    continuousCurrentTimeEl.textContent = formatClock(Number(continuousSeekEl.value));
  });
  continuousSeekEl.addEventListener("change", () => {
    continuousAudio.currentTime = Number(continuousSeekEl.value);
    continuousSeeking = false;
    syncContinuousProgress();
  });

  batchRetryFailedBtn.addEventListener("click", () => {
    const failedIds = new Set(
      batchItems.filter((item) => item.status === "failed").map((item) => item.id),
    );
    if (failedIds.size === 0) return;
    for (const item of batchItems) {
      if (failedIds.has(item.id)) {
        item.status = "waiting";
        item.error = null;
      }
    }
    runQueue((item) => failedIds.has(item.id));
  });

  playPauseBtn.addEventListener("click", async () => {
    if (!audioEl.src) return;
    if (audioEl.paused || audioEl.ended) {
      try {
        await audioEl.play();
      } catch (error) {
        setStatus(error.message || "Playback failed.", true);
      }
    } else {
      audioEl.pause();
    }
    syncTransport();
  });

  stopBtn.addEventListener("click", () => {
    audioEl.pause();
    audioEl.currentTime = 0;
    syncTransport();
    syncProgress();
  });

  replayBtn.addEventListener("click", async () => {
    audioEl.currentTime = 0;
    try {
      await audioEl.play();
    } catch (error) {
      setStatus(error.message || "Playback failed.", true);
    }
    syncTransport();
  });

  seekEl.addEventListener("input", () => {
    seeking = true;
    currentTimeEl.textContent = formatClock(Number(seekEl.value));
  });

  seekEl.addEventListener("change", () => {
    audioEl.currentTime = Number(seekEl.value);
    seeking = false;
    syncProgress();
  });

  audioEl.addEventListener("loadedmetadata", () => {
    seekEl.max = String(audioEl.duration || 0);
    audioEl.preservesPitch = true;
    audioEl.playbackRate = Number(playbackSpeedEl.value);
    syncProgress();
    syncTransport();
  });

  audioEl.addEventListener("timeupdate", syncProgress);
  audioEl.addEventListener("play", syncTransport);
  audioEl.addEventListener("pause", syncTransport);
  audioEl.addEventListener("ended", syncTransport);

  window.addEventListener("beforeunload", () => {
    stopEtaTicker();
    stopContinuousTicker();
    revokeObjectUrl();
    revokeContinuousUrl();
    revokeAllBatchUrls();
  });

  updateCharCount();
  updateInputLanguage();
  updateDetectCount();
  renderEntries();
  renderResults();
  setMode("single");

  loadVoices().catch((error) => {
    setStatus(error.message || "Could not load voices.", true);
  });
})();
