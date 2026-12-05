const namesInput = document.querySelector("#namesInput");
const presetSelect = document.querySelector("#presetSelect");
const presetNameInput = document.querySelector("#presetNameInput");
const savePresetButton = document.querySelector("#savePresetButton");
const deletePresetButton = document.querySelector("#deletePresetButton");
const layoutToggle = document.querySelector("#layoutToggle");
const nameWall = document.querySelector("#nameWall");
const nameCount = document.querySelector("#nameCount");
const wallCount = document.querySelector("#wallCount");
const durationInput = document.querySelector("#durationInput");
const durationOutput = document.querySelector("#durationOutput");
const winnerSoundSelect = document.querySelector("#winnerSoundSelect");
const removeWinner = document.querySelector("#removeWinner");
const pickButton = document.querySelector("#pickButton");
const resetButton = document.querySelector("#resetButton");
const namesRemaining = document.querySelector("#namesRemaining");
const statusText = document.querySelector("#statusText");
const winnerOverlay = document.querySelector("#winnerOverlay");
const winnerTitle = document.querySelector("#winnerTitle");
const winnerMessage = document.querySelector("#winnerMessage");
const closeWinner = document.querySelector("#closeWinner");
const nextRoundButton = document.querySelector("#nextRoundButton");
const toast = document.querySelector("#toast");
const sidebarToggle = document.querySelector("#sidebarToggle");
const fullscreenToggle = document.querySelector("#fullscreenToggle");

const STORAGE_KEY = "namewave-participants";
const PRESETS_KEY = "namewave-presets";
const LAYOUT_KEY = "namewave-layout";
const SIDEBAR_KEY = "namewave-sidebar";
const DURATION_KEY = "namewave-duration";
const WINNER_SOUND_KEY = "namewave-winner-sound";
const winnerAudioSources = {
  pwede: "winner-audio-pwede-nang-mangarap.mp3",
  frantic: "winner-audio-frantic-wobble.mp3",
  t2jingle: "winner-audio-t2-jingle.mp3",
};
const winnerAudioVolume = 0.3;
const colors = ["#e51d36", "#13a153", "#ffc928", "#76bd42", "#f08045"];
let participants = [];
let isPicking = false;
let winner = null;
let toastTimer;
let presets = {};
let pendingRemoval = null;
let audioContext = null;
let winnerAudio = null;
let winnerAudioFadeTimer;
let activeConfetti = null;
let confettiInterval;
let highlightedIndex = -1;
let idleLightTimer = null;
let lastIdleLightIndex = -1;
let layoutMode =
  localStorage.getItem(LAYOUT_KEY) === "columnized"
    ? "columnized"
    : "scattered";
let sidebarOpen = localStorage.getItem(SIDEBAR_KEY) !== "closed";

function parseNames(value) {
  return [
    ...new Set(
      value
        .split(/[\n,]+/)
        .map((name) => name.trim())
        .filter(Boolean),
    ),
  ];
}

function shuffleIndices(length) {
  const indices = Array.from({ length }, (_, index) => index);
  for (let index = indices.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [indices[index], indices[swapIndex]] = [indices[swapIndex], indices[index]];
  }
  return indices;
}

function saveParticipants() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(participants));
}

function savePresets() {
  localStorage.setItem(PRESETS_KEY, JSON.stringify(presets));
}

function renderPresets() {
  const selectedPreset = presetSelect.value;
  presetSelect.innerHTML = `<option value="">Load a preset…</option>${Object.keys(
    presets,
  )
    .sort((a, b) => a.localeCompare(b))
    .map(
      (name) =>
        `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`,
    )
    .join("")}`;
  presetSelect.value = presets[selectedPreset] ? selectedPreset : "";
  deletePresetButton.disabled = !presetSelect.value || isPicking;
}

function setEditingEnabled(enabled) {
  namesInput.disabled = !enabled;
  presetSelect.disabled = !enabled;
  presetNameInput.disabled = !enabled;
  savePresetButton.disabled = !enabled;
  deletePresetButton.disabled = !enabled || !presetSelect.value;
  layoutToggle.disabled = !enabled;
  winnerSoundSelect.disabled = !enabled;
  resetButton.disabled = !enabled;
}

function updateCounts() {
  nameCount.textContent = participants.length;
  wallCount.textContent = `${participants.length} participant${participants.length === 1 ? "" : "s"}`;
  namesRemaining.textContent = String(participants.length).padStart(2, "0");
}

function updateSidebar() {
  const workspace = document.querySelector(".workspace");
  workspace.classList.toggle("sidebar-collapsed", !sidebarOpen);
  sidebarToggle.textContent = sidebarOpen ? "Hide controls" : "Show controls";
  sidebarToggle.setAttribute("aria-expanded", String(sidebarOpen));
}

function updateFullscreenButton() {
  const isFullscreen =
    document.fullscreenElement === document.documentElement;
  fullscreenToggle.disabled =
    !document.fullscreenEnabled ||
    typeof document.documentElement.requestFullscreen !== "function" ||
    typeof document.exitFullscreen !== "function";
  fullscreenToggle.textContent = isFullscreen
    ? "Exit fullscreen"
    : "Enter fullscreen";
  fullscreenToggle.setAttribute("aria-pressed", String(isFullscreen));
}

function stopIdleLights() {
  clearTimeout(idleLightTimer);
  idleLightTimer = null;
  nameWall
    .querySelectorAll(".name-tile.idle-twinkle")
    .forEach((tile) => tile.classList.remove("idle-twinkle"));
}

function scheduleIdleLight(delay) {
  idleLightTimer = setTimeout(() => {
    idleLightTimer = null;
    if (isPicking || !winnerOverlay.hidden || !participants.length) return;

    const tiles = [...nameWall.querySelectorAll(".name-tile")];
    if (!tiles.length) return;

    const choices =
      tiles.length > 1
        ? tiles.map((_, index) => index).filter((index) => index !== lastIdleLightIndex)
        : [0];
    const index = choices[Math.floor(Math.random() * choices.length)];
    const tile = tiles[index];
    const currentTile = nameWall.querySelector(".name-tile.idle-twinkle");
    if (currentTile !== tile) {
      currentTile?.classList.remove("idle-twinkle");
      tile.classList.add("idle-twinkle");
    }
    lastIdleLightIndex = index;
    scheduleIdleLight(700 + Math.random() * 700);
  }, delay);
}

function startIdleLights() {
  if (isPicking || !winnerOverlay.hidden || !participants.length) return;
  scheduleIdleLight(Math.random() * 300);
}

function fitNameText(element) {
  element.style.removeProperty("font-size");
  const availableWidth =
    element.clientWidth -
    Number.parseFloat(getComputedStyle(element).paddingLeft) -
    Number.parseFloat(getComputedStyle(element).paddingRight);
  if (availableWidth <= 0) return;

  const range = document.createRange();
  range.selectNodeContents(element);
  const textWidth = range.getBoundingClientRect().width;
  const baseFontSize = Number.parseFloat(getComputedStyle(element).fontSize);
  if (textWidth <= availableWidth || !textWidth || !baseFontSize) return;

  let fontSize = baseFontSize * (availableWidth / textWidth) * 0.96;
  element.style.fontSize = `${fontSize}px`;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const fittedWidth = range.getBoundingClientRect().width;
    if (fittedWidth <= availableWidth) break;
    fontSize *= availableWidth / fittedWidth;
    element.style.fontSize = `${fontSize * 0.98}px`;
  }
}

function fitParticipantNames() {
  nameWall.querySelectorAll(".name-tile").forEach(fitNameText);
  if (!winnerOverlay.hidden) fitNameText(winnerTitle);
}

function renderWall(activeIndex = -1, winnerIndex = -1) {
  stopIdleLights();
  updateCounts();
  nameWall.className = `name-wall ${layoutMode}`;
  if (!participants.length) {
    highlightedIndex = -1;
    nameWall.innerHTML = `<div class="empty-state"><span class="empty-icon" aria-hidden="true">✦</span><strong>Your names will show up here</strong><span>Add a few participants to get started.</span></div>`;
    statusText.textContent = "Waiting for names";
    return;
  }
  const layout = getTileLayout(0, participants.length);
  nameWall.style.setProperty("--wall-height", `${layout.wallHeight}px`);
  if (layoutMode === "scattered") {
    nameWall.style.setProperty("--scattered-columns", String(layout.columns));
    const tileHeight =
      participants.length > 30 ? 72 : participants.length > 16 ? 82 : 92;
    const rows = Math.ceil(participants.length / layout.columns);
    const tileGap = 12;
    nameWall.style.setProperty(
      "--scattered-font",
      `${participants.length > 30 ? 34 : participants.length > 16 ? 38 : 42}px`,
    );
    nameWall.style.setProperty("--scattered-tile-height", `${tileHeight}px`);
    nameWall.style.setProperty(
      "--wall-height",
      `${Math.max(420, rows * tileHeight + (rows - 1) * tileGap)}px`,
    );
  }
  const tilesMatchParticipants =
    nameWall.children.length === participants.length &&
    participants.every(
      (name, index) => nameWall.children[index].textContent === name,
    );
  if (!tilesMatchParticipants) {
    nameWall.innerHTML = participants
      .map((name, index) => {
        const tileLayout = getTileLayout(index, participants.length);
        return `<div class="name-tile" style="--tile-color:${colors[index % colors.length]};--float-delay:${index * 120}ms;--tile-left:${tileLayout.left}%;--tile-top:${tileLayout.top}%;--tile-width:${tileLayout.width};--tile-rotate:${tileLayout.rotate}deg" data-index="${index}">${escapeHtml(name)}</div>`;
      })
      .join("");
  }
  [...nameWall.children].forEach((tile, index) => {
    tile.classList.toggle("active", index === activeIndex);
    tile.classList.toggle("winner", index === winnerIndex);
  });
  fitParticipantNames();
  startIdleLights();
  if (activeIndex !== -1 && activeIndex !== highlightedIndex) {
    highlightedIndex = activeIndex;
    playHighlightSound(activeIndex);
  }
}

function getTileLayout(index, total) {
  if (total === 1)
    return {
      left: 50,
      top: 50,
      rotate: -2,
      wallHeight: 420,
      width: "180px",
      columns: 1,
    };
  const columns =
    total <= 4 ? total : Math.min(12, Math.ceil(Math.sqrt(total * 1.25)));
  const rows = Math.ceil(total / columns);
  const column = index % columns;
  const row = Math.floor(index / columns);
  const jitter = [
    [-7, -5, -4],
    [6, 4, 3],
    [-4, 6, -2],
    [7, -4, 4],
    [3, 5, -5],
    [-6, -3, 2],
    [5, 6, -3],
    [-5, -5, 5],
  ][index % 8];
  return {
    left: Math.max(
      10,
      Math.min(90, ((column + 0.5) / columns) * 100 + jitter[0] * 0.4),
    ),
    top: Math.max(
      8,
      Math.min(92, ((row + 0.5) / rows) * 100 + jitter[1] * 0.4),
    ),
    rotate: jitter[2],
    wallHeight: Math.max(420, rows * 108),
    width: `clamp(72px, calc(${100 / columns}% - 12px), 180px)`,
    columns,
  };
}

function escapeHtml(value) {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;",
      })[character],
  );
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
}

function setStatus(message, picking = false) {
  statusText.textContent = message;
  document.querySelector(".status-dot").style.background = picking
    ? "#ffb84d"
    : "#39c994";
}

function initializeAudio() {
  if (audioContext) {
    if (audioContext.state === "suspended") void audioContext.resume();
    return;
  }
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (AudioContext) audioContext = new AudioContext();
}

function playHighlightSound(index) {
  if (!audioContext) return;
  const startTime = audioContext.currentTime;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(220 + (index % 5) * 55, startTime);
  oscillator.frequency.exponentialRampToValueAtTime(
    330 + (index % 5) * 55,
    startTime + 0.07,
  );
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.exponentialRampToValueAtTime(0.08, startTime + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.09);
  oscillator.connect(gain);
  gain.connect(audioContext.destination);
  oscillator.start(startTime);
  oscillator.stop(startTime + 0.1);
}

function playWinnerSound() {
  const selectedSound = winnerSoundSelect.value;
  if (selectedSound !== "fanfare") {
    if (!winnerAudio) winnerAudio = new Audio();
    winnerAudio.pause();
    winnerAudio.src = winnerAudioSources[selectedSound];
    const startTime =
      selectedSound === "pwede" ? 4.3 : selectedSound === "frantic" ? 15 : 0;
    winnerAudio.onloadedmetadata = () => {
      winnerAudio.currentTime = startTime;
    };
    winnerAudio.currentTime = startTime;
    winnerAudio.volume = winnerAudioVolume;
    const playback = winnerAudio.play();
    if (playback)
      playback.catch(() =>
        showToast(
          "Winner audio could not play. Check browser audio permissions.",
        ),
      );
    return;
  }
  if (!audioContext) return;
  const startTime = audioContext.currentTime;
  const notes = [
    { frequency: 220, start: 0, duration: 0.75, volume: 0.06, type: "sine" },
    {
      frequency: 261.63,
      start: 0.08,
      duration: 0.55,
      volume: 0.04,
      type: "triangle",
    },
    {
      frequency: 329.63,
      start: 0.2,
      duration: 0.55,
      volume: 0.045,
      type: "triangle",
    },
    {
      frequency: 392,
      start: 0.32,
      duration: 0.55,
      volume: 0.05,
      type: "triangle",
    },
    {
      frequency: 523.25,
      start: 0.46,
      duration: 0.95,
      volume: 0.055,
      type: "triangle",
    },
    {
      frequency: 659.25,
      start: 0.52,
      duration: 0.85,
      volume: 0.04,
      type: "sine",
    },
    {
      frequency: 783.99,
      start: 0.58,
      duration: 0.8,
      volume: 0.035,
      type: "sine",
    },
  ];
  notes.forEach(({ frequency, start, duration, volume, type }) => {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const noteStart = startTime + start;
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, noteStart);
    gain.gain.setValueAtTime(0.0001, noteStart);
    gain.gain.exponentialRampToValueAtTime(volume, noteStart + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + duration);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(noteStart);
    oscillator.stop(noteStart + duration + 0.02);
  });
}

function stopWinnerAudio() {
  if (!winnerAudio) return;
  clearTimeout(winnerAudioFadeTimer);
  const fadeDuration = 350;
  const startingVolume = winnerAudio.volume;
  const fadeStartedAt = performance.now();
  const fade = () => {
    const progress = Math.min(
      1,
      (performance.now() - fadeStartedAt) / fadeDuration,
    );
    winnerAudio.volume = startingVolume * (1 - progress);
    if (progress < 1) {
      winnerAudioFadeTimer = setTimeout(fade, 30);
      return;
    }
    winnerAudio.pause();
    winnerAudio.currentTime = 0;
    winnerAudio.volume = winnerAudioVolume;
  };
  fade();
}

async function pickName() {
  if (isPicking) return;
  if (participants.length < 2) {
    showToast(
      participants.length
        ? "Add one more name to start picking."
        : "Add some names to start picking.",
    );
    namesInput.focus();
    return;
  }
  isPicking = true;
  stopIdleLights();
  initializeAudio();
  highlightedIndex = -1;
  winner = null;
  pickButton.disabled = true;
  setEditingEnabled(false);
  setStatus("Picking…", true);
  const duration = Number(durationInput.value) * 1000;
  const startedAt = performance.now();
  const endAt = startedAt + duration;
  const pauseAt = endAt - 1000;
  const finalMoveAt = endAt - 260;
  const shouldJuke = Math.random() < 0.6;
  let pickOrder = shuffleIndices(participants.length);
  let orderPosition = -1;
  let previousIndex = -1;
  const nextRandomIndex = () => {
    if (orderPosition >= pickOrder.length - 1) {
      pickOrder = shuffleIndices(participants.length);
      orderPosition = 0;
      if (pickOrder.length > 1 && pickOrder[0] === previousIndex) {
        [pickOrder[0], pickOrder[1]] = [pickOrder[1], pickOrder[0]];
      }
    } else {
      orderPosition += 1;
    }
    previousIndex = pickOrder[orderPosition];
    return previousIndex;
  };
  let activeIndex = nextRandomIndex();
  const animationEnd = shouldJuke ? pauseAt : endAt;
  while (performance.now() < animationEnd) {
    const progress = (performance.now() - startedAt) / duration;
    const interval = 55 + Math.pow(progress, 2.3) * 460;
    activeIndex = nextRandomIndex();
    renderWall(activeIndex);
    await new Promise((resolve) =>
      setTimeout(resolve, Math.min(interval, animationEnd - performance.now())),
    );
  }
  if (!shouldJuke) {
    await finishPick(activeIndex);
    return;
  }
  renderWall(activeIndex);
  setStatus("So close…", true);
  await new Promise((resolve) =>
    setTimeout(resolve, Math.max(0, finalMoveAt - performance.now())),
  );
  activeIndex = nextRandomIndex();
  renderWall(activeIndex);
  setStatus("One last move…", true);
  await new Promise((resolve) =>
    setTimeout(resolve, Math.max(0, endAt - performance.now())),
  );
  await finishPick(activeIndex);
}

function launchConfetti() {
  stopConfetti();
  const confetti = document.createElement("div");
  const confettiColors = [
    "#e51d36",
    "#ffc928",
    "#13a153",
    "#fffdf7",
    "#f08045",
  ];
  confetti.className = "confetti";
  confetti.setAttribute("aria-hidden", "true");
  const spawnWave = () => {
    for (let index = 0; index < 24; index += 1) {
      const piece = document.createElement("span");
      piece.className = "confetti-piece";
      piece.style.setProperty(
        "--confetti-color",
        confettiColors[index % confettiColors.length],
      );
      piece.style.setProperty(
        "--confetti-x",
        `${Math.round(Math.random() * 60 - 30)}vw`,
      );
      piece.style.setProperty(
        "--confetti-y",
        `${Math.round(Math.random() * 35 + 105)}vh`,
      );
      piece.style.setProperty(
        "--confetti-delay",
        `${Math.round(Math.random() * 250)}ms`,
      );
      piece.style.setProperty(
        "--confetti-rotation",
        `${Math.round(Math.random() * 720 - 360)}deg`,
      );
      piece.style.left = `${Math.round(Math.random() * 100)}%`;
      piece.addEventListener("animationend", () => piece.remove(), {
        once: true,
      });
      confetti.append(piece);
    }
  };
  spawnWave();
  document.body.append(confetti);
  activeConfetti = confetti;
  confettiInterval = setInterval(spawnWave, 650);
}

function stopConfetti() {
  clearInterval(confettiInterval);
  confettiInterval = undefined;
  activeConfetti?.remove();
  activeConfetti = null;
}

async function finishPick(winnerIndex) {
  winner = participants[winnerIndex];
  renderWall(winnerIndex, winnerIndex);
  playWinnerSound();
  nameWall.querySelector(".name-tile.winner")?.classList.add("bounce");
  await new Promise((resolve) => setTimeout(resolve, 650));
  setStatus("Winner picked");
  winnerTitle.textContent = winner;
  winnerMessage.textContent = removeWinner.checked
    ? "They'll be removed for the next round."
    : "A very lucky moment.";
  winnerOverlay.hidden = false;
  fitNameText(winnerTitle);
  document.body.classList.add("modal-open");
  pickButton.disabled = false;
  isPicking = false;
  launchConfetti();
  if (removeWinner.checked) {
    pendingRemoval = winner;
  }
}

async function closeDialog() {
  if (winnerOverlay.hidden) return;
  stopConfetti();
  stopWinnerAudio();
  winnerOverlay.hidden = true;
  document.body.classList.remove("modal-open");
  if (pendingRemoval) {
    nameWall.querySelector(".name-tile.winner")?.classList.add("removing");
    await new Promise((resolve) => setTimeout(resolve, 550));
    const removalIndex = participants.indexOf(pendingRemoval);
    if (removalIndex !== -1) {
      participants.splice(removalIndex, 1);
      saveParticipants();
      namesInput.value = participants.join("\n");
      renderWall();
    }
    pendingRemoval = null;
  } else {
    renderWall();
  }
  setEditingEnabled(true);
  if (!participants.length) setStatus("All names picked");
}

window.addEventListener("resize", fitParticipantNames);
document.fonts.ready.then(fitParticipantNames);
document.addEventListener("fullscreenchange", updateFullscreenButton);

fullscreenToggle.addEventListener("click", async () => {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else {
      await document.documentElement.requestFullscreen();
    }
  } catch (error) {
    console.error("Could not toggle fullscreen:", error);
    showToast("Fullscreen could not be changed. Check browser permissions.");
  }
});
namesInput.addEventListener("input", () => {
  participants = parseNames(namesInput.value);
  saveParticipants();
  renderWall();
});
presetSelect.addEventListener("change", () => {
  const selectedPreset = presetSelect.value;
  if (!selectedPreset) {
    deletePresetButton.disabled = true;
    return;
  }
  participants = [...presets[selectedPreset]];
  namesInput.value = participants.join("\n");
  saveParticipants();
  renderWall();
  deletePresetButton.disabled = false;
  showToast(`Loaded "${selectedPreset}".`);
});
savePresetButton.addEventListener("click", () => {
  const presetName = presetNameInput.value.trim();
  if (!presetName) {
    showToast("Name your preset first.");
    presetNameInput.focus();
    return;
  }
  if (participants.length < 1) {
    showToast("Add at least one participant first.");
    namesInput.focus();
    return;
  }
  presets[presetName] = [...participants];
  savePresets();
  renderPresets();
  presetSelect.value = presetName;
  presetNameInput.value = "";
  deletePresetButton.disabled = false;
  showToast(`Saved "${presetName}".`);
});
deletePresetButton.addEventListener("click", () => {
  const selectedPreset = presetSelect.value;
  if (!selectedPreset) return;
  delete presets[selectedPreset];
  savePresets();
  renderPresets();
  showToast(`Deleted "${selectedPreset}".`);
});
durationInput.addEventListener("input", () => {
  durationOutput.textContent = `${durationInput.value} sec`;
  localStorage.setItem(DURATION_KEY, durationInput.value);
});
winnerSoundSelect.addEventListener("change", () => {
  localStorage.setItem(WINNER_SOUND_KEY, winnerSoundSelect.value);
});
layoutToggle.addEventListener("change", () => {
  layoutMode = layoutToggle.checked ? "scattered" : "columnized";
  localStorage.setItem(LAYOUT_KEY, layoutMode);
  renderWall();
});
sidebarToggle.addEventListener("click", () => {
  sidebarOpen = !sidebarOpen;
  localStorage.setItem(SIDEBAR_KEY, sidebarOpen ? "open" : "closed");
  updateSidebar();
});
pickButton.addEventListener("click", pickName);
resetButton.addEventListener("click", () => {
  participants = [];
  namesInput.value = "";
  localStorage.removeItem(STORAGE_KEY);
  renderWall();
  showToast("Participants cleared.");
});
closeWinner.addEventListener("click", closeDialog);
nextRoundButton.addEventListener("click", async () => {
  await closeDialog();
  renderWall();
  if (participants.length < 2)
    showToast("Add more names when you're ready for another round.");
});
winnerOverlay.addEventListener("click", (event) => {
  if (event.target === winnerOverlay) closeDialog();
});
document.addEventListener("keydown", (event) => {
  const activeElement = document.activeElement;
  const isTextEntry =
    activeElement instanceof HTMLInputElement ||
    activeElement instanceof HTMLTextAreaElement ||
    activeElement instanceof HTMLSelectElement;
  if (event.code === "Space") {
    if (!isTextEntry) {
      event.preventDefault();
      if (!winnerOverlay.hidden) {
        nextRoundButton.click();
      } else {
        pickButton.click();
      }
    }
    return;
  }
  if (event.key === "Escape" && !winnerOverlay.hidden) closeDialog();
});

try {
  participants = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  if (!Array.isArray(participants)) participants = [];
} catch {
  participants = [];
}
try {
  const storedPresets = JSON.parse(localStorage.getItem(PRESETS_KEY) || "{}");
  if (
    storedPresets &&
    typeof storedPresets === "object" &&
    !Array.isArray(storedPresets)
  ) {
    presets = Object.fromEntries(
      Object.entries(storedPresets).filter(([, names]) => Array.isArray(names)),
    );
  }
} catch {
  presets = {};
}
const storedDuration = localStorage.getItem(DURATION_KEY);
if (storedDuration) durationInput.value = storedDuration;
const storedWinnerSound = localStorage.getItem(WINNER_SOUND_KEY);
if (
  storedWinnerSound &&
  (storedWinnerSound === "fanfare" || winnerAudioSources[storedWinnerSound])
) {
  winnerSoundSelect.value = storedWinnerSound;
}
layoutToggle.checked = layoutMode === "scattered";
updateSidebar();
updateFullscreenButton();
durationOutput.textContent = `${durationInput.value} sec`;
namesInput.value = participants.join("\n");
renderPresets();
renderWall();
