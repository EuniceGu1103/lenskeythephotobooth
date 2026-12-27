"use strict";

const get = id => document.getElementById(id);
const live = get("live");
const video = document.createElement("video");
video.muted = true;
video.playsInline = true;

function canvas(width, height) {
  const surface = document.createElement("canvas");
  surface.width = width;
  surface.height = height;
  return surface;
}

const {width, height} = live;
const frame = canvas(width, height);
const foreground = canvas(width, height);
const proof = get("proof");
const photos = [];
let selected = [];
let nextId = 1;
let stream;
let cameraStart = 0;
let cameraFacing = "user";
let rearFlashAvailable = false;
let changingFlash = false;
let frontMode = "standard";
let frontInputs = [];
let frontAvailable;
let starting = false;
let timer;
let shotRun;
let importing = false;
let model;
let modelLoad;
let texturedBackdrop;
let ready = false;
let paintedBackdrop;

let previewTimer;
let exporting = false;
let exportNumber = 0;
let shareFile;
let shareRequest = 0;
let photoSaveUrl;
const iPad = /iPad/i.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const mobileDevice = iPad || /Android|iPhone|iPod/i.test(navigator.userAgent);

const filterNames = {
  natural: "Original",
  mono: "B&W Film · Classic",
  monoSoft: "B&W Film · Soft Matte",
  monoNoir: "B&W Film · Deep Noir",
  monoFine: "B&W Film · Fine Grain",
  ricoh: "Ricoh · High Contrast",
  canon: "Canon · Warm Skin", ccd: "CCD · Cool Flash"
};

const looks = {
  natural: "none",
  ricoh: "saturate(.68) contrast(1.29) brightness(.96)",
  canon: "sepia(.2) saturate(1.11) contrast(.96) brightness(1.06)",
  ccd: "sepia(.15) hue-rotate(167deg) saturate(1.23) contrast(1.17) brightness(1.08)"
};

const formats = {
  single: [1, 1], quad: [2, 2], strip: [1, 4], nine: [3, 3]
};

function motionMode() {
  return get("layout").value === "motion";
}

function format() {
  return formats[get("layout").value] ?? formats.single;
}

function selectionLimit() {
  const [columns, rows] = format();
  return motionMode() ? 4 : columns * rows;
}

function shutterState() {
  const remaining = 16 - photos.length;
  const fourShots = get("shoot-mode").value === "four";
  const settingsReady = paintedBackdrop === get("backdrop").value;
  const shutter = get("shutter");
  shutter.disabled = !stream || !ready || !settingsReady || starting || changingFlash || Boolean(shotRun) || importing ||
    remaining < (fourShots ? 4 : 1);
  shutter.firstChild.nodeValue = fourShots ? "Start four shots " : "Shoot ";
  get("capacity").textContent = String(photos.length).padStart(2, "0") + " / 16";
  get("shoot-mode").disabled = Boolean(shotRun);
  get("duration").disabled = Boolean(shotRun);
  get("backdrop").disabled = Boolean(shotRun);
  for (const [mode, id] of [["wide", "front-wide"], ["standard", "front-standard"]]) {
    const button = get(id);
    button.disabled = starting || Boolean(shotRun) || Boolean(frontAvailable && !frontAvailable[mode]);
    button.setAttribute("aria-pressed", String(frontMode === mode));
  }
  get("camera-front").disabled = get("camera-rear").disabled = starting || changingFlash || Boolean(shotRun);
  get("camera-front").setAttribute("aria-pressed", String(cameraFacing === "user"));
  get("camera-rear").setAttribute("aria-pressed", String(cameraFacing === "environment"));
  get("rear-flash").disabled = !rearFlashAvailable || starting || changingFlash || Boolean(shotRun);
  get("cancel-shot").hidden = !shotRun;
  get("import-button").disabled = Boolean(shotRun) || importing || remaining === 0;
  const camera = get("camera-state");
  const cameraReady = Boolean(stream && ready && settingsReady);
  camera.textContent = cameraReady ? "Camera ready" : (stream || starting) ? "Preparing camera" : "Camera off";
  camera.classList.toggle("ready", cameraReady);
}

get("shoot-mode").onchange = () => {
  if (get("shoot-mode").value === "four" && photos.length > 12) {
    get("status").textContent = "Four-shot sessions need four empty slots.";
  }
  shutterState();
};

get("enter").onclick = () => {
  const intro = get("intro");
  if (intro.hidden) return;
  const transition = get("entry-transition");
  const booth = get("booth");
  intro.hidden = true;
  booth.hidden = false;
  window.scrollTo(0, 0);

  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    get("camera").focus();
    return;
  }

  booth.inert = true;
  let fallback;
  const finish = () => {
    clearTimeout(fallback);
    transition.onanimationend = null;
    transition.hidden = true;
    booth.inert = false;
    get("camera").focus({preventScroll: true});
  };
  transition.onanimationend = event => {
    if (event.target === transition) finish();
  };
  transition.hidden = false;
  fallback = setTimeout(finish, 1250);
};

function applyScreenLight(color) {
  get("light").value = color;
  const tint = Number(get("light-tint").value) / 100;
  const channels = [1, 3, 5].map(index => {
    const channel = Number.parseInt(color.slice(index, index + 2), 16);
    return Math.round(255 + (channel - 255) * tint);
  });
  document.body.style.setProperty("--light", cameraFacing === "user" ? `rgb(${channels.join(" ")})` : "#ffffff");
  get("light-tint-value").textContent = `${Math.round(tint * 100)}%`;
}

const lightPreset = get("light-preset");
lightPreset.onchange = () => {
  if (lightPreset.value === "custom") {
    get("light").focus();
  } else {
    applyScreenLight(lightPreset.value);
  }
};
get("light-tint").oninput = () => applyScreenLight(get("light").value);
get("light").oninput = event => {
  get("light-tint").value = "100";
  applyScreenLight(event.target.value);
  const matching = Array.from(lightPreset.options).find(option => option.value === event.target.value);
  lightPreset.value = matching?.value ?? "custom";
};
get("backdrop").onchange = () => {
  shutterState();
  if (stream && get("backdrop").value !== "room" && !model) {
    get("status").textContent = "Loading portrait backdrop…";
  }
};

const cdn = "https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation@0.1.1675465747/";

function loadModel() {
  if (!modelLoad) {
    modelLoad = new Promise((resolve, reject) => {
      if (globalThis.SelfieSegmentation) {
        resolve();
        return;
      }
      const script = document.createElement("script");
      script.src = cdn + "selfie_segmentation.js";
      script.crossOrigin = "anonymous";
      script.onload = resolve;
      script.onerror = () => {
        script.remove();
        reject(new Error("Could not load the segmentation model."));
      };
      document.head.append(script);
    }).then(() => {
      model = new globalThis.SelfieSegmentation({locateFile: name => cdn + name});
      model.setOptions({modelSelection: 0});
      return model;
    }).catch(error => {
      modelLoad = undefined;
      throw error;
    });
  }
  return modelLoad;
}

const standardFrontLabel = /(?:^|[\s(])1(?:[.,]0)?\s*[x×](?![a-z])|(?:standard|main).*front|front.*(?:standard|main)|主摄|主鏡頭|標準|标准/i;
const frontLabel = /front|selfie|facing user|facetime|truedepth|center stage|前置|前鏡頭|前镜头|前面|インカメラ|전면/i;
const ultraWideLabel = /ultra[\s-]*wide|(?:^|[\s(])0[.,]5\s*[x×]|超(?:广角|廣角|広角)|초광각/i;

function cameraRequest(deviceId) {
  const video = {
    facingMode: mobileDevice || cameraFacing === "environment" ? {exact: cameraFacing} : {ideal: cameraFacing},
    width: {ideal: 1280},
    height: {ideal: 960}
  };
  if (deviceId) video.deviceId = {exact: deviceId};
  return {video, audio: false};
}

function closeStream(media) {
  media?.getTracks().forEach(track => track.stop());
}

function namedFrontCamera(mode) {
  return frontInputs.find(input => {
    if (input.kind !== "videoinput" || !input.deviceId || !frontLabel.test(input.label)) return false;
    const wide = ultraWideLabel.test(input.label);
    return mode === "wide" ? wide : !wide && standardFrontLabel.test(input.label);
  });
}

async function openCamera(devices, stillStarting, requestedId) {
  let media;
  try {
    if (requestedId) {
      try {
        media = await devices.getUserMedia(cameraRequest(requestedId));
      } catch {
        if (!stillStarting()) return undefined;
      }
    }
    if (!media) media = await devices.getUserMedia(cameraRequest());
    if (cameraFacing === "user" && mobileDevice && stillStarting() && !requestedId) {
      frontInputs = await devices.enumerateDevices?.().catch(() => []) ?? [];
      const track = media.getVideoTracks()[0];
      const currentId = track.getSettings?.().deviceId;
      const preferred = namedFrontCamera(frontMode);
      if (preferred && preferred.deviceId !== currentId && preferred.label !== track.label && stillStarting()) {
        // Some mobile browsers can run only one camera track at a time.
        closeStream(media);
        try {
          media = await devices.getUserMedia(cameraRequest(preferred.deviceId));
        } catch {
          if (!stillStarting()) return undefined;
          media = await devices.getUserMedia(cameraRequest());
        }
      }
    }
    if (stillStarting()) return media;
    closeStream(media);
  } catch (error) {
    closeStream(media);
    throw error;
  }
}

function physicalFrontMode(track) {
  const deviceId = track.getSettings?.().deviceId;
  const label = frontInputs.find(input => deviceId && input.deviceId === deviceId)?.label || track.label;
  if (ultraWideLabel.test(label)) return "wide";
  if (standardFrontLabel.test(label)) return "standard";
  return undefined;
}

function syncFrontFraming(track) {
  if (!mobileDevice) return;
  const physical = physicalFrontMode(track);
  frontAvailable = {
    wide: physical === "wide" || Boolean(namedFrontCamera("wide")),
    standard: physical === "standard" || Boolean(namedFrontCamera("standard"))
  };
  frontMode = physical;
  get("front-framing-status").textContent = physical === "standard" ? "Native 1× front camera" :
    physical === "wide" ? (frontAvailable.standard ? "Ultra-wide front camera" : "Ultra-wide front camera · native 1× unavailable") :
    "Front camera · optical magnification unverified";
}

function setFrontMode(mode) {
  if (starting || shotRun || mode === frontMode) return;
  const active = stream;
  if (!active) {
    frontMode = mode;
    shutterState();
    return;
  }
  const preferred = namedFrontCamera(mode);
  if (preferred) {
    stopCamera();
    frontMode = mode;
    void startCamera(preferred.deviceId);
  }
}

function toggleCameraControls() {
  const rear = cameraFacing === "environment";
  get("front-framing-control").hidden = !mobileDevice || rear;
  get("screen-light-settings").hidden = rear;
  get("rear-light-settings").hidden = !rear;
  get("front-framing-status").hidden = rear;
  applyScreenLight(get("light").value || "#ffffff");
  shutterState();
}

function setCameraFacing(facing) {
  if (starting || changingFlash || shotRun || facing === cameraFacing) return;
  const wasRunning = Boolean(stream);
  if (wasRunning) stopCamera();
  cameraFacing = facing;
  frontMode = "standard";
  toggleCameraControls();
  if (wasRunning) void startCamera();
}

function configureRearFlash(track) {
  const torch = track.getCapabilities?.().torch;
  rearFlashAvailable = torch === true || (Array.isArray(torch) && torch.includes(true));
  get("rear-flash-status").textContent = rearFlashAvailable ?
    "Keeps the rear LED on until switched off." : "Rear flash is unavailable in this browser or on this camera.";
}

get("rear-flash").onchange = async event => {
  const checkbox = event.target;
  const active = stream;
  if (!active || cameraFacing !== "environment" || !rearFlashAvailable || changingFlash) return;
  const track = active.getVideoTracks()[0];
  const enabled = checkbox.checked;
  changingFlash = true;
  shutterState();
  try {
    const constraints = track.getConstraints?.() ?? {};
    const advanced = (constraints.advanced ?? []).map(({torch, ...rest}) => rest);
    await track.applyConstraints({...constraints, advanced:[...advanced, {torch:enabled}]});
    if (stream !== active) return;
    const actual = track.getSettings?.().torch;
    if (typeof actual === "boolean" && actual !== enabled) throw new Error("Torch state did not change.");
    get("rear-flash-status").textContent = enabled ? "Rear LED on." : "Rear LED off.";
  } catch {
    if (stream !== active) return;
    checkbox.checked = track.getSettings?.().torch ?? !enabled;
    get("rear-flash-status").textContent = "The camera did not accept the flash setting.";
    // Stopping releases the LED if the browser cannot confirm it was turned off.
    if (!enabled && checkbox.checked) stopCamera("Camera stopped because the rear LED could not be turned off.");
  } finally {
    changingFlash = false;
    shutterState();
  }
};

get("front-wide").onclick = () => setFrontMode("wide");
get("front-standard").onclick = () => setFrontMode("standard");
get("camera-front").onclick = () => setCameraFacing("user");
get("camera-rear").onclick = () => setCameraFacing("environment");

function stopCamera(message = "") {
  cameraStart++;
  clearInterval(timer);
  timer = undefined;
  shotRun = undefined;
  ready = false;
  paintedBackdrop = undefined;
  const previous = stream;
  stream = undefined;
  closeStream(previous);
  frontAvailable = undefined;
  rearFlashAvailable = false;
  get("rear-flash").checked = false;
  get("rear-flash-status").textContent = "Start the rear camera to check flash support.";
  get("front-framing-status").textContent = "";
  video.srcObject = null;
  live.getContext("2d").clearRect(0, 0, width, height);
  get("camera-message").hidden = false;
  get("countdown").textContent = "";
  get("camera").textContent = "Start camera";
  get("status").textContent = message;
  shutterState();
}

async function startCamera(requestedId) {
  if (starting) return;
  if (!navigator.mediaDevices?.getUserMedia) {
    get("status").textContent = "Open this booth over HTTPS or localhost to use the camera.";
    return;
  }
  const start = ++cameraStart;
  starting = true;
  shutterState();
  get("camera").disabled = true;
  get("status").textContent = "Waiting for camera permission…";
  try {
    const active = await openCamera(navigator.mediaDevices, () => cameraStart === start, requestedId);
    if (!active) return;
    stream = active;
    const track = active.getVideoTracks()[0];
    const actualFacing = track.getSettings?.().facingMode;
    if (actualFacing && actualFacing !== cameraFacing && (mobileDevice || cameraFacing === "environment")) {
      throw new Error("Requested camera is unavailable.");
    }
    if (cameraFacing === "environment") configureRearFlash(track);
    else syncFrontFraming(track);
    active.getVideoTracks()[0].addEventListener("ended", () => {
      if (stream === active) stopCamera("Camera disconnected.");
    });
    video.srcObject = active;
    await video.play();
    if (stream !== active) return;
    get("camera-message").hidden = true;
    get("camera").textContent = "Stop camera";
    get("camera").blur();
    get("status").textContent = get("backdrop").value === "room" ? "" : "Preparing portrait backdrop…";
    requestAnimationFrame(() => renderCamera(active));
  } catch (error) {
    if (cameraStart !== start) return;
    const message = error.name === "NotAllowedError" ? "Allow camera access in your browser." :
      cameraFacing === "environment" ? "Could not open the rear camera on this device." :
      "Could not start the front camera. Check whether another app is using it.";
    stopCamera(message);
  } finally {
    starting = false;
    get("camera").disabled = false;
    shutterState();
  }
}

get("camera").onclick = () => stream ? stopCamera() : startCamera();

function cropVideo() {
  const sourceWidth = Math.min(video.videoWidth, video.videoHeight * width / height);
  const sourceHeight = sourceWidth * height / width;
  const context = frame.getContext("2d");
  context.save();
  if (cameraFacing === "user") {
    context.translate(width, 0);
    context.scale(-1, 1);
  }
  context.drawImage(video, (video.videoWidth - sourceWidth) / 2, (video.videoHeight - sourceHeight) / 2,
    sourceWidth, sourceHeight, 0, 0, width, height);
  context.restore();
}

function drawBackdrop(context, backdrop) {
  if (backdrop === "gray") {
    const gradient = context.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, "#222224");
    gradient.addColorStop(.55, "#3b3a3b");
    gradient.addColorStop(1, "#646162");
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
    return;
  }
  if (backdrop !== "velvet") {
    context.fillStyle = backdrop;
    context.fillRect(0, 0, width, height);
    return;
  }
  if (!texturedBackdrop) {
    texturedBackdrop = canvas(width, height);
    const texture = texturedBackdrop.getContext("2d");
    const pixels = texture.createImageData(width, height);
    let seed = 4927;
    const folds = Array.from({length: width}, (_, x) => {
      const pleat = Math.pow((1 + Math.cos(x * .051 + .64 * Math.sin(x * .012))) / 2, 7);
      const drape = (1 + Math.sin(x * .023 + .7)) / 2;
      return 16 * drape - 18 * pleat;
    });
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const nap = ((seed >>> 25) - 64) * .27;
        const radial = 1 - Math.min(1, Math.hypot((x - width * .46) / width, (y - height * .22) / height));
        const light = 34 + 44 * radial + folds[Math.max(0, Math.min(width - 1, x + Math.round(y * .017)))] + nap;
        const index = (y * width + x) * 4;
        pixels.data[index] = light * 1.16;
        pixels.data[index + 1] = light * .34;
        pixels.data[index + 2] = light * .25;
        pixels.data[index + 3] = 255;
      }
    }
    texture.putImageData(pixels, 0, 0);
  }
  context.drawImage(texturedBackdrop, 0, 0);
}

const tintedFrame = canvas(width, height);
const tintContext = tintedFrame.getContext("2d", {willReadFrequently: true});
const fallbackLooks = {
  ricoh: [.68, 1.29, -6, -5, -3],
  canon: [.92, .98, 12, 5, -4],
  ccd: [1.18, 1.17, -3, 8, 16]
};

function colorize(subject, filter) {
  const [saturation, contrast, red, green, blue] = fallbackLooks[filter];
  tintContext.clearRect(0, 0, width, height);
  tintContext.drawImage(subject, 0, 0);
  const pixels = tintContext.getImageData(0, 0, width, height);
  const data = pixels.data;
  for (let offset = 0; offset < data.length; offset += 4) {
    if (!data[offset + 3]) continue;
    const lightness = .2126 * data[offset] + .7152 * data[offset + 1] + .0722 * data[offset + 2];
    const base = (lightness - 128) * contrast + 128;
    data[offset] = base + (data[offset] - lightness) * saturation + red;
    data[offset + 1] = base + (data[offset + 1] - lightness) * saturation + green;
    data[offset + 2] = base + (data[offset + 2] - lightness) * saturation + blue;
  }
  tintContext.putImageData(pixels, 0, 0);
  return tintedFrame;
}

function paint(backdrop, subject) {
  const context = live.getContext("2d");
  if (backdrop !== "room") drawBackdrop(context, backdrop);
  context.drawImage(subject, 0, 0);
  paintedBackdrop = backdrop;
  ready = true;
  shutterState();
}

let segmenting = false;
let queuedCamera;

async function renderCamera(active) {
  if (active !== stream) return;
  if (segmenting) {
    queuedCamera = active;
    return;
  }
  cropVideo();
  const backdrop = get("backdrop").value;
  if (backdrop === "room") {
    paint(backdrop, frame);
  } else {
    segmenting = true;
    try {
      const engine = await loadModel();
      if (active !== stream) return;
      engine.onResults(result => {
        if (active !== stream || get("backdrop").value !== backdrop) return;
        const context = foreground.getContext("2d");
        context.clearRect(0, 0, width, height);
        context.drawImage(result.segmentationMask, 0, 0, width, height);
        context.globalCompositeOperation = "source-in";
        context.drawImage(result.image, 0, 0, width, height);
        context.globalCompositeOperation = "source-over";
        paint(backdrop, foreground);
        if (/^(Loading|Preparing)/.test(get("status").textContent)) get("status").textContent = "";
      });
      await engine.send({image: frame});
    } catch {
      const failed = model;
      model = undefined;
      modelLoad = undefined;
      try { await failed?.close(); } catch { /* The failed instance is discarded. */ }
      if (active === stream) {
        get("backdrop").value = "room";
        get("status").textContent = "The portrait backdrop is unavailable. Showing the camera background.";
      }
    } finally {
      segmenting = false;
      if (queuedCamera) {
        const queued = queuedCamera;
        queuedCamera = undefined;
        if (queued === stream) requestAnimationFrame(() => renderCamera(queued));
      }
    }
  }
  if (active === stream) requestAnimationFrame(() => renderCamera(active));
}

function startCountdown() {
  if (get("shutter").disabled) return;
  shotRun = {
    total: get("shoot-mode").value === "four" ? 4 : 1,
    seconds: Number(get("duration").value),
    ids: []
  };
  countdownNextShot();
}

function finishShots(message) {
  clearInterval(timer);
  timer = undefined;
  shotRun = undefined;
  get("countdown").textContent = "";
  if (message) get("status").textContent = message;
  shutterState();
}

function countdownNextShot() {
  const {total, seconds, ids} = shotRun;
  const deadline = performance.now() + seconds * 1000;
  get("countdown").textContent = String(seconds);
  const nextShot = total > 1 ? `Shot ${ids.length + 1} of ${total}` : "Taking a photo";
  get("status").textContent = `${nextShot} in ${seconds} seconds. Press Esc to cancel.`;
  timer = setInterval(() => {
    const remaining = deadline - performance.now();
    get("countdown").textContent = remaining > 0 ? Math.ceil(remaining / 1000) : "";
    if (remaining > 0) return;
    clearInterval(timer);
    timer = undefined;
    if (paintedBackdrop !== get("backdrop").value || !ready || !stream) {
      finishShots("Camera preview is still loading. Try again.");
      return;
    }
    ids.push(capture());
    if (ids.length < total) {
      countdownNextShot();
    } else {
      finishShots(total === 4 ? "Four shots captured. Your strip is ready." : "");
      if (total === 4) {
        get("layout").value = "strip";
        if (get("paper").value === "plain") get("paper").value = "ivory";
        selected = ids;
        setDefaultScale();
        updateGallery();
        revealPrint();
      }
    }
  }, 40);
  shutterState();
}

get("shutter").onclick = startCountdown;
get("cancel-shot").onclick = () => finishShots("Session canceled. Captured frames are kept.");
document.addEventListener("keydown", event => {
  if (get("booth").hidden) return;
  if (event.key === "Escape" && shotRun) {
    finishShots("Session canceled. Captured frames are kept.");
  }
  if (event.code !== "Space" || event.altKey || event.ctrlKey || event.metaKey ||
      (get("share-dialog").open || get("save-photo-dialog").open) ||
      event.target.closest?.("input, select, textarea, [contenteditable], a, button:not(#shutter)")) return;
  event.preventDefault();
  if (!event.repeat) startCountdown();
});

const monoFilm = {
  mono: {weights: [.25, .63, .12], curve: [4, 48, 130, 211, 251], grain: 18},
  monoSoft: {weights: [.29, .60, .11], curve: [26, 76, 136, 194, 234], grain: 12},
  monoNoir: {weights: [.18, .64, .18], curve: [0, 22, 113, 211, 255], grain: 26},
  monoFine: {weights: [.34, .57, .09], curve: [8, 65, 140, 207, 246], grain: 6}
};

function textureFilm(context, seed, film) {
  const pixels = context.getImageData(0, 0, width, height);
  const data = pixels.data;
  for (let index = 0; index < data.length; index += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = (seed / 4294967296 - .5) * (film?.grain ?? 18);
    if (film) {
      const [red, green, blue] = film.weights;
      const position = Math.min(4, (data[index] * red + data[index + 1] * green + data[index + 2] * blue) * 4 / 255);
      const segment = Math.min(3, Math.floor(position));
      const low = film.curve[segment];
      const tone = low + (film.curve[segment + 1] - low) * (position - segment) + noise;
      data[index] = data[index + 1] = data[index + 2] = tone;
    } else {
      for (let channel = 0; channel < 3; channel++) data[index + channel] += noise;
    }
  }
  context.putImageData(pixels, 0, 0);
}

function applyFilter(photo, filter) {
  photo.filter = filter;
  if (filter === "natural") {
    photo.image = photo.original;
  } else {
    const image = canvas(width, height);
    const film = monoFilm[filter];
    const context = image.getContext("2d", {willReadFrequently: Boolean(film || filter === "ricoh")});
    if (film) {
      context.drawImage(photo.original, 0, 0);
    } else if ("filter" in context) {
      context.filter = looks[filter];
      context.drawImage(photo.original, 0, 0);
      context.filter = "none";
    } else {
      context.drawImage(colorize(photo.original, filter), 0, 0);
    }
    if (film || filter === "ricoh") textureFilm(context, photo.id, film);
    photo.image = image;
  }
  photo.thumb = photo.image.toDataURL("image/jpeg", .78);
}

function addFrame(original) {
  const photo = {id: nextId++, original};
  applyFilter(photo, "natural");
  photos.push(photo);
  return photo.id;
}

function capture() {
  const original = canvas(width, height);
  original.getContext("2d").drawImage(live, 0, 0);
  const id = addFrame(original);
  get("status").textContent = photos.length === 16 ? "16 frames taken. Delete a frame to shoot again." : `Frame ${id} captured.`;
  const flash = get("flash");
  flash.classList.remove("active");
  void flash.offsetWidth;
  if (cameraFacing === "user") flash.classList.add("active");
  updateGallery();
  return id;
}

function importImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      try {
        const sourceWidth = Math.min(image.naturalWidth, image.naturalHeight * width / height);
        const sourceHeight = sourceWidth * height / width;
        const original = canvas(width, height);
        original.getContext("2d").drawImage(image, (image.naturalWidth - sourceWidth) / 2,
          (image.naturalHeight - sourceHeight) / 2, sourceWidth, sourceHeight, 0, 0, width, height);
        resolve(original);
      } catch (error) {
        reject(error);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not open image."));
    };
    image.src = url;
  });
}

get("import-button").onclick = () => get("import-photos").click();
get("import-photos").onchange = async event => {
  const files = Array.from(event.target.files);
  event.target.value = "";
  if (!files.length || importing || shotRun) return;
  importing = true;
  shutterState();
  const status = get("import-status");
  status.hidden = false;
  status.textContent = "Importing photos…";
  let added = 0;
  let invalid = 0;
  let skipped = 0;
  for (const file of files) {
    if (photos.length >= 16) {
      skipped++;
      continue;
    }
    try {
      addFrame(await importImage(file));
      added++;
    } catch {
      invalid++;
    }
  }
  status.textContent = [
    `${added} imported.`,
    invalid ? `${invalid} could not be opened.` : "",
    skipped ? `${skipped} skipped because the contact sheet is full.` : ""
  ].filter(Boolean).join(" ");
  importing = false;
  updateGallery();
  shutterState();
};

function photoPrint(photo) {
  const print = canvas(width, height);
  const context = print.getContext("2d");
  drawPhotoFrame(context, photo.image, 0, 0, width, height, photoBorder());
  watermark(context, width, height, width);
  return print;
}

function updateGallery(focusId) {
  get("empty").hidden = Boolean(photos.length);
  get("gallery").replaceChildren(...photos.map(photo => {
    const card = document.createElement("article");
    card.className = "photo";
    const pick = document.createElement("button");
    pick.className = "pick";
    pick.setAttribute("aria-pressed", String(selected.includes(photo.id)));
    pick.setAttribute("aria-label", `Select frame ${photo.id}`);
    const thumb = new Image();
    thumb.src = photo.thumb;
    thumb.alt = `Frame ${photo.id}`;
    pick.append(thumb);
    const order = selected.indexOf(photo.id);
    if (order !== -1) {
      const number = document.createElement("span");
      number.textContent = order + 1;
      pick.append(number);
    }
    pick.onclick = () => {
      const needed = selectionLimit();
      if (selected.includes(photo.id)) selected = selected.filter(id => id !== photo.id);
      else if (needed === 1) selected = [photo.id];
      else if (selected.length < needed) selected.push(photo.id);
      else {
        get("selection").textContent = `${needed} frames selected. Deselect a frame to replace it.`;
        return;
      }
      updateGallery(photo.id);
    };
    if (photo.id === focusId) requestAnimationFrame(() => pick.focus());
    const filter = document.createElement("select");
    filter.setAttribute("aria-label", `Filter for frame ${photo.id}`);
    for (const [value, label] of Object.entries(filterNames)) {
      filter.add(new Option(label, value, false, value === photo.filter));
    }
    filter.onchange = () => {
      applyFilter(photo, filter.value);
      thumb.src = photo.thumb;
      updateProof();
    };
    const actions = document.createElement("div");
    actions.className = "photo-actions";
    const save = document.createElement("button");
    save.textContent = mobileDevice ? "Save to Photos" : "Download";
    save.setAttribute("aria-label", mobileDevice ? `Save frame ${photo.id} to Photos` : `Download frame ${photo.id}`);
    save.onclick = () => saveExport(() => png(photoPrint(photo)));
    const share = document.createElement("button");
    share.textContent = "Share";
    share.setAttribute("aria-label", `Share frame ${photo.id}`);
    share.onclick = () => openShare(() => png(photoPrint(photo)));
    const remove = document.createElement("button");
    remove.textContent = "Delete";
    remove.setAttribute("aria-label", `Delete frame ${photo.id}`);
    remove.onclick = () => {
      photos.splice(photos.indexOf(photo), 1);
      selected = selected.filter(id => id !== photo.id);
      get("status").textContent = `Frame ${photo.id} deleted.`;
      updateGallery();
      shutterState();
    };
    actions.append(save, share, remove);
    card.append(pick, filter, actions);
    return card;
  }));
  updateProof();
}

// Every letter uses original pen strokes measured on a 112 × 37 drawing area.
const signature = new Path2D(
  "M2 26 Q13 15 14 6 Q14 1 11 4 Q7 8 6 20 Q4 29 10 27 L17 22 " +
  "M16 23 Q27 21 25 17 Q23 13 18 18 Q13 23 18 27 Q22 30 29 23 " +
  "M28 27 L32 16 L30 24 Q38 13 41 17 Q42 20 39 26 Q40 29 45 24 " +
  "M45 25 Q50 21 54 16 Q53 13 49 17 Q47 20 52 23 Q56 28 48 29 L45 28 " +
  "M56 26 Q61 12 64 6 L59 23 Q66 16 70 16 L63 23 Q66 28 72 25 " +
  "M72 23 Q84 21 81 16 Q79 14 74 19 Q70 25 75 27 Q80 29 87 22 " +
  "M89 17 Q84 26 88 27 Q94 28 99 16 Q95 30 89 34 Q84 38 81 34 Q78 31 90 29 L108 25"
);

function watermark(context, w, h, cellWidth) {
  const scale = Math.min(cellWidth * .23, w * .2) / 112;
  const inset = Math.round(cellWidth * .036);
  context.save();
  context.translate(w - inset - 112 * scale, h - inset - 37 * scale);
  context.scale(scale, scale);
  context.lineCap = "round";
  context.lineJoin = "round";
  context.strokeStyle = "#fff";
  context.globalAlpha = .85;
  context.shadowColor = "#16100e";
  context.shadowBlur = 3 * scale;
  context.lineWidth = 2.25;
  context.stroke(signature);
  context.restore();
}

const tartans = {
  plaid: {
    base: "#243b35", period: 151,
    warp: [[8, 28, "#833e35b5"], [17, 3, "#ce8c65a0"], [60, 7, "#182a42df"], [95, 19, "#656b4495"], [133, 2, "#eed5a9c0"]],
    weft: [[23, 31, "#803b34a5"], [32, 3, "#c98963a0"], [76, 7, "#182a42df"], [109, 19, "#656b4480"], [142, 2, "#eed5a9c0"]]
  },
  plum: {
    base: "#533c43", period: 127,
    warp: [[5, 15, "#c69b7577"], [39, 27, "#2725369e"], [78, 3, "#e7bb9ac0"], [102, 9, "#984943aa"]],
    weft: [[14, 14, "#bb8c677f"], [57, 20, "#282737b0"], [91, 2, "#f4d7bca0"], [108, 6, "#9c4f49aa"]]
  }
};
const paperTiles = new Map();

function paperTile(kind) {
  if (paperTiles.has(kind)) return paperTiles.get(kind);
  if (kind.endsWith("-fleece")) {
    const tile = brushedTartan(paperTile(kind.replace("-fleece", "")));
    paperTiles.set(kind, tile);
    return tile;
  }
  const tartan = tartans[kind];
  const size = tartan?.period ?? (kind === "leopard" ? 232 : 144);
  const tile = canvas(size, size);
  const context = tile.getContext("2d");
  context.fillStyle = tartan?.base ?? (kind === "leopard" ? "#bc8c5c" : kind === "denim" ? "#344661" : "#344357");
  context.fillRect(0, 0, size, size);
  if (tartan) {
    for (const [x, w, color] of tartan.warp) {
      context.fillStyle = color;
      context.fillRect(x, 0, w, size);
    }
    for (const [y, h, color] of tartan.weft) {
      context.fillStyle = color;
      context.fillRect(0, y, size, h);
    }
  }
  if (kind === "stripe") {
    for (const [x, w, color] of [[12, 11, "#ba9d7c"], [28, 3, "#e4d3b9"], [84, 6, "#d2bfa6"], [96, 15, "#6b6870"]]) {
      context.fillStyle = color;
      context.fillRect(x, 0, w, size);
    }
  }
  if (kind === "leopard") drawLeopard(context, size);
  const pixels = context.getImageData(0, 0, size, size);
  let seed = 3761;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const weave = tartan ? ((x + y) % 2) * 12 - 6 : ((x + y) % 4 < 2 ? 13 : -13);
      const tone = weave + ((seed >>> 26) - 32) * .56;
      const index = (y * size + x) * 4;
      for (let channel = 0; channel < 3; channel++) pixels.data[index + channel] += tone;
    }
  }
  context.putImageData(pixels, 0, 0);
  paperTiles.set(kind, tile);
  return tile;
}

function brushedTartan(source) {
  const size = source.width * 2;
  const tile = canvas(size, size);
  const context = tile.getContext("2d", {willReadFrequently: true});
  context.imageSmoothingEnabled = true;
  context.drawImage(source, 0, 0, size, size);
  const threads = context.getImageData(0, 0, size, size).data;
  const pixels = context.createImageData(size, size);
  let seed = 62933;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const wrap = value => (value + size) % size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const offset = (y * size + x) * 4;
      const nearby = (wrap(y + Math.round((random() - .5) * 8)) * size +
        wrap(x + Math.round((random() - .5) * 8))) * 4;
      const grain = (random() - .5) * 27;
      for (let ch = 0; ch < 3; ch++) pixels.data[offset + ch] = threads[nearby + ch] + grain + 8;
      pixels.data[offset + 3] = 255;
    }
  }
  context.putImageData(pixels, 0, 0);
  context.lineCap = "round";
  for (let strand = 0; strand < size * size / 23; strand++) {
    const x = random() * size;
    const y = random() * size;
    const length = 4 + random() * 18;
    const bend = (random() - .5) * 14;
    const direction = random() * Math.PI * 2;
    const dx = Math.cos(direction) * length;
    const dy = Math.sin(direction) * length;
    const index = (Math.floor(y) * size + Math.floor(x)) * 4;
    const lift = random() > .26 ? 65 : -32;
    const channels = [0, 1, 2].map(ch => Math.max(0, Math.min(255, pixels.data[index + ch] + lift)));
    context.strokeStyle = `rgb(${channels.join(" ")} / ${.24 + random() * .36})`;
    context.lineWidth = .55 + random() * 1.65;
    for (const tx of [-size, 0, size]) {
      for (const ty of [-size, 0, size]) {
        const sx = x + tx;
        const sy = y + ty;
        if (sx < -26 || sy < -26 || sx > size + 26 || sy > size + 26) continue;
        context.beginPath();
        context.moveTo(sx, sy);
        context.quadraticCurveTo(sx + dx * .5 + bend, sy + dy * .5, sx + dx, sy + dy);
        context.stroke();
      }
    }
  }
  return tile;
}

let denimCloth;
let denimLoading;
const denimPlacement = {x: 0, depth: .22};
const denimWidth = 1500;
const denimHeight = 1950;
// This path follows the top edge of the photographed pocket, in output pixels.
const denimLip = "M0 1301 C160 1324 470 1337 750 1335 C1020 1337 1340 1324 1500 1299";
const denimPocket = new Path2D(`${denimLip} V${denimHeight} H0 Z`);
let redrawDenimPreview;
let denimDrag;
let denimFramePending = false;

function loadPaperImage(url) {
  return new Promise(resolve => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(undefined);
    image.src = url;
  });
}

function composeDenimCloth(fabric, embroidery) {
  const composed = canvas(fabric.width, fabric.height);
  const output = composed.getContext("2d");
  output.drawImage(fabric, 0, 0);

  // The edit is confined to the wordmark on the existing 1100 × 1429 photo.
  const patch = canvas(embroidery.width, embroidery.height);
  const treatment = patch.getContext("2d");
  treatment.drawImage(embroidery, 0, 0);
  treatment.globalCompositeOperation = "destination-in";
  const feather = 25;
  for (const horizontal of [true, false]) {
    const length = horizontal ? patch.width : patch.height;
    const mask = treatment.createLinearGradient(0, 0, horizontal ? length : 0, horizontal ? 0 : length);
    mask.addColorStop(0, "#0000");
    mask.addColorStop(feather / length, "#000");
    mask.addColorStop(1 - feather / length, "#000");
    mask.addColorStop(1, "#0000");
    treatment.fillStyle = mask;
    treatment.fillRect(0, 0, patch.width, patch.height);
  }
  output.drawImage(patch, 312, 1155);
  return composed;
}

function loadDenimCloth() {
  if (denimLoading) return denimLoading;
  denimLoading = Promise.all([
    loadPaperImage("indigo-embroidered-pocket.jpg"),
    loadPaperImage("denim-embroidery-detail.jpg")
  ]).then(([fabric, embroidery]) => {
    if (fabric && embroidery) denimCloth = composeDenimCloth(fabric, embroidery);
    if (get("paper").value === "denim") updateProof();
  });
  return denimLoading;
}

function denimPrintGeometry(cols, rows, scale) {
  const gap = rows === 4 ? 18 : 24;
  const gridW = cols * width + (cols - 1) * gap;
  const gridH = rows * height + (rows - 1) * gap;
  const zoom = scale * Math.min(denimWidth * .61 / gridW, denimHeight * .64 / gridH);
  return {gap, zoom, paperW: gridW * zoom, paperH: gridH * zoom, frameH: height * zoom};
}

function drawDenimBackdrop(context, pocketOnly = false) {
  if (denimCloth) {
    context.drawImage(denimCloth, 0, 0, denimWidth, denimHeight);
  } else {
    context.fillStyle = context.createPattern(paperTile("denim"), "repeat");
    context.fillRect(0, 0, denimWidth, denimHeight);
    if (pocketOnly) {
      const shade = context.createLinearGradient(0, 1315, 0, denimHeight);
      shade.addColorStop(0, "#223b52a0");
      shade.addColorStop(.035, "#c8dded4d");
      shade.addColorStop(1, "#1737563d");
      context.fillStyle = shade;
      context.fillRect(0, 1280, denimWidth, 670);
    }
  }
}

function drawDenimPrint(surface, items, cols, rows, scale, placement, photoEdge) {
  surface.width = denimWidth;
  surface.height = denimHeight;
  const context = surface.getContext("2d");
  drawDenimBackdrop(context);

  const {gap, zoom, paperW, paperH, frameH} = denimPrintGeometry(cols, rows, scale);
  const border = photoEdge ? width * zoom * photoEdge.width : Math.max(9, 24 * scale);
  const paperBottom = 1336 + frameH * placement.depth;
  context.save();
  context.translate(denimWidth * (.505 + placement.x), paperBottom);
  context.rotate(-Math.PI / 52);
  context.shadowColor = "#16263852";
  context.shadowBlur = 26;
  context.shadowOffsetX = 3;
  context.shadowOffsetY = 9;
  context.fillStyle = photoEdge?.color ?? "#f4ead7";
  context.fillRect(-paperW / 2 - border, -paperH - border, paperW + 2 * border, paperH + 2 * border);
  context.shadowColor = "transparent";
  context.translate(-paperW / 2, -paperH);
  context.scale(zoom, zoom);
  drawPrintFrames(context, items, cols, rows, width, height, gap);
  context.restore();

  context.save();
  context.clip(denimPocket);
  drawDenimBackdrop(context, true);
  context.restore();
}

function moveDenimPrint(x, depth) {
  denimPlacement.x = Math.max(-.105, Math.min(.105, x));
  denimPlacement.depth = Math.max(-.06, Math.min(.62, depth));
  if (!denimFramePending) {
    denimFramePending = true;
    requestAnimationFrame(() => {
      denimFramePending = false;
      redrawDenimPreview?.();
    });
  }
}

proof.addEventListener("pointerdown", event => {
  if (!redrawDenimPreview || denimDrag || event.button !== 0) return;
  const bounds = proof.getBoundingClientRect();
  const {cols, rows, scale} = printSettings();
  const {frameH} = denimPrintGeometry(cols, rows, scale);
  denimDrag = {
    id: event.pointerId, startX: event.clientX, startY: event.clientY,
    x: denimPlacement.x, depth: denimPlacement.depth,
    displayWidth: bounds.width, displayFrameH: bounds.height * frameH / denimHeight
  };
  proof.setPointerCapture(event.pointerId);
  proof.classList.add("is-dragging");
});

proof.addEventListener("pointermove", event => {
  if (denimDrag?.id !== event.pointerId) return;
  moveDenimPrint(denimDrag.x + (event.clientX - denimDrag.startX) / denimDrag.displayWidth,
    denimDrag.depth + (event.clientY - denimDrag.startY) / denimDrag.displayFrameH);
});

proof.addEventListener("lostpointercapture", event => {
  if (denimDrag?.id !== event.pointerId) return;
  denimDrag = undefined;
  proof.classList.remove("is-dragging");
});

proof.addEventListener("keydown", event => {
  if (!redrawDenimPreview) return;
  const move = {ArrowLeft: [-.009, 0], ArrowRight: [.009, 0], ArrowUp: [0, -.027], ArrowDown: [0, .027]}[event.key];
  if (!move) return;
  event.preventDefault();
  moveDenimPrint(denimPlacement.x + move[0], denimPlacement.depth + move[1]);
});

get("denim-position-reset").onclick = () => moveDenimPrint(0, .22);

function drawLeopard(context, size) {
  const rosette = new Path2D("M-15 -7 C-13 -14 0 -15 7 -10 L4 -5 C-2 -8 -9 -6 -10 0 C-12 5 -6 7 -3 9 L-7 12 C-13 10 -17 2 -15 -7 M11 -7 C18 -3 16 7 10 11 L4 12 L2 7 C9 5 10 0 8 -3 Z");
  let seed = 14377;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 6; col++) {
      const x = (col + (row % 2) * .5 + random() * .46) * size / 6;
      const y = (row + random() * .55) * size / 6;
      const angle = random() * Math.PI * 2;
      const scale = .61 + random() * .57;
      for (const dx of [-size, 0, size]) {
        for (const dy of [-size, 0, size]) {
          context.save();
          context.translate(x + dx, y + dy);
          context.rotate(angle);
          context.scale(scale, scale);
          context.fillStyle = "#875234";
          context.beginPath();
          context.ellipse(-1, 0, 12, 8, 0, 0, Math.PI * 2);
          context.fill();
          context.fillStyle = "#41251c";
          context.fill(rosette);
          context.restore();
        }
      }
    }
  }
}

function photoBorder() {
  const color = {white: "#ffffff", black: "#141212"}[get("photo-border").value];
  if (color) return {color, width: Number(get("border-width").value) / 100};
  return undefined;
}

function drawPhotoFrame(context, image, x, y, w, h, edge) {
  const inset = edge?.width ?? 0;
  if (edge || !image) {
    context.fillStyle = edge?.color ?? "#eae4db";
    context.fillRect(x, y, w, h);
  }
  if (image) {
    const inner = 1 - 2 * inset;
    context.drawImage(image, x + w * inset, y + h * inset, w * inner, h * inner);
  }
}

function drawPrintFrames(context, items, cols, rows, cellWidth, cellHeight, gap, edge) {
  for (let index = 0; index < cols * rows; index++) {
    const x = index % cols * (cellWidth + gap);
    const y = Math.floor(index / cols) * (cellHeight + gap);
    drawPhotoFrame(context, items[index]?.image, x, y, cellWidth, cellHeight, edge);
  }
}

let walnutTable;
let walnutLoading;

function loadWalnutTable() {
  if (walnutLoading) return walnutLoading;
  walnutLoading = loadPaperImage("dark-walnut-table.jpg").then(image => {
    walnutTable = image;
    if (get("paper").value === "walnut") updateProof();
  });
  return walnutLoading;
}

function drawPaperBackground(context, paper, w, h) {
  if (paper === "walnut" && walnutTable) {
    const cropW = Math.min(walnutTable.width, walnutTable.height * w / h);
    const cropH = cropW * h / w;
    context.drawImage(walnutTable, (walnutTable.width - cropW) / 2,
      (walnutTable.height - cropH) / 2, cropW, cropH, 0, 0, w, h);
    return;
  }
  const plainPapers = {ivory: "#eee2cc", ink: "#25211f", "vintage-red": "#641b25", walnut: "#35251d"};
  context.fillStyle = plainPapers[paper] ?? context.createPattern(paperTile(paper), "repeat");
  context.fillRect(0, 0, w, h);
}

function drawPrint(surface, items, cols, rows, paper, scale, placement = denimPlacement, edge) {
  if (paper === "denim") return drawDenimPrint(surface, items, cols, rows, scale, placement, edge);
  const framed = paper !== "plain";
  const centered = framed && cols * rows === 1;
  const strip = rows === 4;
  const cellWidth = centered ? 1360 : width;
  const cellHeight = centered ? 1700 : height;
  const margin = framed ? (strip ? 42 : 64) : 0;
  const gap = framed ? (strip ? 22 : 30) : 0;
  const gridWidth = cols * cellWidth + (cols - 1) * gap;
  const gridHeight = rows * cellHeight + (rows - 1) * gap;
  surface.width = centered ? 1500 : gridWidth + 2 * margin;
  surface.height = centered ? 1950 : gridHeight + 2 * margin + (framed ? 30 : 0);
  const context = surface.getContext("2d");
  if (framed) drawPaperBackground(context, paper, surface.width, surface.height);
  const actualScale = framed ? scale : 1;
  const left = (surface.width - gridWidth * actualScale) / 2;
  const top = centered ? (surface.height - gridHeight * actualScale) / 2 :
    margin + (gridHeight - gridHeight * actualScale) / 2;
  context.save();
  context.translate(left, top);
  context.scale(actualScale, actualScale);
  drawPrintFrames(context, items, cols, rows, cellWidth, cellHeight, gap, edge);
  context.restore();
  watermark(context, surface.width, surface.height, centered ? width : cellWidth);
}


function printSettings() {
  const [cols, rows] = format();
  return {
    cols, rows,
    paper: get("paper").value,
    scale: Number(get("scale").value) / 100,
    placement: {...denimPlacement},
    edge: photoBorder()
  };
}

function getSelectedPhotos() {
  return selected.map(id => photos.find(photo => photo.id === id));
}

function updateProof() {
  clearInterval(previewTimer);
  const motion = motionMode();
  const settings = printSettings();
  const {cols, rows, paper, scale, edge} = settings;
  const items = getSelectedPhotos();
  const needed = cols * rows;
  const complete = motion ? items.length >= 2 : items.length === needed;
  get("selection").textContent = motion ? `${items.length} selected · choose 2–4 frames` :
    `${items.length} / ${needed} selected`;
  get("export").textContent = motion ? "Download motion clip" : mobileDevice ? "Save to Photos" : "Download PNG";
  get("export").disabled = !complete || exporting;
  get("share").disabled = !complete || exporting;
  get("scale").disabled = paper === "plain";
  get("border-width").disabled = !edge;
  get("border-width-value").textContent = `${get("border-width").value || 4}%`;
  get("scale-value").textContent = paper === "plain" ? "100%" : `${Math.round(scale * 100)}%`;
  get("proof-empty").hidden = items.length > 0;
  proof.hidden = !items.length;
  const movable = paper === "denim" && items.length > 0;
  get("denim-position-controls").hidden = !movable;
  proof.classList.toggle("denim-movable", movable);
  proof.tabIndex = movable ? 0 : -1;
  if (movable) proof.setAttribute("aria-describedby", "denim-position-help");
  else proof.removeAttribute("aria-describedby");
  redrawDenimPreview = undefined;
  if (!items.length) return;
  if (paper === "denim") loadDenimCloth();
  if (paper === "walnut") loadWalnutTable();
  let frameIndex = 0;
  const redraw = () => drawPrint(proof, motion ? [items[frameIndex]] : items, cols, rows, paper, scale, denimPlacement, edge);
  if (movable) redrawDenimPreview = redraw;
  redraw();
  if (motion && items.length > 1 && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    previewTimer = setInterval(() => {
      frameIndex = (frameIndex + 1) % items.length;
      redraw();
    }, 750);
  }
}

function revealPrint() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  proof.classList.remove("print-reveal");
  void proof.offsetWidth;
  proof.classList.add("print-reveal");
}

function setDefaultScale() {
  const [cols, rows] = format();
  get("scale").value = cols * rows === 1 && get("paper").value !== "denim" ? "35" : "100";
}

get("layout").onchange = () => {
  selected = selected.slice(0, selectionLimit());
  setDefaultScale();
  updateGallery();
};
let previousPaper = get("paper").value;
get("paper").onchange = () => {
  const paper = get("paper").value;
  const [cols, rows] = format();
  if (cols * rows === 1) {
    if (paper === "denim" && get("scale").value === "35") get("scale").value = "100";
    if (previousPaper === "denim" && get("scale").value === "100") get("scale").value = "35";
  }
  previousPaper = paper;
  updateProof();
};
get("scale").oninput = updateProof;
get("photo-border").onchange = updateProof;
get("border-width").oninput = updateProof;

function png(surface) {
  return new Promise((resolve, reject) => {
    surface.toBlob(blob => blob ? resolve(blob) : reject(new Error("Could not encode the image.")), "image/png");
  });
}

function motionClip(items, settings) {
  const types = ["video/mp4", "video/webm;codecs=vp9", "video/webm"];
  const mimeType = types.find(type => globalThis.MediaRecorder?.isTypeSupported(type));
  if (!mimeType || !proof.captureStream) throw new Error("Motion export is unavailable in this browser.");
  const {paper, scale, placement, edge} = settings;
  const stills = items.map(photo => {
    const surface = canvas(1, 1);
    drawPrint(surface, [photo], 1, 1, paper, scale, placement, edge);
    return surface;
  });
  const first = stills[0];
  const ratio = Math.min(1, 1440 / first.height);
  const output = canvas(Math.round(first.width * ratio / 2) * 2, Math.round(first.height * ratio / 2) * 2);
  const context = output.getContext("2d");
  const draw = index => context.drawImage(stills[index], 0, 0, output.width, output.height);
  draw(0);
  const recordingStream = output.captureStream(24);
  return new Promise((resolve, reject) => {
    const chunks = [];
    let interval;
    let recorder;
    const cleanup = () => {
      clearInterval(interval);
      recordingStream.getTracks().forEach(track => track.stop());
    };
    try {
      recorder = new MediaRecorder(recordingStream, {mimeType, videoBitsPerSecond: 7000000});
      recorder.ondataavailable = event => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onerror = () => {
        cleanup();
        reject(new Error("Could not record the motion clip."));
      };
      recorder.onstop = () => {
        cleanup();
        if (chunks.length) resolve(new Blob(chunks, {type: mimeType.split(";")[0]}));
        else reject(new Error("The motion clip was empty."));
      };
      recorder.start();
      const started = performance.now();
      interval = setInterval(() => {
        const index = Math.floor((performance.now() - started) / 750);
        if (index >= stills.length * 2) {
          clearInterval(interval);
          recorder.stop();
        } else {
          draw(index % stills.length);
        }
      }, 1000 / 24);
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}

async function printExport() {
  const settings = printSettings();
  const items = getSelectedPhotos();
  const motion = motionMode();
  if (settings.paper === "denim") {
    await loadDenimCloth();
    if (!denimCloth) throw new Error("The denim texture did not load. Refresh the page and try again.");
  }
  if (settings.paper === "walnut") {
    await loadWalnutTable();
    if (!walnutTable) throw new Error("The walnut texture did not load. Refresh the page and try again.");
  }
  if (motion) return motionClip(items, settings);
  const output = canvas(1, 1);
  drawPrint(output, items, settings.cols, settings.rows, settings.paper, settings.scale, settings.placement, settings.edge);
  return png(output);
}

function exportFilename(blob) {
  const now = new Date();
  const date = [now.getMonth() + 1, now.getDate(), now.getFullYear()]
    .map(number => String(number).padStart(2, "0")).join("-");
  const extension = {"image/png": "png", "video/mp4": "mp4", "video/webm": "webm"}[blob.type];
  return `lenskey-${date}-${String(++exportNumber).padStart(2, "0")}.${extension}`;
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function exportNotice(message) {
  get("export-status").hidden = !message;
  get("export-status").textContent = message;
}

function canShareFile(file) {
  return Boolean(navigator.share && navigator.canShare?.({files: [file]}));
}

async function savePhoto(file) {
  if (canShareFile(file)) {
    try {
      await navigator.share({files: [file]});
      return "";
    } catch (error) {
      if (error.name === "AbortError") return "";
    }
  }
  const dialog = get("save-photo-dialog");
  if (photoSaveUrl) URL.revokeObjectURL(photoSaveUrl);
  photoSaveUrl = URL.createObjectURL(file);
  get("save-photo-image").src = photoSaveUrl;
  get("save-photo-file").onclick = () => download(file, file.name);
  if (!dialog.open) dialog.showModal();
  return "Touch and hold the image in the preview to save it.";
}

get("save-photo-dialog").addEventListener("close", () => {
  if (get("save-photo-dialog").open) return;
  if (photoSaveUrl) URL.revokeObjectURL(photoSaveUrl);
  photoSaveUrl = undefined;
  get("save-photo-image").removeAttribute("src");
  get("save-photo-file").onclick = null;
});

async function saveExport(build) {
  if (exporting) return;
  exporting = true;
  updateProof();
  exportNotice("Preparing your download…");
  try {
    const blob = await build();
    const filename = exportFilename(blob);
    if (mobileDevice && blob.type === "image/png") {
      exportNotice(await savePhoto(new File([blob], filename, {type: blob.type})));
    } else {
      download(blob, filename);
      exportNotice(`Download requested: ${filename}`);
    }
  } catch (error) {
    exportNotice(error.message || "Export failed. Please try again.");
  } finally {
    exporting = false;
    updateProof();
  }
}

async function openShare(build) {
  const request = ++shareRequest;
  shareFile = undefined;
  get("share-native").disabled = true;
  get("share-download").disabled = true;
  get("share-download").textContent = "Download file";
  get("share-status").textContent = "Preparing your file…";
  get("share-dialog").showModal();
  try {
    const blob = await build();
    if (request !== shareRequest || !get("share-dialog").open) return;
    shareFile = new File([blob], exportFilename(blob), {type: blob.type});
    const canShare = canShareFile(shareFile);
    const saveToPhotos = mobileDevice && shareFile.type === "image/png";
    get("share-download").textContent = saveToPhotos ? "Save to Photos" : "Download file";
    get("share-native").disabled = !canShare;
    get("share-download").disabled = false;
    get("share-status").textContent = canShare ? "Choose an app from your system share menu." :
      saveToPhotos ? "Open the image to save it to your photo library." :
        "System file sharing is unavailable in this browser. Download the file to share it.";
  } catch (error) {
    if (request === shareRequest) get("share-status").textContent = error.message || "Could not prepare the file.";
  }
}

get("share-dialog").addEventListener("close", () => {
  if (get("share-dialog").open) return;
  shareRequest++;
  shareFile = undefined;
});
get("share-native").onclick = async () => {
  if (!shareFile) return;
  try {
    await navigator.share({files: [shareFile]});
  } catch (error) {
    if (error.name !== "AbortError") get("share-status").textContent = "Could not open system share. You can download the file.";
  }
};
get("share-download").onclick = async () => {
  if (!shareFile) return;
  if (mobileDevice && shareFile.type === "image/png") {
    const file = shareFile;
    get("share-status").textContent = "Choose Save Image or Save to Photos if your device offers it.";
    await savePhoto(file);
  } else {
    download(shareFile, shareFile.name);
  }
};
get("export").onclick = () => saveExport(printExport);
get("share").onclick = () => openShare(printExport);

window.addEventListener("pagehide", () => stopCamera());
setDefaultScale();
updateProof();
toggleCameraControls();
