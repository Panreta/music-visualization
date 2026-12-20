(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const canvas = $('stage');
  const ctx = canvas.getContext('2d');
  const fileInput = $('fileInput');
  const playBtn = $('playBtn');
  const playIcon = $('playIcon');
  const seek = $('seek');
  const volume = $('volume');
  const curTime = $('curTime');
  const durTime = $('durTime');
  const trackName = $('trackName');
  const hint = $('hint');
  const dropOverlay = $('dropOverlay');
  const barsBtn = $('barsBtn');
  const sceneBtn = $('sceneBtn');
  const libBtn = $('libBtn');
  const fsBtn = $('fsBtn');
  const playModeBtn = $('playModeBtn');
  const listenModeBtn = $('listenModeBtn');
  const tabBtn = $('tabBtn');
  const micBtn = $('micBtn');
  const listenStatus = $('listenStatus');
  const listenDot = $('listenDot');
  const stopListenBtn = $('stopListenBtn');

  // ---------- Canvas sizing ----------
  let W = 0, H = 0;
  function resize() {
    // Capped at 1.5x: the art is soft, so this looks the same and draws far fewer pixels
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------- Audio ----------
  const audio = new Audio();
  audio.preload = 'auto';
  audio.volume = parseFloat(volume.value);

  let actx = null, analyser = null, freqData = null;
  let objectUrl = null;

  // The analyser is a side branch: the MP3 goes to the speakers and to the
  // analyser, while listened-to sound (tab, screen, microphone) goes only to
  // the analyser, so it is never played back a second time
  function initAudio() {
    if (actx) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    actx = new Ctx();
    const src = actx.createMediaElementSource(audio);
    analyser = actx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.85;
    src.connect(analyser);
    src.connect(actx.destination);
    freqData = new Uint8Array(analyser.frequencyBinCount);
    computeBinEdges();
  }

  // True while there is sound to follow: an MP3 playing, or a live input
  let listenStream = null, listenSource = null;
  const isLive = () => !!analyser && (listenStream ? true : !audio.paused);

  function isAudioFile(file) {
    return file && (file.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(file.name));
  }

  // Every file you load is saved to the library; the first one starts playing
  async function loadFiles(files) {
    const audioFiles = [...files].filter(isAudioFile);
    if (!audioFiles.length) {
      trackName.textContent = 'That file is not audio — try an MP3';
      return;
    }
    // Start playing right away (browsers only allow audio from a user action),
    // then save in the background
    playBlob(audioFiles[0], audioFiles[0].name, null);
    let firstId = null;
    for (const f of audioFiles) {
      const id = await librarySave(f);
      if (firstId === null) firstId = id;
    }
    if (firstId !== null) {
      currentSongId = firstId;
      await libraryMarkPlayed(firstId);
    }
    await renderLibrary();
    rememberDuration();
  }

  function playBlob(blob, name, id) {
    initAudio();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(blob);
    audio.src = objectUrl;
    currentSongId = id;
    trackName.textContent = name.replace(/\.[^.]+$/, '');
    playBtn.disabled = false;
    seek.disabled = false;
    hint.classList.add('gone');
    pickRandomScene();
    play();
  }

  async function play() {
    if (!audio.src) return;
    initAudio();
    if (actx.state === 'suspended') await actx.resume();
    try {
      await audio.play();
    } catch (err) {
      console.warn('Playback failed:', err);
    }
  }

  function togglePlay() {
    if (!audio.src) return;
    if (audio.paused) play();
    else audio.pause();
  }

  function fmt(t) {
    if (!isFinite(t)) return '0:00';
    const m = Math.floor(t / 60);
    const s = Math.floor(t % 60);
    return m + ':' + String(s).padStart(2, '0');
  }

  // One icon whose shape is redrawn, rather than two icons shown and hidden
  const PLAY_PATH = 'M8 5v14l11-7z';
  const PAUSE_PATH = 'M6 5h4v14H6zM14 5h4v14h-4z';
  let shownPlaying = false;
  function syncPlayIcon() {
    const playing = !audio.paused;
    playIcon.setAttribute('d', playing ? PAUSE_PATH : PLAY_PATH);
    shownPlaying = playing;
    playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    scheduleIdle();
  }

  audio.addEventListener('play', syncPlayIcon);
  audio.addEventListener('pause', syncPlayIcon);
  audio.addEventListener('ended', syncPlayIcon);
  audio.addEventListener('loadedmetadata', () => { durTime.textContent = fmt(audio.duration); });

  fileInput.addEventListener('change', () => {
    loadFiles(fileInput.files);
    fileInput.value = '';
  });
  playBtn.addEventListener('click', (e) => { togglePlay(); e.currentTarget.blur(); });
  volume.addEventListener('input', () => { audio.volume = parseFloat(volume.value); });

  let seeking = false;
  seek.addEventListener('pointerdown', () => { seeking = true; });
  seek.addEventListener('input', () => {
    if (isFinite(audio.duration)) curTime.textContent = fmt((seek.value / 1000) * audio.duration);
  });
  seek.addEventListener('change', () => {
    if (isFinite(audio.duration)) audio.currentTime = (seek.value / 1000) * audio.duration;
    seeking = false;
  });

  // Drag & drop anywhere
  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; dropOverlay.classList.add('show'); });
  window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; dropOverlay.classList.remove('show'); } });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    dropOverlay.classList.remove('show');
    if (!e.dataTransfer.files.length) return;
    // Dropping a song is a clear sign you want to play it
    if (mode !== 'play') setMode('play');
    loadFiles(e.dataTransfer.files);
  });

  // ---------- Play / Listen mode ----------
  // Play mode plays your own MP3s. Listen mode plays nothing itself: it
  // follows sound from somewhere else, either a shared browser tab or screen
  // (Spotify's web player, YouTube, or on Windows the whole computer) or the
  // microphone. The sound is only measured, never recorded or saved.
  let mode = 'play';
  function setMode(m) {
    mode = m;
    document.body.classList.toggle('listen-mode', m === 'listen');
    playModeBtn.classList.toggle('active', m === 'play');
    listenModeBtn.classList.toggle('active', m === 'listen');
    playModeBtn.setAttribute('aria-pressed', String(m === 'play'));
    listenModeBtn.setAttribute('aria-pressed', String(m === 'listen'));
    if (m === 'listen') {
      audio.pause();
      setLibraryOpen(false);
    } else {
      stopListening();
    }
    try { localStorage.setItem('mode', m); } catch {}
  }
  playModeBtn.addEventListener('click', (e) => { setMode('play'); e.currentTarget.blur(); });
  listenModeBtn.addEventListener('click', (e) => { setMode('listen'); e.currentTarget.blur(); });

  // Sharing a screen needs getDisplayMedia, which phones do not have
  if (!navigator.mediaDevices?.getDisplayMedia) tabBtn.hidden = true;
  if (!navigator.mediaDevices?.getUserMedia) micBtn.hidden = true;

  function setListenStatus(text, on) {
    listenStatus.textContent = text;
    listenDot.classList.toggle('on', on);
    stopListenBtn.hidden = !on;
  }

  function stopListening() {
    if (listenSource) listenSource.disconnect();
    if (listenStream) listenStream.getTracks().forEach((t) => t.stop());
    listenSource = listenStream = null;
    setListenStatus('Not listening', false);
    scheduleIdle();
  }

  // Raw sound is wanted: the browser's call-quality filters would flatten the music
  const RAW = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

  async function startListening(kind) {
    initAudio();
    if (actx.state === 'suspended') await actx.resume();
    let stream;
    try {
      stream = kind === 'tab'
        // Chrome only shares audio together with video, so ask for a tiny, slow video
        ? await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: 1, width: 320 }, audio: RAW,
          systemAudio: 'include', selfBrowserSurface: 'exclude',
        })
        : await navigator.mediaDevices.getUserMedia({ audio: RAW });
    } catch (err) {
      // Cancelling the picker lands here too; just leave things as they were
      if (err.name !== 'NotAllowedError' && err.name !== 'AbortError') console.warn('Listening failed:', err);
      if (!listenStream) setListenStatus(err.name === 'NotAllowedError' && kind === 'mic'
        ? 'Microphone blocked — allow it in the address bar' : 'Not listening', false);
      return;
    }
    const track = stream.getAudioTracks()[0];
    if (!track) {
      stream.getTracks().forEach((t) => t.stop());
      setListenStatus('No sound was shared — pick a tab and turn on "Share tab audio"', false);
      return;
    }
    stopListening();
    listenStream = stream;
    listenSource = actx.createMediaStreamSource(new MediaStream([track]));
    listenSource.connect(analyser);
    // Stopping from the browser's own "Stop sharing" bar ends the track
    track.addEventListener('ended', () => { if (listenStream === stream) stopListening(); });
    setListenStatus(kind === 'mic' ? 'Listening to the microphone' : 'Listening to the shared tab or screen', true);
    hint.classList.add('gone');
    scheduleIdle();
  }
  tabBtn.addEventListener('click', (e) => { startListening('tab'); e.currentTarget.blur(); });
  micBtn.addEventListener('click', (e) => { startListening('mic'); e.currentTarget.blur(); });
  stopListenBtn.addEventListener('click', (e) => { stopListening(); e.currentTarget.blur(); });

  // ---------- Song library ----------
  // Songs are kept in IndexedDB, so they stay in this browser across visits.
  // Nothing is uploaded anywhere; each browser has its own library.
  const library = $('library');
  const libList = $('libList');
  const libCount = $('libCount');
  const libEmpty = $('libEmpty');
  let currentSongId = null;
  let songs = [];   // metadata only, oldest first; the audio stays in the database

  const dbReady = new Promise((resolve) => {
    try {
      const req = indexedDB.open('music-visualizer', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('songs', { keyPath: 'id', autoIncrement: true });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  // Ask the browser not to clear the library when space runs low
  navigator.storage?.persist?.().catch(() => {});

  function dbRun(mode, fn) {
    return dbReady.then((db) => new Promise((resolve, reject) => {
      if (!db) return resolve(null);
      const tx = db.transaction('songs', mode);
      const req = fn(tx.objectStore('songs'));
      tx.oncomplete = () => resolve(req && req.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    })).catch((err) => { console.warn('Library error:', err); return null; });
  }

  async function refreshSongs() {
    const all = (await dbRun('readonly', (s) => s.getAll())) || [];
    // Keep only metadata in memory
    songs = all.map(({ blob, ...meta }) => meta);
  }

  // Save a file unless the same one (name and size) is already there
  async function librarySave(file) {
    await refreshSongs();
    const dup = songs.find((s) => s.name === file.name && s.size === file.size);
    if (dup) return dup.id;
    return dbRun('readwrite', (s) => s.add({
      name: file.name, size: file.size, blob: file, added: Date.now(), plays: 0, lastPlayed: 0, duration: 0,
    }));
  }

  async function libraryUpdate(id, fn) {
    await dbRun('readwrite', (s) => {
      const req = s.get(id);
      req.onsuccess = () => { if (req.result) { fn(req.result); s.put(req.result); } };
      return req;
    });
  }
  function libraryMarkPlayed(id) {
    return libraryUpdate(id, (r) => { r.plays++; r.lastPlayed = Date.now(); });
  }

  async function playSong(id) {
    const rec = await dbRun('readonly', (s) => s.get(id));
    if (!rec) return;
    playBlob(rec.blob, rec.name, id);
    await libraryMarkPlayed(id);
    renderLibrary();
  }

  async function deleteSong(id) {
    await dbRun('readwrite', (s) => s.delete(id));
    renderLibrary();
  }

  function playNextSong() {
    const i = songs.findIndex((s) => s.id === currentSongId);
    if (i >= 0 && i + 1 < songs.length) playSong(songs[i + 1].id);
  }

  // Remember each song's length once it is known, for the list
  function rememberDuration() {
    const id = currentSongId, d = audio.duration;
    const s = songs.find((x) => x.id === id);
    if (s && isFinite(d) && !s.duration) {
      s.duration = d;
      libraryUpdate(id, (r) => { r.duration = d; });
      renderLibrary(false);
    }
  }
  audio.addEventListener('loadedmetadata', rememberDuration);
  // When a song ends, go on to the next one in the library
  audio.addEventListener('ended', playNextSong);

  async function renderLibrary(reload = true) {
    if (reload) await refreshSongs();
    libCount.textContent = songs.length === 1 ? '1 song' : `${songs.length} songs`;
    libEmpty.hidden = songs.length > 0;
    libList.replaceChildren(...songs.map((s) => {
      const li = document.createElement('li');
      li.className = 'lib-item' + (s.id === currentSongId ? ' current' : '');
      const play = document.createElement('button');
      play.className = 'lib-play';
      play.title = 'Play';
      const name = document.createElement('span');
      name.className = 'lib-name';
      name.textContent = s.name.replace(/\.[^.]+$/, '');
      const meta = document.createElement('span');
      meta.className = 'lib-meta';
      meta.textContent = [s.duration ? fmt(s.duration) : '', s.plays === 1 ? '1 play' : `${s.plays} plays`]
        .filter(Boolean).join(' · ');
      play.append(name, meta);
      play.addEventListener('click', () => { playSong(s.id); play.blur(); });
      const del = document.createElement('button');
      del.className = 'lib-del';
      del.title = 'Remove from library';
      del.setAttribute('aria-label', `Remove ${name.textContent} from library`);
      del.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z"/></svg>';
      del.addEventListener('click', () => {
        if (confirm(`Remove "${name.textContent}" from the library?`)) deleteSong(s.id);
      });
      li.append(play, del);
      return li;
    }));
  }

  function setLibraryOpen(open) {
    library.hidden = !open;
    libBtn.classList.toggle('active', open);
    libBtn.setAttribute('aria-pressed', String(open));
  }
  libBtn.addEventListener('click', (e) => { setLibraryOpen(library.hidden); e.currentTarget.blur(); });
  renderLibrary();

  // ---------- Bars toggle ----------
  let showBars = true;
  function setBars(on) {
    showBars = on;
    barsBtn.classList.toggle('active', on);
    barsBtn.setAttribute('aria-pressed', String(on));
  }
  barsBtn.addEventListener('click', (e) => { setBars(!showBars); e.currentTarget.blur(); });

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (e.code === 'Space') { e.preventDefault(); if (mode === 'play') togglePlay(); }
    else if (e.key === 'b' || e.key === 'B') setBars(!showBars);
    else if (e.key === 'l' || e.key === 'L') setLibraryOpen(library.hidden);
    else if (e.key === 's' || e.key === 'S') nextScene();
    else if (e.key === 'm' || e.key === 'M') refreshModel();
    else if (e.key === 'p' || e.key === 'P') setTuneOpen(!tuneOpen);
    else if (e.key === 'f' || e.key === 'F') toggleFullscreen();
  });

  // ---------- Full screen ----------
  // Macs have the green window button, but Windows browsers have no visible
  // full-screen control (only F11), so the page offers its own button.
  // Older Safari only has the webkit-prefixed version of the API.
  const root = document.documentElement;
  const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement;
  const canFullscreen = !!(root.requestFullscreen || root.webkitRequestFullscreen);
  fsBtn.hidden = !canFullscreen;   // e.g. iPhone Safari cannot do it
  function toggleFullscreen() {
    try {
      const p = fsElement()
        ? (document.exitFullscreen || document.webkitExitFullscreen).call(document)
        : (root.requestFullscreen || root.webkitRequestFullscreen).call(root, { navigationUI: 'hide' });
      p?.catch?.((err) => console.warn('Full screen failed:', err));
    } catch (err) {
      console.warn('Full screen failed:', err);
    }
  }
  function syncFullscreen() {
    const on = !!fsElement();
    $('fsIcon').setAttribute('d', on
      ? 'M7 10H5V8h2V5h2v5zm8-5h2v3h2v2h-4zM5 14h4v5H7v-3H5zm10 0h4v2h-2v3h-2z'
      : 'M5 5h5v2H7v3H5zm9 0h5v5h-2V7h-3zM5 14h2v3h3v2H5zm12 0h2v5h-5v-2h3z');
    fsBtn.setAttribute('aria-label', on ? 'Exit full screen' : 'Enter full screen');
    fsBtn.title = on ? 'Exit full screen (F)' : 'Full screen (F)';
    // Some browsers skip the resize event on the switch, so size the canvas here too
    window.dispatchEvent(new Event('resize'));
  }
  document.addEventListener('fullscreenchange', syncFullscreen);
  document.addEventListener('webkitfullscreenchange', syncFullscreen);
  fsBtn.addEventListener('click', (e) => { toggleFullscreen(); e.currentTarget.blur(); });

  // Hide the controls while music plays and the mouse is still
  let idleTimer = null;
  function scheduleIdle() {
    document.body.classList.remove('idle');
    clearTimeout(idleTimer);
    if (isLive()) idleTimer = setTimeout(() => document.body.classList.add('idle'), 3000);
  }
  window.addEventListener('pointermove', scheduleIdle);

  // ---------- Analysis ----------
  // Everything is smoothed heavily so the picture drifts rather than flickers.
  const BARS = 48;                        // per side; bars are mirrored from the centre
  const bars = new Float32Array(BARS);    // 0..1
  const binEdges = new Int32Array(BARS + 1);

  function computeBinEdges() {
    // Log-spaced bands from 40 Hz to 14 kHz
    const bins = analyser ? analyser.frequencyBinCount : 1024;
    const nyquist = (actx ? actx.sampleRate : 44100) / 2;
    const minF = 40, maxF = 14000;
    for (let i = 0; i <= BARS; i++) {
      const f = minF * Math.pow(maxF / minF, i / BARS);
      binEdges[i] = Math.min(bins - 1, Math.max(1, Math.round((f / nyquist) * bins)));
    }
  }
  computeBinEdges();

  function bandEnergy(loHz, hiHz) {
    const nyquist = actx.sampleRate / 2;
    const n = freqData.length;
    const lo = Math.max(1, Math.floor((loHz / nyquist) * n));
    const hi = Math.min(n - 1, Math.ceil((hiHz / nyquist) * n));
    let sum = 0;
    for (let i = lo; i <= hi; i++) sum += freqData[i];
    return sum / ((hi - lo + 1) * 255);
  }

  // `mood` follows the music slowly; it is what drives the screen colour
  const mood = { bass: 0, mid: 0, treble: 0, level: 0 };
  let bassAvg = 0;
  let lastBeat = 0;
  let swell = 0;      // gentle brightness lift on strong beats
  let hue = 220;      // starts in calm blue/indigo
  let tone = 0.3;     // 0 = deep/bassy, 1 = bright/airy

  const follow = (cur, target, up, down, dt) => cur + (target - cur) * (1 - Math.exp(-(target > cur ? up : down) * dt));

  function analyse(t, dt) {
    const live = isLive();
    if (live) analyser.getByteFrequencyData(freqData);

    for (let i = 0; i < BARS; i++) {
      let target;
      if (live) {
        const lo = binEdges[i];
        const hi = Math.max(binEdges[i + 1], lo + 1);
        let sum = 0;
        for (let b = lo; b < hi; b++) sum += freqData[b];
        target = (sum / (hi - lo)) / 255;
        target = Math.min(1, target * (0.9 + 0.6 * (i / BARS)));
        target *= target;
      } else {
        target = 0.03 + 0.025 * Math.sin(t * 0.6 + i * 0.18);
      }
      bars[i] = follow(bars[i], target, 9, 2.5, dt);
    }

    const b = live ? bandEnergy(30, 200) : 0;
    const m = live ? bandEnergy(200, 2000) : 0;
    const tr = live ? bandEnergy(2000, 10000) : 0;
    mood.bass = follow(mood.bass, b, 3, 0.8, dt);
    mood.mid = follow(mood.mid, m, 1.5, 0.5, dt);
    mood.treble = follow(mood.treble, tr, 1.5, 0.5, dt);
    mood.level = mood.bass * 0.5 + mood.mid * 0.35 + mood.treble * 0.15;

    bassAvg = follow(bassAvg, b, 0.6, 0.6, dt);
    if (live && b > 0.2 && b > bassAvg * 1.15 && t - lastBeat > 0.35) {
      lastBeat = t;
      swell = Math.min(1, swell + 0.5);
      if (scene === 'glass') {
        sparkleEdges(10 + Math.round(mood.level * 20));
        spawnWave();
        spawnPulse();
        spawnPulse();
      } else if (scene === 'flow') {
        const sign = Math.random() < 0.5 ? -1 : 1;
        addVortex(W * (0.15 + Math.random() * 0.7), H * (0.15 + Math.random() * 0.7),
          sign * (1.5 + mood.level * 2.5), 120 + Math.random() * 120);
        arrowFlash = 1;
      } else if (scene === 'dust') {
        flashFireflies(0.35 + mood.level * 0.3);
        if (Math.random() < 0.5) spawnShootingStar();
      } else if (scene === 'brownian') {
        brownKick = 1;   // temperature spike
      } else if (scene === 'attractor') {
        beatAttractor(t);
      } else if (scene === 'lsys') {
        beatLSystem();
      } else if (t - lifeLastSeed > 1.5) {
        beatLife();
      }
    }
    swell = Math.max(0, swell - dt * 0.9);

    // Bright, treble-heavy sound pulls the colour one way, deep bassy sound the other
    const tilt = live ? tr / (b + tr + 0.01) : 0.3;
    tone = follow(tone, tilt, 0.6, 0.6, dt);

    // Slow colour drift; fuller music turns the wheel faster
    hue += dt * (2 + mood.level * 25);
  }

  // ---------- Colour field ----------
  // The whole screen is one colour wash: the music sets its hue, saturation
  // and brightness. A slight top-to-bottom shade keeps it from looking flat.
  function drawField() {
    const h = hue + tone * 140;
    const sat = 40 + mood.level * 30;
    const light = 8 + mood.level * 30 + swell * 5;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, `hsl(${h - 8}, ${sat}%, ${light + 3}%)`);
    g.addColorStop(1, `hsl(${h + 12}, ${sat}%, ${Math.max(4, light - 6)}%)`);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // Fine film grain breaks up gradient banding and adds texture. It is a
  // static CSS layer, so it costs nothing per frame.
  (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const img = g.createImageData(128, 128);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    $('grain').style.backgroundImage = `url(${c.toDataURL()})`;
  })();

  // ---------- Geometry: stained-glass Voronoi ----------
  // Hundreds of seeds on a jittered grid drift slowly; every frame the screen
  // is split into the cells closest to each seed and filled like stained glass.
  // Seeds near the centre listen to the bass, seeds near the edges to the
  // treble. Beats send waves of light through the glass, clicks do too, and
  // random lead lines light up with the music.
  const sites = [];
  const edgeGlow = new Map();   // key for a pair of neighbouring seeds -> glow 0..1
  const waves = [];             // expanding light waves sent out on beats
  let cells = [];
  let gridCols = 0, gridRows = 0, cellSize = 0;

  function layoutSites() {
    sites.length = 0;
    edgeGlow.clear();
    cellSize = Math.max(55, Math.sqrt((W * H) / 280));
    gridCols = Math.ceil(W / cellSize) + 1;
    gridRows = Math.ceil(H / cellSize) + 1;
    const half = Math.hypot(W, H) / 2;
    for (let r = 0; r < gridRows; r++) {
      for (let c = 0; c < gridCols; c++) {
        const hx = (c - 0.3 + Math.random() * 0.6) * cellSize;
        const hy = (r - 0.3 + Math.random() * 0.6) * cellSize;
        sites.push({
          hx, hy,
          sx: 0.08 + Math.random() * 0.1,
          sy: 0.08 + Math.random() * 0.1,
          ph: Math.random() * Math.PI * 2,
          // Neighbouring cells get similar colours, so hues sweep across the glass
          hueOff: Math.sin(hx * 0.004 + 1.3) * 35 + Math.cos(hy * 0.005) * 30 + (Math.random() - 0.5) * 18,
          band: Math.min(1, Math.hypot(hx - W / 2, hy - H / 2) / half),
          energy: 0, light: 0,
          ox: 0, oy: 0, vx: 0, vy: 0,
          x: hx, y: hy,
        });
      }
    }
  }
  window.addEventListener('resize', layoutSites);
  layoutSites();

  const pairKey = (i, j) => (i < j ? i * 8192 + j : j * 8192 + i);

  // Sutherland–Hodgman clip of a polygon against the half-plane nx*x + ny*y <= c.
  // Every vertex carries `e`, the neighbour that made its outgoing edge (-1 = screen border).
  function clipPoly(poly, nx, ny, c, label) {
    const out = [];
    const n = poly.length;
    for (let k = 0; k < n; k++) {
      const a = poly[k], b = poly[(k + 1) % n];
      const da = nx * a.x + ny * a.y - c;
      const db = nx * b.x + ny * b.y - c;
      if (da <= 0) out.push(a);
      if ((da <= 0) !== (db <= 0)) {
        const t = da / (da - db);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, e: da <= 0 ? label : a.e });
      }
    }
    return out;
  }

  // Seeds never stray more than about a grid cell from home, so only seeds
  // within two grid cells can share a wall; that keeps this fast with hundreds of cells.
  function computeCells() {
    const m = 4;
    cells = sites.map((s, i) => {
      const r0 = (i / gridCols) | 0, c0 = i % gridCols;
      let poly = [
        { x: -m, y: -m, e: -1 }, { x: W + m, y: -m, e: -1 },
        { x: W + m, y: H + m, e: -1 }, { x: -m, y: H + m, e: -1 },
      ];
      for (let r = Math.max(0, r0 - 2); r <= Math.min(gridRows - 1, r0 + 2) && poly.length; r++) {
        for (let c = Math.max(0, c0 - 2); c <= Math.min(gridCols - 1, c0 + 2) && poly.length; c++) {
          const j = r * gridCols + c;
          if (j === i) continue;
          const o = sites[j];
          const nx = o.x - s.x, ny = o.y - s.y;
          poly = clipPoly(poly, nx, ny, nx * (s.x + o.x) / 2 + ny * (s.y + o.y) / 2, j);
        }
      }
      return poly;
    });
  }

  function glowEdge(i, j, v) {
    const key = pairKey(i, j);
    if (v > (edgeGlow.get(key) || 0)) edgeGlow.set(key, v);
  }

  // Light a random wall of cell `i`
  function lightRandomEdge(i, v = 1) {
    const cell = cells[i];
    if (!cell || !cell.length) return;
    const j = cell[(Math.random() * cell.length) | 0].e;
    if (j >= 0) glowEdge(i, j, v);
  }

  function sparkleEdges(n) {
    for (let k = 0; k < n && sites.length; k++) lightRandomEdge((Math.random() * sites.length) | 0);
  }

  function spawnWave() {
    waves.push({
      x: W * (0.25 + Math.random() * 0.5),
      y: H * (0.25 + Math.random() * 0.5),
      r: 0,
      strength: 0.5 + mood.level * 0.5,
    });
  }

  // How brightly a moving wavefront lights a point: a soft band around the ring
  function frontBump(px, py, x, y, radius, width) {
    const d = Math.abs(Math.hypot(px - x, py - y) - radius);
    return d < width ? 1 - d / width : 0;
  }

  function updateAndDrawVoronoi(t, dt) {
    const live = isLive();
    const h = hue + tone * 140;
    const maxDrift = cellSize * 0.5;
    const diag = Math.hypot(W, H);

    for (let i = waves.length - 1; i >= 0; i--) {
      waves[i].r += dt * 380;
      if (waves[i].r > diag) waves.splice(i, 1);
    }

    // Move seeds and work out how lit each cell is
    for (const s of sites) {
      s.vx *= Math.exp(-1.5 * dt); s.vy *= Math.exp(-1.5 * dt);
      s.ox = Math.max(-maxDrift, Math.min(maxDrift, (s.ox + s.vx * dt) * Math.exp(-0.6 * dt)));
      s.oy = Math.max(-maxDrift, Math.min(maxDrift, (s.oy + s.vy * dt) * Math.exp(-0.6 * dt)));
      const wander = cellSize * (0.22 + mood.level * 0.2);
      s.x = s.hx + Math.sin(t * s.sx + s.ph) * wander + s.ox;
      s.y = s.hy + Math.cos(t * s.sy + s.ph * 1.7) * wander + s.oy;
      s.energy = follow(s.energy, bars[Math.min(BARS - 1, (s.band * BARS) | 0)], 5, 1.5, dt);

      let lit = 0;
      for (const w of waves) lit = Math.max(lit, frontBump(s.x, s.y, w.x, w.y, w.r, 90) * w.strength * (1 - w.r / diag));
      for (const r of ripples) if (r.p > 0) lit = Math.max(lit, frontBump(s.x, s.y, r.x, r.y, r.radius, 50) * (1 - r.p));
      const twinkle = 0.5 + 0.5 * Math.sin(t * 0.7 + s.ph * 5);
      s.light = follow(s.light, Math.min(1, s.energy * 1.4 + lit + twinkle * 0.08), 10, 2, dt);
    }
    computeCells();

    // Random lead lines light up; the louder a cell's band, the more often
    for (let i = 0; i < sites.length; i++) {
      const rate = live ? sites[i].energy * 1.2 + mood.level * 0.4 : 0.03;
      if (Math.random() < rate * dt) lightRandomEdge(i, live ? 0.6 + Math.min(0.4, sites[i].energy) : 0.5);
    }

    // Glass: every cell filled with its own colour, brighter when lit
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      if (cell.length < 3) continue;
      const s = sites[i];
      const L = s.light;
      ctx.fillStyle = `hsla(${h + s.hueOff}, ${50 + L * 30}%, ${16 + L * 38}%, ${0.5 + L * 0.35})`;
      ctx.beginPath();
      ctx.moveTo(cell[0].x, cell[0].y);
      for (let k = 1; k < cell.length; k++) ctx.lineTo(cell[k].x, cell[k].y);
      ctx.closePath();
      ctx.fill();
    }

    // Lead lines between the panes, each shared wall drawn once
    const lit = [];
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = `hsla(${h}, 35%, 5%, 0.75)`;
    ctx.beginPath();
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      for (let k = 0; k < cell.length; k++) {
        const j = cell[k].e;
        if (j < 0 || j < i) continue;
        const a = cell[k], b = cell[(k + 1) % cell.length];
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);

        // Click ripples light the walls they cross
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        for (const r of ripples) {
          if (r.p > 0 && frontBump(mx, my, r.x, r.y, r.radius, 14) > 0) glowEdge(i, j, 1 - r.p);
        }
        const g = edgeGlow.get(pairKey(i, j));
        if (g > 0.01) lit.push(a, b, g, sites[i].hueOff);
      }
    }
    ctx.stroke();

    // Lit walls glow, then fade out over about a second. The glow is a wide
    // faint stroke under a thin bright one: shadowBlur looked similar but was far too slow.
    ctx.globalCompositeOperation = 'lighter';
    for (let n = 0; n < lit.length; n += 4) {
      const a = lit[n], b = lit[n + 1], g = lit[n + 2];
      const edgeHue = h + lit[n + 3] + 50;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineWidth = 3 + g * 7;
      ctx.strokeStyle = `hsla(${edgeHue}, 100%, 70%, ${g * 0.22})`;
      ctx.stroke();
      ctx.lineWidth = 1.2 + g * 1.3;
      ctx.strokeStyle = `hsla(${edgeHue}, 95%, 85%, ${g})`;
      ctx.stroke();
    }

    for (const [key, g] of edgeGlow) {
      const next = g - dt * 0.9;
      if (next <= 0.01) edgeGlow.delete(key); else edgeGlow.set(key, next);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---------- Geometry: Bézier silk ----------
  // Four ribbons cross the screen in different directions. Each is a bundle
  // of cubic Bézier strands whose ends are swapped, so the strands twist
  // through each other like string art. Each ribbon follows one part of the
  // spectrum; light pulses travel along the strands with the music.
  const STRANDS = 40;
  const GROUPS = 6;   // strands are batched into a few paths for speed
  const ribbons = [
    { a: [-0.05, 0.15], b: [1.05, 0.8],  band: [0, 0.2],   hueOff: 0,   ph: 0.0, energy: 0 },
    { a: [-0.05, 0.9],  b: [1.05, 0.2],  band: [0.2, 0.45], hueOff: 45,  ph: 1.3, energy: 0 },
    { a: [0.2, -0.05],  b: [0.85, 1.05], band: [0.45, 0.7], hueOff: -40, ph: 2.6, energy: 0 },
    { a: [-0.05, 0.5],  b: [1.05, 0.45], band: [0.7, 1],   hueOff: 90,  ph: 3.9, energy: 0 },
  ];
  const pulses = [];

  function strandPoints(rb, s, t) {
    const k = s / (STRANDS - 1) - 0.5;        // -0.5..0.5 across the ribbon
    const ax = rb.a[0] * W, ay = rb.a[1] * H, bx = rb.b[0] * W, by = rb.b[1] * H;
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const px = -(by - ay) / len, py = (bx - ax) / len;   // unit perpendicular
    const spread = len * 0.12;
    const bend = len * (0.12 + rb.energy * 0.22);
    const twist = 2.5 + rb.energy * 3;
    const o1 = bend * Math.sin(t * 0.2 + rb.ph + k * twist);
    const o2 = bend * Math.cos(t * 0.16 + rb.ph * 1.3 - k * twist);
    return [
      ax + px * k * spread, ay + py * k * spread,
      ax + (bx - ax) * 0.33 + px * o1, ay + (by - ay) * 0.33 + py * o1,
      ax + (bx - ax) * 0.67 + px * o2, ay + (by - ay) * 0.67 + py * o2,
      bx - px * k * spread, by - py * k * spread,     // ends swapped: strands cross
    ];
  }

  function bezierAt(p, u) {
    const v = 1 - u;
    const a = v * v * v, b = 3 * v * v * u, c = 3 * v * u * u, d = u * u * u;
    return [a * p[0] + b * p[2] + c * p[4] + d * p[6], a * p[1] + b * p[3] + c * p[5] + d * p[7]];
  }

  function spawnPulse(r) {
    pulses.push({
      r: r ?? (Math.random() * ribbons.length) | 0,
      s: (Math.random() * STRANDS) | 0,
      u: 0,
      speed: 0.2 + Math.random() * 0.2,
    });
  }

  function updateAndDrawRibbons(t, dt) {
    const live = isLive();
    const h = hue + tone * 140;
    // Plain blending for the strands: additive blending doubled their cost
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'butt';
    ctx.lineWidth = 0.9;

    for (let r = 0; r < ribbons.length; r++) {
      const rb = ribbons[r];
      const lo = Math.floor(rb.band[0] * BARS), hi = Math.max(lo + 1, Math.floor(rb.band[1] * BARS));
      let sum = 0;
      for (let i = lo; i < hi; i++) sum += bars[i];
      rb.energy = follow(rb.energy, sum / (hi - lo), 3, 0.8, dt);
      if (live && Math.random() < (rb.energy * 3 + mood.level) * dt) spawnPulse(r);

      for (let g = 0; g < GROUPS; g++) {
        const edge = g / (GROUPS - 1);   // 0 = middle strands, 1 = outer strands
        ctx.strokeStyle = `hsla(${h + rb.hueOff + g * 8}, 85%, 82%, ${(0.09 + rb.energy * 0.4) * (1 - edge * 0.55)})`;
        ctx.beginPath();
        for (let s = 0; s < STRANDS; s++) {
          const k = Math.abs(s / (STRANDS - 1) - 0.5) * 2;
          if (Math.min(GROUPS - 1, (k * GROUPS) | 0) !== g) continue;
          const p = strandPoints(rb, s, t);
          ctx.moveTo(p[0], p[1]);
          ctx.bezierCurveTo(p[2], p[3], p[4], p[5], p[6], p[7]);
        }
        ctx.stroke();
      }
    }

    // Light pulses: a glowing head with a short fading tail
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = pulses.length - 1; i >= 0; i--) {
      const pl = pulses[i];
      pl.u += pl.speed * dt;
      if (pl.u > 1.05) { pulses.splice(i, 1); continue; }
      const rb = ribbons[pl.r];
      const p = strandPoints(rb, pl.s, t);
      const ph = h + rb.hueOff + 40;
      ctx.beginPath();
      for (let n = 0; n <= 12; n++) {
        const [x, y] = bezierAt(p, Math.max(0, pl.u - n * 0.005));
        if (n === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.lineWidth = 8;
      ctx.strokeStyle = `hsla(${ph}, 100%, 70%, 0.2)`;
      ctx.stroke();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = `hsla(${ph}, 100%, 85%, 0.85)`;
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---------- Scene: vector field ----------
  // A smooth, slowly changing vector field covers the screen. A grid of arrows
  // shows its direction, and thousands of particles stream along it, leaving
  // fading trails that draw the flow lines. Beats drop swirling vortices into
  // the field, clicks do too, and louder music makes everything flow faster.
  const FLOW_PARTICLES = 1600;
  const FLOW_GROUPS = 6;            // particles are batched by colour group for speed
  const ARROW_STEP = 48;
  const trail = document.createElement('canvas');   // persistent layer for the trails
  const tctx = trail.getContext('2d');
  const flowParts = [];
  const vortices = [];
  let arrowFlash = 0;

  function resizeTrail() {
    trail.width = Math.max(1, Math.round(W));   // trails are soft, so CSS-pixel resolution is plenty
    trail.height = Math.max(1, Math.round(H));
  }
  window.addEventListener('resize', resizeTrail);
  resizeTrail();

  function resetFlowParticle(p) {
    p.x = Math.random() * W;
    p.y = Math.random() * H;
    p.age = 0;
    p.life = 2 + Math.random() * 4;
  }
  for (let i = 0; i < FLOW_PARTICLES; i++) {
    const p = { g: i % FLOW_GROUPS, x: 0, y: 0, age: 0, life: 0 };
    resetFlowParticle(p);
    p.age = Math.random() * p.life;
    flowParts.push(p);
  }

  function addVortex(x, y, strength, radius) {
    vortices.push({ x, y, s: strength, r: radius, life: 1 });
    if (vortices.length > 12) vortices.shift();
  }

  // Direction of the field at (x, y): layered waves that slowly evolve,
  // bent by the bass, plus the swirl of every vortex
  function fieldVec(x, y, t) {
    const k = 0.0021;
    const a = Math.sin(x * k + t * 0.11) * 1.8
      + Math.cos(y * k * 1.3 - t * 0.09) * 1.6
      + Math.sin((x + y) * k * 0.7 + t * 0.05 + mood.bass * 1.5) * 1.2;
    let vx = Math.cos(a), vy = Math.sin(a);
    for (const v of vortices) {
      const dx = x - v.x, dy = y - v.y;
      const d2 = dx * dx + dy * dy + 1;
      const f = (v.s * v.life * v.r * v.r) / (d2 + v.r * v.r);
      const d = Math.sqrt(d2);
      vx += (-dy / d) * f + (dx / d) * f * 0.15;   // mostly swirl, a little outward push
      vy += (dx / d) * f + (dy / d) * f * 0.15;
    }
    return [vx, vy];
  }

  function updateAndDrawFlow(t, dt) {
    const live = isLive();
    const h = hue + tone * 140;

    for (let i = vortices.length - 1; i >= 0; i--) {
      vortices[i].life -= dt / 3.5;
      if (vortices[i].life <= 0) vortices.splice(i, 1);
    }
    arrowFlash = Math.max(0, arrowFlash - dt * 1.5);

    // Each colour group follows a slice of the spectrum
    const groupEnergy = [];
    for (let g = 0; g < FLOW_GROUPS; g++) {
      const lo = Math.floor((g / FLOW_GROUPS) * BARS), hi = Math.floor(((g + 1) / FLOW_GROUPS) * BARS);
      let sum = 0;
      for (let i = lo; i < hi; i++) sum += bars[i];
      groupEnergy.push(live ? sum / (hi - lo) : 0.05);
    }

    // Fade old trails, then draw this frame's particle steps on top
    tctx.globalCompositeOperation = 'destination-out';
    tctx.fillStyle = `rgba(0, 0, 0, ${Math.min(1, 0.07 * dt * 60)})`;
    tctx.fillRect(0, 0, trail.width, trail.height);
    tctx.globalCompositeOperation = 'lighter';
    tctx.lineCap = 'round';
    tctx.lineWidth = 1.3;

    for (let g = 0; g < FLOW_GROUPS; g++) {
      const e = groupEnergy[g];
      const speed = (35 + mood.level * 140 + e * 120) * dt;
      tctx.strokeStyle = `hsla(${h - 45 + g * 18}, 85%, ${62 + e * 20}%, ${0.35 + e * 0.6})`;
      tctx.beginPath();
      for (let i = g; i < FLOW_PARTICLES; i += FLOW_GROUPS) {
        const p = flowParts[i];
        const [vx, vy] = fieldVec(p.x, p.y, t);
        const x0 = p.x, y0 = p.y;
        p.x += vx * speed;
        p.y += vy * speed;
        p.age += dt;
        if (p.age > p.life || p.x < -5 || p.x > W + 5 || p.y < -5 || p.y > H + 5) {
          resetFlowParticle(p);
          continue;
        }
        tctx.moveTo(x0, y0);
        tctx.lineTo(p.x, p.y);
      }
      tctx.stroke();
    }

    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(trail, 0, 0, W, H);

    // Arrow grid showing the field's direction; flashes on beats
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = `hsla(${h + 30}, 60%, 88%, ${0.16 + mood.level * 0.2 + arrowFlash * 0.35})`;
    ctx.beginPath();
    const len = 9 + mood.level * 8 + arrowFlash * 6;
    for (let y = ARROW_STEP / 2; y < H; y += ARROW_STEP) {
      for (let x = ARROW_STEP / 2; x < W; x += ARROW_STEP) {
        const [vx, vy] = fieldVec(x, y, t);
        const m = Math.min(2.5, Math.hypot(vx, vy)) || 1;
        const ux = vx / m, uy = vy / m;
        const l = len * (0.6 + m * 0.4);
        const tx = x + ux * l, ty = y + uy * l;
        ctx.moveTo(x - ux * l, y - uy * l);
        ctx.lineTo(tx, ty);
        // Arrowhead
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx - ux * 5 - uy * 3.5, ty - uy * 5 + ux * 3.5);
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx - ux * 5 + uy * 3.5, ty - uy * 5 - ux * 3.5);
      }
    }
    ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---------- Scene: fireflies and star dust ----------
  // Only particles: a slowly turning sky of twinkling star dust with fireflies
  // drifting through it. Treble makes the stars twinkle, bass makes them
  // pulse, each firefly glows with its own part of the spectrum, and beats
  // make groups of fireflies flash together and send shooting stars across.
  const STARS = 1400;
  const FIREFLIES = 70;
  const FIREFLY_TINTS = [40, 75, 110];   // hue offsets from the screen colour
  const stars = [];
  const fireflies = [];
  const shooting = [];
  let starSpin = 0;

  // Glows are pre-drawn sprites stamped with drawImage, which is far cheaper
  // than shadowBlur. They are re-tinted only when the colour has drifted.
  function makeGlowSprite(h) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, `hsla(${h}, 100%, 92%, 1)`);
    grad.addColorStop(0.18, `hsla(${h}, 100%, 70%, 0.8)`);
    grad.addColorStop(0.5, `hsla(${h}, 100%, 55%, 0.18)`);
    grad.addColorStop(1, `hsla(${h}, 100%, 50%, 0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return c;
  }
  let sprites = [];
  let spriteHue = null;
  function refreshSprites(h) {
    if (spriteHue !== null && Math.abs(h - spriteHue) < 4) return;
    spriteHue = h;
    sprites = FIREFLY_TINTS.map((o) => makeGlowSprite(h + o));
  }

  function layoutDust() {
    stars.length = 0;
    const R = Math.hypot(W, H) / 2;
    for (let i = 0; i < STARS; i++) {
      const depth = Math.random() ** 2;   // most stars are far away and faint
      stars.push({
        r: Math.sqrt(Math.random()) * R,  // even spread over the area
        a: Math.random() * Math.PI * 2,
        depth,
        size: 0.6 + depth * 1.8,
        tw: 0.8 + Math.random() * 2.5,
        ph: Math.random() * Math.PI * 2,
        ox: 0, oy: 0, vx: 0, vy: 0, x: 0, y: 0,
      });
    }
    fireflies.length = 0;
    for (let i = 0; i < FIREFLIES; i++) {
      fireflies.push({
        x: Math.random() * W,
        y: Math.random() * H,
        vx: 0, vy: 0,
        ph: Math.random() * 100,
        blinkRate: 0.6 + Math.random() * 1.2,
        blinkPh: Math.random() * Math.PI * 2,
        size: 26 + Math.random() * 34,
        tint: i % FIREFLY_TINTS.length,
        band: Math.random(),
        flash: 0,
        glow: 0,
      });
    }
  }
  window.addEventListener('resize', layoutDust);
  layoutDust();

  function flashFireflies(fraction) {
    for (const f of fireflies) if (Math.random() < fraction) f.flash = 1;
  }

  function spawnShootingStar() {
    const fromLeft = Math.random() < 0.5;
    const ang = (fromLeft ? 0.35 : Math.PI - 0.35) + (Math.random() - 0.5) * 0.4;
    const sp = 700 + Math.random() * 500;
    shooting.push({
      x: fromLeft ? Math.random() * W * 0.5 : W * (0.5 + Math.random() * 0.5),
      y: Math.random() * H * 0.4,
      vx: Math.cos(ang) * sp,
      vy: Math.sin(ang) * sp,
      life: 1,
    });
  }

  function updateAndDrawDust(t, dt) {
    const live = isLive();
    const h = hue + tone * 140;
    refreshSprites(Math.round(h));

    // Darken the colour wash into a night sky so the lights stand out
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(0, 0, W, H);

    // Star dust turns slowly around the centre; near stars turn faster
    starSpin += dt * (0.008 + mood.level * 0.04);
    const cx = W / 2, cy = H / 2;
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `hsl(${h + 30}, 40%, 90%)`;
    for (const s of stars) {
      // Ripple wavefronts push stars aside; they drift back afterwards
      for (const r of ripples) {
        if (r.p <= 0) continue;
        const dx = s.x - r.x, dy = s.y - r.y;
        const d = Math.hypot(dx, dy) || 1;
        if (Math.abs(d - r.radius) < 30) {
          const push = (1 - r.p) * r.alpha * 1500 * dt;
          s.vx += (dx / d) * push;
          s.vy += (dy / d) * push;
        }
      }
      s.vx *= Math.exp(-2 * dt);
      s.vy *= Math.exp(-2 * dt);
      s.ox = (s.ox + s.vx * dt) * Math.exp(-0.8 * dt);
      s.oy = (s.oy + s.vy * dt) * Math.exp(-0.8 * dt);
      const a = s.a + starSpin * (0.4 + s.depth);
      s.x = cx + Math.cos(a) * s.r + s.ox;
      s.y = cy + Math.sin(a) * s.r + s.oy;
      if (s.x < -4 || s.x > W + 4 || s.y < -4 || s.y > H + 4) continue;

      const tw = 0.55 + 0.45 * Math.sin(t * s.tw * (1 + mood.treble * 3) + s.ph);
      const alpha = Math.min(1, (0.25 + s.depth * 0.6) * tw * (0.8 + mood.treble * 1.2));
      const size = s.size * (1 + mood.bass * 0.8 * s.depth);
      ctx.globalAlpha = alpha;
      ctx.fillRect(s.x - size / 2, s.y - size / 2, size, size);
      // The nearest stars get a small halo
      if (s.depth > 0.9) {
        ctx.globalAlpha = alpha * 0.5;
        ctx.drawImage(sprites[0], s.x - 6, s.y - 6, 12, 12);
      }
    }

    // Fireflies wander on smooth, curving paths and blink
    for (const f of fireflies) {
      const dir = Math.sin(t * 0.3 + f.ph) * 2.2 + Math.cos(t * 0.17 + f.ph * 1.7) * 1.6;
      const sp = 18 + mood.level * 40;
      const k = 1 - Math.exp(-1.5 * dt);
      f.vx += (Math.cos(dir) * sp - f.vx) * k;
      f.vy += (Math.sin(dir) * sp - f.vy) * k;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (f.x < -40) f.x = W + 40; else if (f.x > W + 40) f.x = -40;
      if (f.y < -40) f.y = H + 40; else if (f.y > H + 40) f.y = -40;

      const e = live ? bars[Math.min(BARS - 1, (f.band * BARS) | 0)] : 0;
      const blink = Math.pow(Math.max(0, Math.sin(t * f.blinkRate + f.blinkPh)), 3);
      f.flash = Math.max(0, f.flash - dt * 1.2);
      f.glow = follow(f.glow, Math.min(1, blink * 0.6 + e * 1.2 + f.flash), 8, 3, dt);
      if (f.glow < 0.02) continue;

      const size = f.size * (0.7 + f.glow * 0.6);
      ctx.globalAlpha = f.glow;
      ctx.drawImage(sprites[f.tint], f.x - size / 2, f.y - size / 2, size, size);
    }
    ctx.globalAlpha = 1;

    // Shooting stars: a bright head with a fading tail
    ctx.lineCap = 'round';
    for (let i = shooting.length - 1; i >= 0; i--) {
      const s = shooting[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt * 1.1;
      if (s.life <= 0) { shooting.splice(i, 1); continue; }
      const tx = s.x - s.vx * 0.12, ty = s.y - s.vy * 0.12;
      const g = ctx.createLinearGradient(s.x, s.y, tx, ty);
      g.addColorStop(0, `hsla(${h + 40}, 100%, 92%, ${s.life})`);
      g.addColorStop(1, `hsla(${h + 40}, 100%, 70%, 0)`);
      ctx.strokeStyle = g;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---------- Scene: Brownian motion ----------
  // A particle system driven by stochastic differential equations. Each time
  // the scene appears, one model is picked at random. Every particle is
  // stepped with Euler–Maruyama: X += drift·dt + σ·√dt·N(0,1). Their fading
  // trails draw the random paths. The music sets the temperature (the noise
  // strength σ), beats kick it, and a click releases a burst of particles
  // that diffuse out from that point.
  const BROWN_N = 1200;
  const BROWN_GROUPS = 6;
  const btrail = document.createElement('canvas');
  const bctx = btrail.getContext('2d');
  const brown = [];
  const modelLabel = $('modelLabel');
  const modelText = $('modelText');
  let brownModel = null;
  let brownKick = 0;

  // ---------- Parameter editor ----------
  // The Tune button (or P) opens sliders for the current equation's
  // parameters. A scene hands over a spec:
  //   { params: [{ sym, desc, lo, hi, dp, note?, get(), set(v), live(), music? }],
  //     randomize() }
  // where music = { get(), set(on) } when the music can move that parameter.
  // Each slider sets the resting value; with Music on, the music (and a slow
  // random drift) moves it around that value; with Music off it stays put.
  const tuneBtn = $('tuneBtn');
  const paramPanel = $('paramPanel');
  let tuneSpec = null, tuneOpen = false, tuneRows = [];
  function setTuneOpen(open) {
    tuneOpen = open && !!tuneSpec;
    paramPanel.hidden = !tuneOpen;
    tuneBtn.setAttribute('aria-expanded', String(tuneOpen));
    modelLabel.classList.toggle('tuning', tuneOpen);
    if (tuneOpen) buildParamPanel();
  }
  function setTuneSpec(spec) {
    tuneSpec = spec;
    tuneBtn.hidden = !spec;
    if (!spec) setTuneOpen(false);
    else if (tuneOpen) buildParamPanel();
  }
  const fmtNum = (v, dp) => Number(v).toFixed(dp);
  function buildParamPanel() {
    paramPanel.textContent = '';
    tuneRows = [];
    if (!tuneSpec) return;
    for (const q of tuneSpec.params) {
      if (q.type === 'text') {
        // A text box (L-system rules) with a Grow button and an error line
        const row = document.createElement('div');
        row.className = 'pp-row';
        const desc = document.createElement('span'); desc.className = 'pp-desc'; desc.textContent = q.desc;
        const ta = document.createElement('textarea');
        ta.className = 'pp-text'; ta.rows = 4; ta.spellcheck = false; ta.value = q.get();
        ta.setAttribute('aria-label', q.desc);
        const bar = document.createElement('div'); bar.className = 'pp-foot';
        const err = document.createElement('span'); err.className = 'pp-err';
        const go = document.createElement('button'); go.className = 'pp-dice'; go.textContent = 'Grow';
        go.title = 'Grow these rules (Ctrl or Cmd + Enter)';
        const apply = () => { err.textContent = q.set(ta.value) || ''; };
        go.addEventListener('click', apply);
        ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); apply(); } });
        bar.append(err, go);
        row.append(desc, ta, bar);
        paramPanel.append(row);
        continue;
      }
      const min = Math.min(q.lo, q.hi), max = Math.max(q.lo, q.hi);
      const step = Math.pow(10, -q.dp);
      const row = document.createElement('div');
      row.className = 'pp-row';
      const head = document.createElement('div');
      head.className = 'pp-head';
      const sym = document.createElement('span'); sym.className = 'pp-sym'; sym.textContent = q.sym;
      const desc = document.createElement('span'); desc.className = 'pp-desc'; desc.textContent = q.desc;
      const now = document.createElement('span'); now.className = 'pp-now';
      head.append(sym, desc, now);
      const ctl = document.createElement('div');
      ctl.className = 'pp-ctl';
      const range = document.createElement('input');
      range.type = 'range'; range.min = min; range.max = max; range.step = step;
      range.value = q.get();
      range.setAttribute('aria-label', `${q.sym}: ${q.desc}`);
      const num = document.createElement('input');
      num.type = 'number'; num.className = 'pp-num'; num.min = min; num.max = max; num.step = step;
      num.value = fmtNum(q.get(), q.dp);
      num.setAttribute('aria-label', `${q.sym} value`);
      range.addEventListener('input', () => { q.set(+range.value); num.value = fmtNum(range.value, q.dp); });
      num.addEventListener('change', () => {
        const v = Math.min(max, Math.max(min, +num.value || 0));
        q.set(v); range.value = v; num.value = fmtNum(v, q.dp);
      });
      ctl.append(range, num);
      if (q.music) {
        const lab = document.createElement('label');
        lab.className = 'pp-music';
        lab.title = 'On: the music and a slow random drift move this value around your setting. Off: it stays exactly where you set it.';
        const cb = document.createElement('input');
        cb.type = 'checkbox'; cb.checked = q.music.get();
        cb.addEventListener('change', () => q.music.set(cb.checked));
        lab.append(cb, document.createTextNode('Music'));
        ctl.append(lab);
      }
      row.append(head, ctl);
      let noteEl = null;
      if (q.note || q.noteFn) {
        noteEl = document.createElement('span'); noteEl.className = 'pp-note'; noteEl.textContent = q.note || '';
        row.append(noteEl);
      }
      paramPanel.append(row);
      tuneRows.push({ q, now, noteEl });
    }
    const foot = document.createElement('div');
    foot.className = 'pp-foot';
    const help = document.createElement('span');
    help.className = 'pp-help';
    help.textContent = 'Sliders set the resting value; "now" is the live value.';
    const dice = document.createElement('button');
    dice.className = 'pp-dice';
    dice.textContent = 'Randomize';
    dice.title = 'New random values for this equation';
    dice.addEventListener('click', () => { tuneSpec.randomize(); buildParamPanel(); });
    foot.append(help, dice);
    paramPanel.append(foot);
    updateParamPanel();
  }
  function updateParamPanel() {
    if (!tuneOpen) return;
    for (const r of tuneRows) {
      r.now.textContent = 'now ' + fmtNum(r.q.live(), r.q.dp);
      if (r.noteEl && r.q.noteFn) r.noteEl.textContent = r.q.noteFn();
    }
  }
  tuneBtn.addEventListener('click', (e) => { setTuneOpen(!tuneOpen); e.currentTarget.blur(); });

  // Standard normal sample (Box–Muller)
  function gauss() {
    let u = 0;
    while (u === 0) u = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random());
  }

  const unit = () => Math.min(W, H);

  // Each model: init(p) places a particle, place(p, x, y) moves it to a point,
  // step(p, dt) advances it and returns false if it jumped (so no trail
  // segment is drawn across the screen).
  // Each model lists its parameters: a default, the range the slider allows,
  // and (for some) how the music moves it. temp is the temperature set by the
  // loudness and beats; noise strengths are multiplied by it.
  const byTemp = (v, m) => v * m.temp;
  const BROWN_MODELS = [
    {
      name: 'Wiener process (pure Brownian motion)',
      eq: 'dX = σ dW',
      params: [
        { key: 'sigma', sym: 'σ', desc: 'noise strength', def: 0.07, lo: 0.01, hi: 0.25, dp: 3, music: byTemp },
      ],
      init(p) { p.x = Math.random() * W; p.y = Math.random() * H; },
      place(p, x, y) { p.x = x; p.y = y; },
      step(p, dt) {
        const s = unit() * this.v.sigma * Math.sqrt(dt);
        p.x += s * gauss();
        p.y += s * gauss();
        // The screen wraps around like a torus
        let jumped = false;
        if (p.x < 0) { p.x += W; jumped = true; } else if (p.x > W) { p.x -= W; jumped = true; }
        if (p.y < 0) { p.y += H; jumped = true; } else if (p.y > H) { p.y -= H; jumped = true; }
        return !jumped;
      },
    },
    {
      name: 'Ornstein–Uhlenbeck process',
      eq: 'dX = θ(μ − X) dt + σ dW',
      params: [
        { key: 'theta', sym: 'θ', desc: 'pull toward the centres', def: 0.9, lo: 0.1, hi: 4, dp: 2 },
        { key: 'sigma', sym: 'σ', desc: 'noise strength', def: 0.11, lo: 0.02, hi: 0.35, dp: 3, music: byTemp },
      ],
      anchors: [],
      prepare(t) {
        // Four drifting centres μ that the particles are pulled toward
        this.anchors = [0, 1, 2, 3].map((k) => [
          W * (0.5 + 0.32 * Math.sin(t * 0.07 * (k + 1) + k * 1.7)),
          H * (0.5 + 0.3 * Math.cos(t * 0.05 * (k + 2) + k)),
        ]);
      },
      init(p) { p.k = (Math.random() * 4) | 0; p.x = Math.random() * W; p.y = Math.random() * H; },
      place(p, x, y) { p.x = x; p.y = y; },
      step(p, dt) {
        const [mx, my] = this.anchors[p.k];
        const theta = this.v.theta;
        const s = unit() * this.v.sigma * Math.sqrt(dt);
        p.x += theta * (mx - p.x) * dt + s * gauss();
        p.y += theta * (my - p.y) * dt + s * gauss();
        return true;
      },
    },
    {
      name: 'Geometric Brownian motion (radial)',
      eq: 'dR = μR dt + σR dW',
      params: [
        { key: 'mu', sym: 'μ', desc: 'growth rate', def: 0.15, lo: -0.2, hi: 0.6, dp: 3, music: (v) => v + mood.bass * 0.4 },
        { key: 'sigma', sym: 'σ', desc: 'volatility', def: 0.5, lo: 0.1, hi: 1, dp: 3, music: (v, m) => v * (0.7 + 0.3 * m.temp) },
      ],
      init(p) {
        p.r = unit() * (0.01 + Math.random() * 0.05);
        p.a = Math.random() * Math.PI * 2;
        p.x = W / 2 + Math.cos(p.a) * p.r;
        p.y = H / 2 + Math.sin(p.a) * p.r;
      },
      place(p, x, y) {
        p.r = Math.max(2, Math.hypot(x - W / 2, y - H / 2));
        p.a = Math.atan2(y - H / 2, x - W / 2);
        p.x = x; p.y = y;
      },
      step(p, dt) {
        const mu = this.v.mu, sigma = this.v.sigma;
        // Exact GBM step: R ← R·exp((μ − σ²/2)dt + σ√dt·N)
        p.r *= Math.exp((mu - sigma * sigma / 2) * dt + sigma * Math.sqrt(dt) * gauss());
        p.a += 0.5 * Math.sqrt(dt) * gauss();
        if (p.r > Math.hypot(W, H) / 2 || p.r < 0.5) { this.init(p); return false; }
        p.x = W / 2 + Math.cos(p.a) * p.r;
        p.y = H / 2 + Math.sin(p.a) * p.r;
        return true;
      },
    },
    {
      name: 'Langevin dynamics in a double-well potential',
      eq: 'dV = −γV dt − ∇U(X) dt + σ dW,   U = k(x² − 1)²',
      params: [
        { key: 'gamma', sym: 'γ', desc: 'friction', def: 1.2, lo: 0.1, hi: 4, dp: 2 },
        { key: 'k', sym: 'k', desc: 'height of the hill between the wells', def: 2.5, lo: 0.5, hi: 8, dp: 2 },
        { key: 'sigma', sym: 'σ', desc: 'noise strength', def: 0.9, lo: 0.1, hi: 2.5, dp: 2, music: byTemp },
      ],
      // Works in units where the two wells sit at u = ±1
      toScreen(p) { p.x = W / 2 + p.u * W * 0.28; p.y = H / 2 + p.v * H * 0.25; },
      init(p) {
        p.u = (Math.random() < 0.5 ? -1 : 1) + gauss() * 0.15;
        p.v = gauss() * 0.3;
        p.du = 0; p.dv = 0;
        this.toScreen(p);
      },
      place(p, x, y) {
        p.u = (x - W / 2) / (W * 0.28);
        p.v = (y - H / 2) / (H * 0.25);
        p.du = 0; p.dv = 0;
        p.x = x; p.y = y;
      },
      step(p, dt) {
        const gamma = this.v.gamma, k = this.v.k, k2 = 3;
        const s = this.v.sigma * Math.sqrt(dt);
        p.du += (-gamma * p.du - 4 * k * p.u * (p.u * p.u - 1)) * dt + s * gauss();
        p.dv += (-gamma * p.dv - k2 * p.v) * dt + s * gauss();
        p.u += p.du * dt;
        p.v += p.dv * dt;
        // Keep a particle that is flung far away on the screen
        if (Math.abs(p.u) > 4 || Math.abs(p.v) > 4) { this.init(p); return false; }
        this.toScreen(p);
        return true;
      },
    },
    {
      name: 'Rotating Ornstein–Uhlenbeck (stochastic vortex)',
      eq: 'dX = (−θX + ωJX) dt + σ dW',
      params: [
        { key: 'theta', sym: 'θ', desc: 'pull toward the centre', def: 0.22, lo: 0.02, hi: 1.5, dp: 3 },
        { key: 'omega', sym: 'ω', desc: 'spin speed (negative = other way)', def: 1.4, lo: -4, hi: 4, dp: 2, music: (v) => v + Math.sign(v || 1) * mood.mid * 2.5 },
        { key: 'sigma', sym: 'σ', desc: 'noise strength', def: 0.05, lo: 0.005, hi: 0.2, dp: 3, music: byTemp },
      ],
      init(p) { p.x = W / 2 + gauss() * unit() * 0.18; p.y = H / 2 + gauss() * unit() * 0.18; },
      place(p, x, y) { p.x = x; p.y = y; },
      step(p, dt) {
        const theta = this.v.theta, omega = this.v.omega;
        const s = unit() * this.v.sigma * Math.sqrt(dt);
        const x = p.x - W / 2, y = p.y - H / 2;
        p.x += (-theta * x - omega * y) * dt + s * gauss();
        p.y += (-theta * y + omega * x) * dt + s * gauss();
        return true;
      },
    },
  ];
  for (const m of BROWN_MODELS) { m.base = {}; m.musicOn = {}; m.v = {}; m.temp = 1; }

  // Random starting values: each default scaled by 0.6–1.4, kept in range
  function randomizeBrownian(m) {
    for (const q of m.params) {
      const v = q.def * (0.6 + Math.random() * 0.8);
      m.base[q.key] = Math.min(Math.max(q.lo, q.hi), Math.max(Math.min(q.lo, q.hi), v));
      m.musicOn[q.key] = true;
    }
  }
  // Live values: the resting value, moved by the music where allowed
  function brownianValues(m) {
    for (const q of m.params) {
      const b = m.base[q.key];
      m.v[q.key] = q.music && m.musicOn[q.key] ? q.music(b, m) : b;
    }
  }
  function brownianSpec(m) {
    return {
      params: m.params.map((q) => ({
        sym: q.sym, desc: q.desc, lo: q.lo, hi: q.hi, dp: q.dp,
        get: () => m.base[q.key],
        set: (v) => { m.base[q.key] = v; },
        live: () => m.v[q.key] ?? m.base[q.key],
        music: q.music ? { get: () => m.musicOn[q.key], set: (on) => { m.musicOn[q.key] = on; } } : null,
      })),
      randomize: () => randomizeBrownian(m),
    };
  }

  function resizeBrownTrail() {
    btrail.width = Math.max(1, Math.round(W));
    btrail.height = Math.max(1, Math.round(H));
    if (brownModel) for (const p of brown) brownModel.init(p);
  }
  window.addEventListener('resize', resizeBrownTrail);
  resizeBrownTrail();

  // Pick a model at random (never the same one twice in a row) and restart
  function pickBrownianModel() {
    let m;
    do m = BROWN_MODELS[(Math.random() * BROWN_MODELS.length) | 0];
    while (m === brownModel && BROWN_MODELS.length > 1);
    brownModel = m;
    randomizeBrownian(m);
    m.temp = 1;
    brownianValues(m);
    brown.length = 0;
    for (let i = 0; i < BROWN_N; i++) {
      const p = { g: i % BROWN_GROUPS };
      m.init(p);
      brown.push(p);
    }
    bctx.clearRect(0, 0, btrail.width, btrail.height);
    modelText.innerHTML = `<strong>${m.name}</strong><span>${m.eq}</span>`;
    setTuneSpec(brownianSpec(m));
  }

  // Release a burst of particles at a point: they spread out like heat
  function burstBrownian(x, y) {
    if (!brownModel) return;
    for (let n = 0; n < 120; n++) brownModel.place(brown[(Math.random() * brown.length) | 0], x, y);
  }

  function updateAndDrawBrownian(t, dt) {
    if (!brownModel || dt <= 0) {
      ctx.drawImage(btrail, 0, 0, W, H);
      return;
    }
    const live = isLive();
    const h = hue + tone * 140;
    brownKick = Math.max(0, brownKick - dt * 1.5);
    brownModel.temp = 1 + mood.level * 2 + brownKick * 2;
    brownianValues(brownModel);
    brownModel.prepare?.(t);

    bctx.globalCompositeOperation = 'destination-out';
    bctx.fillStyle = `rgba(0, 0, 0, ${Math.min(1, 0.05 * dt * 60)})`;
    bctx.fillRect(0, 0, btrail.width, btrail.height);
    bctx.globalCompositeOperation = 'lighter';
    bctx.lineCap = 'round';
    bctx.lineWidth = 1.1;

    for (let g = 0; g < BROWN_GROUPS; g++) {
      const lo = Math.floor((g / BROWN_GROUPS) * BARS), hi = Math.floor(((g + 1) / BROWN_GROUPS) * BARS);
      let sum = 0;
      for (let i = lo; i < hi; i++) sum += bars[i];
      const e = live ? sum / (hi - lo) : 0.05;
      bctx.strokeStyle = `hsla(${h - 45 + g * 18}, 85%, ${62 + e * 20}%, ${0.4 + e * 0.5})`;
      bctx.beginPath();
      for (let i = g; i < brown.length; i += BROWN_GROUPS) {
        const p = brown[i];
        const x0 = p.x, y0 = p.y;
        if (brownModel.step(p, dt)) {
          bctx.moveTo(x0, y0);
          bctx.lineTo(p.x, p.y);
        }
      }
      bctx.stroke();
    }

    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(btrail, 0, 0, W, H);
  }

  // ---------- Scene: strange attractors ----------
  // Chaotic ordinary differential equations in 3-D, with a small noise term
  // added, so each one is really a stochastic differential equation
  //   dX = f(X; a, b) dt + σ dW.
  // Each time the scene appears it picks one system at random, with random
  // starting parameters from ranges checked to be chaotic, a random camera
  // path and a random colour scheme, so no two visits look the same.
  // About 1,500 particles are stepped with 4th-order Runge–Kutta plus an
  // Euler–Maruyama noise step; their fading trails draw the attractor.
  // The first parameter of each system runs from a calm value (a simple loop
  // or spiral) to a chaotic one, crossing its bifurcations. Loudness, measured
  // against the song's own quiet and loud levels, moves it along that path, so
  // quiet passages draw calm orbits and loud ones break into chaos. The mids
  // bend the second parameter, the treble sets the noise σ, beats knot, shock
  // or jolt, and a sudden drop (quiet to loud) collapses the whole cloud into
  // one point to rebuild from scratch. A click places a 3-D whirlpool force
  // that bends every path passing near it while the button is held and fades
  // over a few seconds after. Drag to turn the view.
  const ATTR_N = 1500;
  const ATTR_BINS = 6;
  const atrail = document.createElement('canvas');
  const actx2 = atrail.getContext('2d');
  const attr = [];
  let attrModel = null;
  let attrC = [0, 0, 0], attrR = 1;           // followed centre and radius of the cloud
  let attrC0 = [0, 0, 0], attrR0 = 1;         // from the reference trajectory, fixed per visit
  let attrYaw = 0, attrPitch = 0.35, attrRoll = 0;
  let attrCam = null;                          // random camera path for this visit
  let attrLook = null;                         // random colour scheme for this visit
  let attrBase = [], attrU = [], attrDrift = [], attrJolt = [], attrP = [];
  let attrMusic = [], attrSigBase = 0.01, attrSigMusic = true;   // editable on the page
  const attrBandAvg = [0, 0];
  let attrKick = 0, attrShock = 0, attrLastKnot = 0, attrLabelAt = 0, attrSigma = 0;
  let attrSpeedAvg = 1;
  let attrLvLo = 0, attrLvHi = 0.1;            // the song's quiet and loud levels
  let attrEnergy = 0, attrLowAt = -99, attrLastCollapse = -99;
  let attrVtyp = 1;                            // typical speed on the attractor
  const attrForces = [];                       // whirlpools placed by clicks

  // Each model has two parameters, each with a range [lo, hi] in which it
  // stays chaotic. f(s, d, P) writes ds/dt into d using the values in P.
  const ATTR_MODELS = [
    {
      name: 'Lorenz attractor',
      eq: 'ẋ = σ₀(y − x),  ẏ = x(ρ − z) − y,  ż = xy − βz',
      fixed: 'σ₀ = 10', start: [1, 1, 20], speed: 0.45, h: 0.006,
      params: [{ sym: 'ρ', lo: 19, hi: 40, dp: 1 }, { sym: 'β', lo: 2, hi: 3.2, dp: 2 }],
      f(s, d, P) {
        const [x, y, z] = s;
        d[0] = 10 * (y - x); d[1] = x * (P[0] - z) - y; d[2] = x * y - P[1] * z;
      },
    },
    {
      name: 'Rössler attractor',
      eq: 'ẋ = −y − z,  ẏ = x + ay,  ż = b + z(x − c)',
      fixed: 'b = 0.2', start: [1, 1, 0], speed: 2.6, h: 0.02,
      // Noise must not push z below 0: from there the system runs away
      fix(s) { if (s[2] < 0) s[2] = 0; },
      params: [{ sym: 'c', lo: 2.8, hi: 7, dp: 2 }, { sym: 'a', lo: 0.12, hi: 0.18, dp: 3 }],
      f(s, d, P) {
        const [x, y, z] = s;
        d[0] = -y - z; d[1] = x + P[1] * y; d[2] = 0.2 + z * (x - P[0]);
      },
    },
    {
      name: 'Aizawa attractor',
      eq: 'ẋ = (z − b)x − dy,  ẏ = dx + (z − b)y,  ż = c + az − z³/3 − (x² + y²)(1 + ez) + fzx³',
      fixed: 'b = 0.7,  c = 0.6,  e = 0.25,  f = 0.1', start: [0.1, 0, 0], speed: 1.3, h: 0.01,
      params: [{ sym: 'a', lo: 0.7, hi: 0.97, dp: 3 }, { sym: 'd', lo: 3.3, hi: 3.7, dp: 2 }],
      f(s, d, P) {
        const [x, y, z] = s, a = P[0], w = P[1];
        d[0] = (z - 0.7) * x - w * y;
        d[1] = w * x + (z - 0.7) * y;
        d[2] = 0.6 + a * z - z * z * z / 3 - (x * x + y * y) * (1 + 0.25 * z) + 0.1 * z * x * x * x;
      },
    },
    {
      name: 'Thomas’ cyclically symmetric attractor',
      eq: 'ẋ = sin(ky) − bx,  ẏ = sin(kz) − by,  ż = sin(kx) − bz',
      fixed: '', start: [0.1, 0, 0], speed: 5, h: 0.05,
      params: [{ sym: 'b', lo: 0.26, hi: 0.185, dp: 4 }, { sym: 'k', lo: 0.9, hi: 1.1, dp: 3 }],
      f(s, d, P) {
        const [x, y, z] = s, b = P[0], k = P[1];
        d[0] = Math.sin(k * y) - b * x; d[1] = Math.sin(k * z) - b * y; d[2] = Math.sin(k * x) - b * z;
      },
    },
    {
      name: 'Halvorsen attractor',
      eq: 'ẋ = −ax − 4y − 4z − y²  (and cyclically for y, z)',
      fixed: '', start: [-1.48, -1.51, 2.04], speed: 0.9, h: 0.006,
      params: [{ sym: 'a', lo: 2.3, hi: 1.6, dp: 3 }],
      f(s, d, P) {
        const [x, y, z] = s, a = P[0];
        d[0] = -a * x - 4 * y - 4 * z - y * y;
        d[1] = -a * y - 4 * z - 4 * x - z * z;
        d[2] = -a * z - 4 * x - 4 * y - x * x;
      },
    },
    {
      name: 'Chen attractor',
      eq: 'ẋ = a(y − x),  ẏ = (c − a)x − xz + cy,  ż = xy − bz',
      fixed: 'a = 35', start: [-0.1, 0.5, -0.6], speed: 0.3, h: 0.003,
      params: [{ sym: 'c', lo: 29.5, hi: 25, dp: 2 }, { sym: 'b', lo: 2.5, hi: 3.5, dp: 2 }],
      f(s, d, P) {
        const [x, y, z] = s, c = P[0];
        d[0] = 35 * (y - x); d[1] = (c - 35) * x - x * z + c * y; d[2] = x * y - P[1] * z;
      },
    },
  ];

  // One RK4 step of size h, in place
  const rk = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], rtmp = [0, 0, 0];
  // The system's own equations plus every click whirlpool. A whirlpool at P
  // with axis n (the viewing direction when clicked) adds a swirl around n and
  // a slight pull toward P, strongest at distance rad and fading beyond it:
  //   g = exp(−|r|²/2rad²),  r = X − P,  F = A·g/rad · (n × r − 0.35 r)
  function attrF(m, s, d, P) {
    m.f(s, d, P);
    for (const F of attrForces) {
      const rx = s[0] - F.P[0], ry = s[1] - F.P[1], rz = s[2] - F.P[2];
      const r2 = rx * rx + ry * ry + rz * rz;
      if (r2 > F.rad2 * 12) continue;
      const k = F.amp * F.life * Math.exp(-r2 / (2 * F.rad2)) / F.rad;
      const [nx, ny, nz] = F.n;
      d[0] += k * (F.sign * (ny * rz - nz * ry) - 0.35 * rx);
      d[1] += k * (F.sign * (nz * rx - nx * rz) - 0.35 * ry);
      d[2] += k * (F.sign * (nx * ry - ny * rx) - 0.35 * rz);
    }
  }
  function rk4(m, s, h, P) {
    const [k1, k2, k3, k4] = rk;
    attrF(m, s, k1, P);
    for (let i = 0; i < 3; i++) rtmp[i] = s[i] + k1[i] * h / 2;
    attrF(m, rtmp, k2, P);
    for (let i = 0; i < 3; i++) rtmp[i] = s[i] + k2[i] * h / 2;
    attrF(m, rtmp, k3, P);
    for (let i = 0; i < 3; i++) rtmp[i] = s[i] + k3[i] * h;
    attrF(m, rtmp, k4, P);
    for (let i = 0; i < 3; i++) s[i] += (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]) * h / 6;
  }

  // Rotate (yaw about the vertical axis, then pitch, then roll on screen) and
  // project with a mild perspective. Writes p.sx, p.sy and p.depth.
  let cy0 = 1, sy0 = 0, cp0 = 1, sp0 = 0, cr0 = 1, sr0 = 0, attrScale = 1;
  function attrView(zoom = 1) {
    cy0 = Math.cos(attrYaw); sy0 = Math.sin(attrYaw);
    cp0 = Math.cos(attrPitch); sp0 = Math.sin(attrPitch);
    cr0 = Math.cos(attrRoll); sr0 = Math.sin(attrRoll);
    attrScale = unit() * 0.4 / attrR * zoom;
  }
  function project(p) {
    const x = p.s[0] - attrC[0], y = p.s[1] - attrC[1], z = p.s[2] - attrC[2];
    const X = x * cy0 - y * sy0;
    const Y = x * sy0 + y * cy0;
    const Zs = z * cp0 - Y * sp0;      // screen up
    const D = Y * cp0 + z * sp0;       // depth, positive = away
    const k = attrScale / (1 + 0.25 * D / attrR);
    const u = X * k, v = Zs * k;
    p.sx = W / 2 + u * cr0 - v * sr0;
    p.sy = H / 2 - (u * sr0 + v * cr0);
    p.depth = D / attrR;
  }

  function resizeAttrTrail() {
    atrail.width = Math.max(1, Math.round(W));
    atrail.height = Math.max(1, Math.round(H));
  }
  window.addEventListener('resize', resizeAttrTrail);
  resizeAttrTrail();

  // The bound is fixed per visit; if it followed the cloud, escaped particles
  // would widen it and never be caught
  const attrBad = (s) => !(Math.abs(s[0] - attrC0[0]) < attrR0 * 3 && Math.abs(s[1] - attrC0[1]) < attrR0 * 3 && Math.abs(s[2] - attrC0[2]) < attrR0 * 3);
  // Put a particle back on the attractor by copying another one
  function attrReseed(p) {
    const q = attr[(Math.random() * attr.length) | 0];
    const src = q === p || attrBad(q.s) ? attrModel.start : q.s;
    for (let a = 0; a < 3; a++) p.s[a] = src[a] + gauss() * attrR * 0.01;
    p.hot = 0;
    p.jump = true;
  }

  function attrParams() {
    const m = attrModel;
    for (let i = 0; i < m.params.length; i++) {
      const q = m.params[i];
      attrP[i] = q.lo + (q.hi - q.lo) * attrU[i];
    }
  }

  // Pick a system at random (never the same twice in a row) with random
  // parameters, camera and colours, and start the particles on its attractor
  function pickAttractor() {
    let m;
    do m = ATTR_MODELS[(Math.random() * ATTR_MODELS.length) | 0];
    while (m === attrModel && ATTR_MODELS.length > 1);
    attrModel = m;
    attrForces.length = 0;
    const n = m.params.length;
    randomizeAttractor();
    attrU = attrBase.slice();
    attrU[0] = 1;   // trace the reference at the chaotic end: the largest shape
    attrDrift = Array.from({ length: n }, () => 0);
    attrJolt = Array.from({ length: n }, () => 0);
    attrP = new Array(n);
    attrParams();

    // Trace one long trajectory to learn where the attractor is and how big
    const s = m.start.slice();
    for (let i = 0; i < 3000; i++) rk4(m, s, m.h, attrP);
    const ref = [];
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < 30000; i++) {
      rk4(m, s, m.h, attrP);
      if (i % 10 === 0) ref.push(s.slice());
      for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], s[a]); hi[a] = Math.max(hi[a], s[a]); }
    }
    attrC = [0, 1, 2].map((a) => (lo[a] + hi[a]) / 2);
    attrR = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 * 0.8 || 1;
    attrC0 = attrC.slice();
    attrR0 = attrR;
    attrVtyp = 0;
    const dv = [0, 0, 0];
    for (const r of ref) { m.f(r, dv, attrP); attrVtyp += Math.hypot(dv[0], dv[1], dv[2]); }
    attrVtyp = attrVtyp / ref.length || 1;
    attrU[0] = attrBase[0];
    attrParams();

    attrCam = {
      spin: (Math.random() < 0.5 ? -1 : 1) * (0.03 + Math.random() * 0.06),
      pitch: -0.2 + Math.random() * 0.8,
      pitchAmp: 0.1 + Math.random() * 0.3, pitchW: 0.03 + Math.random() * 0.05,
      rollAmp: Math.random() * 0.5, rollW: 0.02 + Math.random() * 0.04,
      ph: Math.random() * 100,
    };
    attrYaw = Math.random() * Math.PI * 2;
    attrLook = {
      mode: ['band', 'speed', 'height'][(Math.random() * 3) | 0],
      hueOff: -70 + Math.random() * 140,
      spread: 10 + Math.random() * 28,
      sat: 65 + Math.random() * 25,
    };

    attr.length = 0;
    for (let i = 0; i < ATTR_N; i++) {
      const r = ref[(Math.random() * ref.length) | 0];
      attr.push({ g: i % ATTR_BINS, s: r.slice(), hot: 0, jump: true, pts: [] });
    }
    attrKick = attrShock = 0;
    attrSpeedAvg = 1;
    attrBandAvg[0] = mood.bass; attrBandAvg[1] = mood.mid;
    attrLvLo = mood.level; attrLvHi = mood.level + 0.1;
    attrEnergy = 0; attrLowAt = -99;
    actx2.clearRect(0, 0, atrail.width, atrail.height);
    attrLabelAt = 0;
    modelText.innerHTML = `<strong>${m.name}</strong><span>${m.eq}  + σ dW</span><span id="attrParam"></span>`;
    setTuneSpec(attractorSpec());
  }

  // A tight knot of particles around one point. Chaos pulls them apart
  // along the attractor within seconds.
  function attrKnot(center, n) {
    const c = center.slice();
    for (let i = 0; i < n; i++) {
      const p = attr[(Math.random() * attr.length) | 0];
      for (let a = 0; a < 3; a++) p.s[a] = c[a] + gauss() * attrR * 0.004;
      p.hot = 1;
      p.jump = true;
    }
  }
  // Random resting values: the first parameter near calm (so the music has
  // room to push it toward chaos), the second anywhere in its range, and a
  // small noise level. Everything follows the music until switched off.
  function randomizeAttractor() {
    const n = attrModel.params.length;
    attrBase = Array.from({ length: n }, (_, i) => (i === 0 ? Math.random() * 0.2 : 0.1 + Math.random() * 0.6));
    attrMusic = Array.from({ length: n }, () => true);
    attrSigBase = 0.005 + Math.random() * 0.015;
    attrSigMusic = true;
  }
  function attractorSpec() {
    const m = attrModel;
    const rows = m.params.map((q, i) => ({
      sym: q.sym,
      desc: i === 0 ? 'calm ↔ chaos (bass and loudness)' : 'shape (mid frequencies)',
      note: i === 0 ? `calm at ${q.lo}, chaos at ${q.hi}` : '',
      lo: q.lo, hi: q.hi, dp: q.dp,
      get: () => q.lo + (q.hi - q.lo) * attrBase[i],
      set: (v) => { attrBase[i] = (v - q.lo) / (q.hi - q.lo); },
      live: () => attrP[i],
      music: { get: () => attrMusic[i], set: (on) => { attrMusic[i] = on; } },
    }));
    rows.push({
      sym: 'σ', desc: 'noise (treble)', lo: 0, hi: 0.1, dp: 3,
      get: () => attrSigBase,
      set: (v) => { attrSigBase = v; },
      live: () => attrSigma,
      music: { get: () => attrSigMusic, set: (on) => { attrSigMusic = on; } },
    });
    return { params: rows, randomize: randomizeAttractor };
  }

  // Collapse: every particle into one tiny ball, which then rebuilds the
  // whole attractor (the butterfly effect at full scale)
  function attrCollapse(t) {
    attrLastCollapse = t;
    const q = attr[(Math.random() * attr.length) | 0];
    const c = attrBad(q.s) ? attrC0 : q.s.slice();
    for (const p of attr) {
      for (let a = 0; a < 3; a++) p.s[a] = c[a] + gauss() * attrR * 0.003;
      p.hot = 0.3;
      p.jump = true;
    }
    attrKick = 1;
    attrShock = 1;
  }
  // Each beat does one of three things, so beats never look the same twice.
  // A very strong moment (loud for this song) sometimes collapses the cloud.
  function beatAttractor(t) {
    attrKick = 1;
    if (attrEnergy > 0.85 && t - attrLastCollapse > 10 && Math.random() < 0.3) { attrCollapse(t); return; }
    const r = Math.random();
    if (r < 0.45 && t - attrLastKnot > 0.5) {
      attrLastKnot = t;
      attrKnot(attr[(Math.random() * attr.length) | 0].s, 50 + Math.round(mood.level * 70));
    } else if (r < 0.75) {
      // Shock: knock every particle the same way; the flow folds the cloud back
      const dir = [gauss(), gauss(), gauss()];
      const len = Math.hypot(...dir) || 1;
      const amp = attrR * (0.03 + mood.level * 0.06);
      for (const p of attr) for (let a = 0; a < 3; a++) p.s[a] += dir[a] / len * amp * (0.7 + Math.random() * 0.6);
      attrShock = 1;
    } else {
      // Jolt: kick one parameter for a moment
      const i = (Math.random() * attrJolt.length) | 0;
      attrJolt[i] = (Math.random() < 0.5 ? -1 : 1) * (0.25 + Math.random() * 0.25);
    }
  }
  // Click: place a whirlpool force on the particle drawn nearest the click
  // (with a small glowing knot to show where), held while the button is down
  function knotAttractorAt(x, y) {
    let best = null, bd = Infinity;
    for (let i = 0; i < attr.length; i += 2) {
      const p = attr[i];
      if (p.sx === undefined) continue;
      const d = (p.sx - x) ** 2 + (p.sy - y) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    if (!best) return;
    const n = [sy0 * cp0, cy0 * cp0, sp0];   // the viewing direction, in model space
    attrForces.push({
      P: best.s.slice(), n, sign: Math.random() < 0.5 ? -1 : 1,
      rad: attrR0 * 0.22, rad2: (attrR0 * 0.22) ** 2,
      amp: 3.5 * attrVtyp / 0.6, life: 1, held: true,
    });
    if (attrForces.length > 4) attrForces.shift();
    attrKnot(best.s, 80);
  }
  function attrReleaseForces() {
    for (const F of attrForces) F.held = false;
  }
  function dragAttractor(dx, dy) {
    attrYaw += dx * 0.006;
    if (attrCam) attrCam.pitch = Math.max(-1.2, Math.min(1.2, attrCam.pitch + dy * 0.006));
  }

  function updateAndDrawAttractor(t, dt) {
    if (!attrModel) return;
    const m = attrModel;
    const live = isLive();
    const h = hue + tone * 140 + attrLook.hueOff;
    attrKick = Math.max(0, attrKick - dt * 2);
    attrShock = Math.max(0, attrShock - dt * 3);

    // Parameters: a random base, a slow random drift (an Ornstein–Uhlenbeck
    // walk), the music and beat jolts. The music is measured against the
    // song's own running average, so the parameter swings when the bass (or
    // the mids) rise and fall instead of sitting at one end in a bassy song.
    // First parameter: where the loudness sits between this song's quiet and
    // loud levels (0 = calm end, 1 = chaotic end), with the bass adding punch
    const lv = live ? mood.level : 0;
    attrLvLo = follow(attrLvLo, lv, 0.05, 1.5, dt);
    attrLvHi = follow(attrLvHi, lv, 1.5, 0.05, dt);
    attrEnergy = live ? Math.min(1, Math.max(0, (lv - attrLvLo) / Math.max(0.12, attrLvHi - attrLvLo))) : 0;
    if (attrEnergy < 0.3) attrLowAt = t;
    // A drop: quiet to loud within 1.5 s collapses the cloud
    if (live && attrEnergy > 0.75 && t - attrLowAt < 1.5 && t - attrLastCollapse > 6) attrCollapse(t);
    const bands = [mood.bass, mood.mid];
    for (let i = 0; i < attrU.length; i++) {
      attrBandAvg[i] = follow(attrBandAvg[i], live ? bands[i] : 0, 0.25, 0.2, dt);
      const dev = live ? bands[i] - attrBandAvg[i] : 0;
      const music = live ? 0.2 * attrBandAvg[i] + 2.2 * dev : 0;
      attrDrift[i] += -0.1 * attrDrift[i] * dt + 0.08 * Math.sqrt(dt) * gauss();
      attrDrift[i] = Math.max(i === 0 ? -0.12 : -0.4, Math.min(i === 0 ? 0.12 : 0.4, attrDrift[i]));
      attrJolt[i] *= Math.exp(-1.5 * dt);
      // With Music off the parameter sits exactly at its slider value. The
      // first parameter's music pushes from the resting value toward chaos.
      const push = i === 0 ? (1 - attrBase[i]) * 0.9 * attrEnergy + 0.8 * dev : music;
      const target = attrMusic[i]
        ? Math.min(1, Math.max(0, attrBase[i] + attrDrift[i] + push + attrJolt[i]))
        : attrBase[i];
      attrU[i] = attrMusic[i] ? follow(attrU[i], target, 1.0, 0.5, dt) : follow(attrU[i], target, 6, 6, dt);
    }
    attrParams();
    // Click whirlpools stay while held, then fade over about 3 s
    for (let i = attrForces.length - 1; i >= 0; i--) {
      const F = attrForces[i];
      if (!F.held) F.life -= dt / 3;
      if (F.life <= 0) attrForces.splice(i, 1);
    }
    // Treble and beats set the noise strength
    attrSigma = attrSigMusic
      ? follow(attrSigma, attrSigBase + (live ? mood.treble * 0.05 : 0) + attrKick * 0.035, 4, 1, dt)
      : attrSigBase;

    // Camera: random spin, wandering tilt and roll; bass and beats breathe the zoom
    const c = attrCam;
    if (!pointerDown) attrYaw += (c.spin + Math.sign(c.spin) * mood.mid * 0.3) * dt;
    attrPitch = c.pitch + c.pitchAmp * Math.sin(t * c.pitchW + c.ph);
    attrRoll = c.rollAmp * Math.sin(t * c.rollW + c.ph * 1.3);
    attrView(1 + mood.bass * 0.08 + attrKick * 0.04);

    if (t - attrLabelAt > 0.15) {
      attrLabelAt = t;
      const el = document.getElementById('attrParam');
      if (el) {
        const ps = m.params.map((q, i) => `${q.sym} = ${attrP[i].toFixed(q.dp)}`);
        el.textContent = [...ps, m.fixed, `σ = ${attrSigma.toFixed(3)}`].filter(Boolean).join(',  ');
      }
    }

    // Simulated time per second: louder music and beats make it run faster
    const adv = m.speed * dt * (0.6 + mood.level * 1.8 + attrKick * 0.8);
    const steps = Math.max(1, Math.min(12, Math.ceil(adv / m.h)));
    const hs = adv / steps;
    const noise = attrR * attrSigma * Math.sqrt(dt / steps);

    // Step every particle, keeping the screen points of its path this frame
    let speedSum = 0;
    const blo = [Infinity, Infinity, Infinity], bhi = [-Infinity, -Infinity, -Infinity];
    for (const p of attr) {
      if (p.jump || p.sx === undefined) { project(p); p.jump = false; p.fresh = true; } else p.fresh = false;
      p.px = p.sx; p.py = p.sy;
      p.pts.length = 0;
      for (let n = 0; n < steps; n++) {
        rk4(m, p.s, hs, attrP);
        if (dt > 0) for (let a = 0; a < 3; a++) p.s[a] += noise * gauss();
        m.fix?.(p.s);
        if (attrBad(p.s) || !isFinite(p.s[0])) { attrReseed(p); break; }
        project(p);
        p.pts.push(p.sx, p.sy);
      }
      p.hot = Math.max(0, p.hot - dt * 0.4);
      p.speed = Math.hypot(p.sx - p.px, p.sy - p.py);
      speedSum += p.speed;
      if (!p.jump) for (let a = 0; a < 3; a++) { if (p.s[a] < blo[a]) blo[a] = p.s[a]; if (p.s[a] > bhi[a]) bhi[a] = p.s[a]; }
    }
    attrSpeedAvg = follow(attrSpeedAvg, speedSum / attr.length || 1, 2, 2, dt);
    // As the parameters drift the attractor moves and changes size; follow
    // the bounding box of the whole cloud (zooming out faster than in)
    if (isFinite(blo[0])) {
      for (let a = 0; a < 3; a++) attrC[a] = follow(attrC[a], (blo[a] + bhi[a]) / 2, 0.4, 0.4, dt);
      const half = Math.hypot(bhi[0] - blo[0], bhi[1] - blo[1], bhi[2] - blo[2]) / 2;
      attrR = follow(attrR, Math.min(attrR0 * 1.8, Math.max(attrR0 * 0.3, half * 0.8)), 1.2, 0.25, dt);
    }

    // Sort into colour bins: by spectrum group, by speed, or by height
    const lk = attrLook;
    for (const p of attr) {
      if (lk.mode === 'band') p.bin = p.g;
      else if (lk.mode === 'speed') p.bin = Math.min(ATTR_BINS - 1, Math.floor(p.speed / (attrSpeedAvg * 2.2) * ATTR_BINS));
      else p.bin = Math.max(0, Math.min(ATTR_BINS - 1, Math.floor((H - p.sy) / H * ATTR_BINS)));
    }

    actx2.globalCompositeOperation = 'destination-out';
    actx2.fillStyle = `rgba(0, 0, 0, ${Math.min(1, (pointerDown ? 0.14 : 0.045 + attrShock * 0.05) * dt * 60)})`;
    actx2.fillRect(0, 0, atrail.width, atrail.height);
    actx2.globalCompositeOperation = 'lighter';
    actx2.lineCap = 'round';
    actx2.lineJoin = 'round';

    // Each bin listens to one part of the spectrum; near strokes are brighter
    for (let g = 0; g < ATTR_BINS; g++) {
      const lo = Math.floor((g / ATTR_BINS) * BARS), hi = Math.floor(((g + 1) / ATTR_BINS) * BARS);
      let sum = 0;
      for (let i = lo; i < hi; i++) sum += bars[i];
      const e = live ? sum / (hi - lo) : 0.05;
      for (let layer = 0; layer < 2; layer++) {
        const near = layer === 1;
        actx2.lineWidth = (near ? 1.3 : 0.8) * (1 + e * 0.3);
        actx2.strokeStyle = `hsla(${h - lk.spread * 2.5 + g * lk.spread}, ${lk.sat}%, ${(near ? 60 : 50) + e * 15}%, ${(near ? 0.38 : 0.18) + e * 0.25 + attrKick * 0.1})`;
        actx2.beginPath();
        for (const p of attr) {
          if (p.bin !== g || p.fresh || p.jump || (p.depth < 0) !== near || !p.pts.length) continue;
          actx2.moveTo(p.px, p.py);
          for (let n = 0; n < p.pts.length; n += 2) actx2.lineTo(p.pts[n], p.pts[n + 1]);
        }
        actx2.stroke();
      }
    }

    // Knots from beats and clicks glow white while they unravel
    actx2.strokeStyle = `hsla(${h + 30}, 60%, 90%, 0.6)`;
    actx2.lineWidth = 1.6;
    actx2.beginPath();
    for (const p of attr) {
      if (p.hot < 0.05 || p.fresh || p.jump || !p.pts.length) continue;
      actx2.moveTo(p.px, p.py);
      for (let n = 0; n < p.pts.length; n += 2) actx2.lineTo(p.pts[n], p.pts[n + 1]);
    }
    actx2.stroke();

    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(atrail, 0, 0, W, H);

    // Each click whirlpool shows as a faint ring that fades with its strength
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineWidth = 1.2;
    for (const F of attrForces) {
      const q = { s: F.P };
      project(q);
      const r = F.rad * attrScale;
      ctx.strokeStyle = `hsla(${h + 30}, 70%, 85%, ${0.3 * F.life})`;
      ctx.beginPath();
      ctx.arc(q.sx, q.sy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(q.sx, q.sy, r * 0.12, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Bright heads on the near side twinkle with the treble
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `hsla(${h + 20}, 70%, 85%, ${0.25 + mood.treble * 0.6 + attrShock * 0.3})`;
    ctx.beginPath();
    for (let i = 0; i < attr.length; i += 3) {
      const p = attr[i];
      if (p.depth > 0 || p.jump) continue;
      const r = 0.6 + (-p.depth) * 0.9 + attrShock;
      ctx.rect(p.sx - r, p.sy - r, r * 2, r * 2);
    }
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---------- Scene: Game of Life ----------
  // A life-like cellular automaton on a wrapping grid. Each time the scene
  // appears, one rule is picked at random (Bx/Sy: a dead cell is born with x
  // live neighbours, a live cell survives with y) and a small random seed is
  // placed in the centre to grow from there. The music sets how many
  // generations run per second and colours the columns like the bars, and
  // beats spark a few cells next to living ones. Click or drag to light
  // cells; the grid holds still while the pointer is down so you can draw.
  const lcan = document.createElement('canvas');
  const lctx = lcan.getContext('2d');
  const gridCan = document.createElement('canvas');
  let lifeCols = 0, lifeRows = 0, lifeCell = 12;
  let lifeCells = new Uint8Array(0), lifeNext = new Uint8Array(0);
  let lifeGlow = new Float32Array(0), lifeFlash = new Float32Array(0);
  let lifeHold = new Uint8Array(0);   // generations a lit cell is kept alive
  const LIFE_HOLD = 8;
  let lifeImg = null;
  let lifeRule = null;
  let lifeAcc = 0, lifeQuiet = 0, lifeLastSeed = 0;

  const LIFE_RULES = [
    { name: "Conway's Game of Life", rule: 'B3/S23' },
    { name: 'HighLife', rule: 'B36/S23' },
    { name: 'DryLife', rule: 'B37/S23' },
    { name: 'Pedestrian Life', rule: 'B38/S23' },
    { name: 'Day & Night', rule: 'B3678/S34678' },
    { name: 'Amoeba', rule: 'B357/S1358' },
    { name: 'Morley (Move)', rule: 'B368/S245' },
    { name: '2×2', rule: 'B36/S125' },
  ];
  // Turn "B36/S23" into bit masks: bit n set means n neighbours qualifies
  for (const r of LIFE_RULES) {
    const [b, s] = r.rule.slice(1).split('/S');
    r.born = [...b].reduce((m, d) => m | (1 << d), 0);
    r.survive = [...s].reduce((m, d) => m | (1 << d), 0);
  }

  function resizeLife() {
    lifeCell = Math.max(8, Math.round(Math.min(W, H) / 85));
    lifeCols = Math.max(1, Math.ceil(W / lifeCell));
    lifeRows = Math.max(1, Math.ceil(H / lifeCell));
    const n = lifeCols * lifeRows;
    lifeCells = new Uint8Array(n);
    lifeNext = new Uint8Array(n);
    lifeGlow = new Float32Array(n);
    lifeFlash = new Float32Array(n);
    lifeHold = new Uint8Array(n);
    lcan.width = lifeCols;
    lcan.height = lifeRows;
    lifeImg = lctx.createImageData(lifeCols, lifeRows);
    // Faint grid lines, drawn once, so the cells read as tiles
    gridCan.width = Math.max(1, Math.round(W));
    gridCan.height = Math.max(1, Math.round(H));
    const g = gridCan.getContext('2d');
    g.strokeStyle = 'rgba(0, 0, 0, 0.35)';
    g.lineWidth = 1;
    g.beginPath();
    for (let x = 0; x <= lifeCols; x++) { g.moveTo(x * lifeCell + 0.5, 0); g.lineTo(x * lifeCell + 0.5, H); }
    for (let y = 0; y <= lifeRows; y++) { g.moveTo(0, y * lifeCell + 0.5); g.lineTo(W, y * lifeCell + 0.5); }
    g.stroke();
    if (lifeRule) seedLife();
  }
  window.addEventListener('resize', resizeLife);
  resizeLife();

  // Run a 7×7 seed for a while on a small test grid and score it: it should
  // survive and keep changing, but stay sparse rather than flood the screen
  const TEST = 48;
  const testA = new Uint8Array(TEST * TEST), testB = new Uint8Array(TEST * TEST);
  function scoreSeed(seed) {
    let cur = testA, nxt = testB;
    cur.fill(0);
    const o = (TEST >> 1) - 3;
    for (let k = 0; k < 49; k++) if (seed[k]) cur[(o + ((k / 7) | 0)) * TEST + o + k % 7] = 1;
    const born = lifeRule.born, survive = lifeRule.survive;
    let pop = 0, changed = 0;
    for (let gen = 0; gen < 120; gen++) {
      pop = 0;
      changed = 0;
      for (let y = 1; y < TEST - 1; y++) {
        for (let x = 1; x < TEST - 1; x++) {
          const i = y * TEST + x;
          const n = cur[i - TEST - 1] + cur[i - TEST] + cur[i - TEST + 1] + cur[i - 1] + cur[i + 1] +
            cur[i + TEST - 1] + cur[i + TEST] + cur[i + TEST + 1];
          const alive = (cur[i] ? survive : born) >> n & 1;
          nxt[i] = alive;
          pop += alive;
          changed += alive !== cur[i];
        }
      }
      [cur, nxt] = [nxt, cur];
      if (!pop) return 0;
    }
    return 1 + Math.min(changed, 20) * 4 + Math.min(pop, 40) - Math.max(0, pop - 80) * 2;
  }

  // Clear the grid and drop a small, sparse seed in the centre: the best of a
  // few random tries, so it evolves instead of dying out or exploding
  function seedLife() {
    lifeCells.fill(0);
    lifeGlow.fill(0);
    lifeFlash.fill(0);
    lifeHold.fill(0);
    const dens = 0.3;
    let best = null, bestScore = -1;
    for (let tries = 0; tries < 12; tries++) {
      const seed = Array.from({ length: 49 }, () => (Math.random() < dens ? 1 : 0));
      const sc = scoreSeed(seed);
      if (sc > bestScore) { best = seed; bestScore = sc; }
    }
    const cx = (lifeCols >> 1) - 3, cy = (lifeRows >> 1) - 3;
    for (let k = 0; k < 49; k++) if (best[k]) setLifeCell(cx + k % 7, cy + ((k / 7) | 0), 1);
    lifeAcc = 0;
    lifeQuiet = 0;
  }

  function setLifeCell(x, y, on) {
    x = (x % lifeCols + lifeCols) % lifeCols;
    y = (y % lifeRows + lifeRows) % lifeRows;
    const i = y * lifeCols + x;
    lifeCells[i] = on;
    lifeGlow[i] = on;
    return i;
  }

  // Pick a rule at random (never the same one twice in a row) and reseed
  function pickLifeRule() {
    let r;
    do r = LIFE_RULES[(Math.random() * LIFE_RULES.length) | 0];
    while (r === lifeRule && LIFE_RULES.length > 1);
    lifeRule = r;
    seedLife();
    modelText.innerHTML = `<strong>${r.name}</strong><span>${r.rule}</span>`;
  }

  // Light the cell under the pointer. A click toggles it; a drag only lights.
  // A lit cell is kept alive for a few generations whatever the rule says, so
  // it has time to wake up its neighbours before it has to survive on its own.
  let lifeLastPainted = -1;
  function paintLife(px, py, toggle) {
    if (!lifeRule) return;
    const x = Math.floor(px / lifeCell), y = Math.floor(py / lifeCell);
    const i = y * lifeCols + x;
    if (x < 0 || y < 0 || x >= lifeCols || y >= lifeRows || (!toggle && i === lifeLastPainted)) return;
    lifeLastPainted = i;
    const on = toggle ? 1 - lifeCells[i] : 1;
    setLifeCell(x, y, on);
    lifeHold[i] = on ? LIFE_HOLD : 0;
    lifeFlash[i] = on;
  }

  // On a beat, a few living cells light up a random neighbour each
  function beatLife() {
    lifeLastSeed = performance.now() / 1000;
    const n = 1 + Math.round(mood.level * 2);
    for (let k = 0, tries = 0; k < n && tries < 400; tries++) {
      const i = (Math.random() * lifeCells.length) | 0;
      if (!lifeCells[i]) continue;
      const x = i % lifeCols, y = (i / lifeCols) | 0;
      const j = setLifeCell(x + ((Math.random() * 3) | 0) - 1, y + ((Math.random() * 3) | 0) - 1, 1);
      lifeFlash[j] = 0.6;
      k++;
    }
  }

  function stepLife() {
    const C = lifeCols, R = lifeRows, cur = lifeCells, nxt = lifeNext, hold = lifeHold;
    const born = lifeRule.born, survive = lifeRule.survive;
    let pop = 0;
    for (let y = 0; y < R; y++) {
      const up = ((y + R - 1) % R) * C, row = y * C, dn = ((y + 1) % R) * C;
      for (let x = 0; x < C; x++) {
        const l = x === 0 ? C - 1 : x - 1, r = x === C - 1 ? 0 : x + 1;
        const n = cur[up + l] + cur[up + x] + cur[up + r] + cur[row + l] + cur[row + r] +
          cur[dn + l] + cur[dn + x] + cur[dn + r];
        let alive = (cur[row + x] ? survive : born) >> n & 1;
        if (hold[row + x]) { hold[row + x]--; alive = 1; }
        nxt[row + x] = alive;
        pop += alive;
      }
    }
    lifeNext = cur;
    lifeCells = nxt;
    return pop;
  }

  function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360;
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = (t) => {
      t = (t + 1) % 1;
      return t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
    };
    return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
  }

  function updateAndDrawLife(t, dt) {
    if (!lifeRule) return;
    const live = isLive();

    // Louder music runs more generations per second. Hold still while the
    // pointer is down so cells can be drawn before they start evolving.
    if (!pointerDown) lifeAcc += dt * (2 + mood.level * 4);
    let steps = 0;
    while (lifeAcc >= 1 && steps < 3) {
      lifeAcc -= 1;
      steps++;
      const pop = stepLife();
      // If everything dies, start again from a fresh seed in the centre
      if (pop === 0) lifeQuiet++;
      else lifeQuiet = 0;
      if (lifeQuiet > 8) seedLife();
      // Keep it sparse: if the pattern takes over the screen, start again
      if (pop > lifeCells.length * 0.15) seedLife();
    }
    if (lifeAcc >= 1) lifeAcc = 0;
    // Without beats (quiet passage or no music), still spark now and then
    if (!pointerDown && t - lastBeat > 6 && t - lifeLastSeed > 6) beatLife();

    // Each column takes the colour of the bar at the same distance from the centre
    const h = hue + tone * 140;
    const colRgb = new Array(lifeCols), colE = new Float32Array(lifeCols);
    for (let x = 0; x < lifeCols; x++) {
      const k = Math.min(BARS - 1, Math.floor(Math.abs((x + 0.5) / lifeCols - 0.5) * 2 * BARS));
      const e = live ? bars[k] : 0.05;
      colE[x] = e;
      colRgb[x] = hslToRgb(h - 40 + (k / BARS) * 110, 0.8, 0.5 + e * 0.25);
    }

    const fade = Math.exp(-dt * 2), flashFade = Math.exp(-dt * 0.8);
    const data = lifeImg.data;
    for (let y = 0, i = 0; y < lifeRows; y++) {
      for (let x = 0; x < lifeCols; x++, i++) {
        const g = lifeCells[i] ? 1 : lifeGlow[i] * fade;
        lifeGlow[i] = g;
        // Cells you lit (or a beat sparked) start out white-hot and cool to their colour
        const fl = lifeFlash[i];
        if (fl) lifeFlash[i] = fl > 0.01 ? fl * flashFade : 0;
        const c = colRgb[x], o = i * 4;
        data[o] = c[0] + (255 - c[0]) * fl;
        data[o + 1] = c[1] + (255 - c[1]) * fl;
        data[o + 2] = c[2] + (255 - c[2]) * fl;
        data[o + 3] = Math.max(lifeCells[i] ? 200 + colE[x] * 55 : g * 110, fl * 255);
      }
    }
    lctx.putImageData(lifeImg, 0, 0);

    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(lcan, 0, 0, lifeCols * lifeCell, lifeRows * lifeCell);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(gridCan, 0, 0, W, H);
  }

  // ---------- Scene: L-system garden ----------
  // An L-system grows a string by rewriting: start from an axiom and, each
  // round, replace every symbol by its rule (F → FF, X → F+[[X]-X]-F[-FX]+X…).
  // A turtle then draws the string: F/G draw a step forward, f moves without
  // drawing, + and − turn by the angle δ, [ and ] start and end a branch, and
  // | turns round. Other letters only steer the rewriting. Several rules for
  // one symbol, with probabilities, make it stochastic: every plant differs.
  // The drawing grows by distance from the root (trunk first, then all the
  // branches together), sways, then fades and grows again. Loudness sets the
  // growth speed, the bass is the wind, the mids bend δ, the treble makes the
  // blossoms at the tips twinkle, and beats shake petals loose. A click plants
  // a seed there; a drag blows a gust. Rules can be typed in the Tune panel.
  const LSYS_MAX_SEG = 14000;
  const LSYS_BINS = 6;
  const LSYS_PRESETS = [
    { name: 'Fractal plant', kind: 'plant', axiom: 'X', rules: 'X -> F+[[X]-X]-F[-FX]+X\nF -> FF', angle: 25, n: 5 },
    { name: 'Bushy tree', kind: 'plant', axiom: 'F', rules: 'F -> FF+[+F-F-F]-[-F+F+F]', angle: 22.5, n: 4 },
    { name: 'Stochastic weed', kind: 'plant', axiom: 'F', rules: 'F -> F[+F]F[-F]F (0.34)\nF -> F[+F]F (0.33)\nF -> F[-F]F (0.33)', angle: 25.7, n: 5 },
    { name: 'Swaying grass', kind: 'plant', axiom: 'X', rules: 'X -> F[+X]F[-X]+X\nF -> FF', angle: 20, n: 6 },
    { name: 'Koch snowflake', kind: 'curve', axiom: 'F--F--F', rules: 'F -> F+F--F+F', angle: 60, n: 4 },
    { name: 'Dragon curve', kind: 'curve', axiom: 'FX', rules: 'X -> X+YF+\nY -> -FX-Y', angle: 90, n: 12 },
    { name: 'Sierpiński arrowhead', kind: 'curve', axiom: 'XF', rules: 'X -> YF+XF+Y\nY -> XF-YF-X', angle: 60, n: 7 },
    { name: 'Hilbert curve', kind: 'curve', axiom: 'A', rules: 'A -> +BF-AFA-FB+\nB -> -AF+BFB+FA-', angle: 90, n: 5 },
  ];

  // Read "axiom: X" plus rules like "F -> FF" or "F -> F[+F]F (0.3)"
  function parseLSystem(text) {
    let axiom = null;
    const rules = new Map();
    for (const raw of text.split('\n')) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const am = line.match(/^(?:axiom|start|ω)\s*[:=]\s*(.+)$/i);
      if (am) { axiom = am[1].replace(/\s+/g, '').replace(/−/g, '-'); continue; }
      const rm = line.match(/^(\S)\s*(?:->|→|=>|=)\s*(.*?)(?:\s*\(\s*(\d*\.?\d+)\s*\))?$/);
      if (!rm) throw new Error(`Cannot read "${line}". Write rules like  F -> FF`);
      const [, ch, rep, prob] = rm;
      if (!rules.has(ch)) rules.set(ch, []);
      rules.get(ch).push({ s: rep.replace(/\s+/g, '').replace(/−/g, '-'), p: prob ? +prob : 1 });
    }
    if (!axiom) throw new Error('Add a start line, for example  axiom: F');
    for (const list of rules.values()) {
      const total = list.reduce((a, r) => a + r.p, 0) || 1;
      let c = 0;
      for (const r of list) { c += r.p / total; r.c = c; }
    }
    return { axiom, rules };
  }

  // Rewrite n rounds, stopping early if the drawing would pass LSYS_MAX_SEG
  // steps. Returns the string and the number of rounds actually used.
  function expandLSystem(sys, n) {
    const draws = (str) => { let k = 0; for (let i = 0; i < str.length; i++) if (str[i] === 'F' || str[i] === 'G') k++; return k; };
    let s = sys.axiom, used = 0;
    for (let it = 0; it < n; it++) {
      const out = [];
      let len = 0;
      for (let i = 0; i < s.length && len <= 600000; i++) {
        const list = sys.rules.get(s[i]);
        let r = s[i];
        if (list) {
          if (list.length === 1) r = list[0].s;
          else { const u = Math.random(); r = (list.find((x) => u <= x.c) || list[list.length - 1]).s; }
        }
        out.push(r);
        len += r.length;
      }
      if (len > 600000) break;
      const next = out.join('');
      if (draws(next) > LSYS_MAX_SEG) break;
      s = next;
      used = it + 1;
    }
    return { str: s, used };
  }

  // Turn the string into turtle commands, and work out for every drawn step
  // its distance from the root, its branch depth, and whether it ends a branch
  function compileLSystem(str) {
    const ops = [], jit = [];
    for (const ch of str) {
      const o = ch === 'F' || ch === 'G' ? 1 : ch === 'f' ? 2 : ch === '+' ? 3 : ch === '-' ? 4 : ch === '[' ? 5 : ch === ']' ? 6 : ch === '|' ? 7 : 0;
      if (o) { ops.push(o); jit.push(Math.random() * 2 - 1); }
    }
    let nSeg = 0;
    for (const o of ops) if (o === 1) nSeg++;
    const d0 = new Float32Array(nSeg), dep = new Uint8Array(nSeg), tip = new Uint8Array(nSeg);
    const par = new Int32Array(nSeg);   // the step this one grows from (−1 = the root)
    let dist = 0, depth = 0, k = 0, maxDist = 0, tips = 0, last = -1;
    const st = [];
    for (let i = 0; i < ops.length; i++) {
      const o = ops[i];
      if (o === 1) {
        d0[k] = dist;
        dep[k] = Math.min(255, depth);
        par[k] = last;
        last = k;
        let j = i + 1;
        while (j < ops.length && (ops[j] === 3 || ops[j] === 4 || ops[j] === 7)) j++;
        if (j >= ops.length || ops[j] === 6) { tip[k] = 1; tips++; }
        k++;
      }
      if (o === 1 || o === 2) { dist += 1; if (dist > maxDist) maxDist = dist; }
      else if (o === 5) { st.push(dist, depth, last); depth++; }
      else if (o === 6 && st.length) { last = st.pop(); depth = st.pop(); dist = st.pop(); }
    }
    // How many steps follow each step before its branch closes: what a touch
    // there would cut off. Only twigs (small numbers) can be stopped.
    const rem = new Int32Array(nSeg);
    const open = [[]];
    let kk = 0;
    for (let i = 0; i < ops.length; i++) {
      const o = ops[i];
      if (o === 1) { open[open.length - 1].push(kk); kk++; }
      else if (o === 5) open.push([]);
      else if (o === 6 && open.length > 1) { for (const s of open.pop()) rem[s] = kk - s - 1; }
    }
    for (const list of open) for (const s of list) rem[s] = nSeg - s - 1;
    // A curve without branches has no tips: put blossoms at random points
    if (tips < nSeg * 0.005) for (let s = 0; s < nSeg; s++) tip[s] = Math.random() < 0.02 ? 1 : 0;
    return { ops: Uint8Array.from(ops), jit: Float32Array.from(jit), nSeg, d0, dep, tip, par, rem, maxDist: maxDist || 1 };
  }

  // Walk the turtle. v: start x, y, heading h, step length len, turn angle ang
  // (radians), turn randomness J, wind bend (plants), wave (curves), growth G,
  // and block (steps where the branch hit another plant and stopped).
  // emit(bin, x0, y0, x1, y1, k) gets every visible step, tip(x, y, k) every
  // grown tip, knot(x, y) every place a branch stopped against another plant.
  // Steps beyond the growth front, or past a block, are skipped until their
  // branch closes.
  function walkLSystem(c, v, emit, tip, knot) {
    const ops = c.ops, jit = c.jit, d0 = c.d0, dep = c.dep, tips = c.tip, nSeg = c.nSeg;
    const block = v.block;
    let x = v.x, y = v.y, h = v.h, depth = 0, k = 0, hidden = -1;
    const st = [];
    const bendK = (v.bend || 0) / c.maxDist;
    for (let i = 0; i < ops.length; i++) {
      const op = ops[i];
      if (op === 5) {
        if (hidden < 0) st.push(x, y, h);
        depth++;
        continue;
      }
      if (op === 6) {
        depth--;
        if (hidden >= 0) { if (depth < hidden) hidden = -1; else continue; }
        if (st.length) { h = st.pop(); y = st.pop(); x = st.pop(); }
        continue;
      }
      if (hidden >= 0) { if (op === 1) k++; continue; }
      if (op === 3) h += v.ang * (1 + v.J * jit[i]);
      else if (op === 4) h -= v.ang * (1 + v.J * jit[i]);
      else if (op === 7) h += Math.PI;
      else if (op === 2) { x += Math.cos(h) * v.len; y += Math.sin(h) * v.len; }
      else {
        if (d0[k] >= v.G) { hidden = depth; k++; continue; }
        if (bendK) h += bendK * (1 + dep[k]);
        if (v.waveA) h += v.waveA * Math.sin(k * v.waveK - v.wavePh);
        const nx = x + Math.cos(h) * v.len, ny = y + Math.sin(h) * v.len;
        const f = Math.min(1, v.G - d0[k]);
        const bin = v.plant ? Math.min(LSYS_BINS - 1, dep[k]) : Math.min(LSYS_BINS - 1, ((k / nSeg) * LSYS_BINS) | 0);
        emit(bin, x, y, x + (nx - x) * f, y + (ny - y) * f, k);
        if (block && block[k] && f >= 1) {
          // This branch touched another branch here: it stops growing
          if (knot) knot(nx, ny);
          hidden = depth;
          k++;
          continue;
        }
        if (tips[k] && f >= 1 && tip) tip(nx, ny, k);
        x = nx; y = ny;
        k++;
      }
    }
  }

  let lsysPreset = null, lsysSys = null, lsysName = '', lsysText = '', lsysKind = 'plant';
  let lsysAngle = 25, lsysN = 5, lsysJ = 0.1, lsysWind = 0.8, lsysSize = 1;
  let lsysK = 3;                     // plants around the centre
  let lsysBase = 0, lsysSpin = 0;    // angle of the first plant, and the slow turn of the whole ring
  let lsysHold = 20, lsysNextId = 1;
  let lsysMusicAng = true, lsysMusicWind = true;
  let lsysAngLive = 25, lsysWindLive = 0, lsysGust = 0, lsysSpurt = 0, lsysMidAvg = 0, lsysInfoAt = 0;
  const plants = [], petals = [], lsysTips = [], lsysKnots = [];
  const lsysBuf = Array.from({ length: LSYS_BINS }, () => []);
  const lsysRadial = () => lsysKind === 'plant';   // every plant grows out from the centre
  const lsysR0 = () => 0.06 * Math.min(W, H) * lsysSize;   // radius of the root disc

  // Touch detection: every frame the drawn points of all plants go into a
  // spatial hash, and each growing tip checks for a point of another plant
  // within reach. Typed arrays with linked lists keep this fast.
  const LG_SIZE = 1 << 15;
  const lgHead = new Int32Array(LG_SIZE);
  let lgCap = 1 << 15, lgN = 0;
  let lgX = new Float32Array(lgCap), lgY = new Float32Array(lgCap), lgOwn = new Int32Array(lgCap), lgSeg = new Int32Array(lgCap), lgAng = new Float32Array(lgCap), lgNext = new Int32Array(lgCap);
  let lgCell = 4;
  const lgHash = (ix, iy) => (Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663)) & (LG_SIZE - 1);
  function lgAdd(x, y, own, seg, ang) {
    if (lgN >= lgCap) {
      lgCap *= 2;
      const grow = (a, T) => { const b = new T(lgCap); b.set(a); return b; };
      lgX = grow(lgX, Float32Array); lgY = grow(lgY, Float32Array); lgOwn = grow(lgOwn, Int32Array); lgSeg = grow(lgSeg, Int32Array); lgAng = grow(lgAng, Float32Array); lgNext = grow(lgNext, Int32Array);
    }
    const hc = lgHash(Math.floor(x / lgCell), Math.floor(y / lgCell));
    lgX[lgN] = x; lgY[lgN] = y; lgOwn[lgN] = own; lgSeg[lgN] = seg; lgAng[lgN] = ang;
    lgNext[lgN] = lgHead[hc];
    lgHead[hc] = lgN++;
  }
  // Two steps of one plant are close relatives if one is within a few
  // generations of the other, or they share a near ancestor (a fork).
  // Within one plant only a real crossing counts: the classic rules draw
  // some branches exactly over others, and those overlaps are not touches.
  const lgAnc = new Int32Array(6);
  function lgRelated(par, a, b) {
    let n = 0;
    for (let s = a; s >= 0 && n < 6; s = par[s]) lgAnc[n++] = s;
    for (let s = b, m = 0; s >= 0 && m < 6; s = par[s], m++) for (let i = 0; i < n; i++) if (lgAnc[i] === s) return true;
    return false;
  }
  function lgTouches(x, y, own, seg, par, r, ang) {
    const cx = Math.floor(x / lgCell), cy = Math.floor(y / lgCell), r2 = r * r;
    for (let ix = cx - 1; ix <= cx + 1; ix++) {
      for (let iy = cy - 1; iy <= cy + 1; iy++) {
        for (let j = lgHead[lgHash(ix, iy)]; j >= 0; j = lgNext[j]) {
          const dx = lgX[j] - x, dy = lgY[j] - y;
          if (dx * dx + dy * dy >= r2) continue;
          if (lgOwn[j] !== own) return true;
          if (Math.abs(Math.sin(lgAng[j] - ang)) > 0.45 && !lgRelated(par, seg, lgSeg[j])) return true;
        }
      }
    }
    return false;
  }

  // Size and place a plant so it fits. Each main plant reaches from the root
  // disc in the centre to near the edge of a circle; seeds are smaller and
  // grow away from the centre from where you clicked. Curves are centred.
  function fitPlant(p) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const grow = (x, y) => { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; };
    const plant = lsysKind === 'plant';
    walkLSystem(p.c, { x: 0, y: 0, h: plant ? -Math.PI / 2 : p.rot, len: 1, ang: lsysAngle * Math.PI / 180 * p.angJit, J: lsysJ, G: Infinity, plant },
      (b, x0, y0, x1, y1) => { grow(x0, y0); grow(x1, y1); });
    if (!isFinite(minX)) { minX = minY = 0; maxX = maxY = 1; }
    const bw = Math.max(1e-6, maxX - minX), bh = Math.max(1e-6, maxY - minY);
    if (plant && p.main && lsysRadial()) {
      p.len = (0.47 * Math.min(W, H) - lsysR0()) / Math.max(1e-6, -minY) * lsysSize;
    } else if (plant) {
      const s = (p.main ? Math.min(0.8 * H / bh, 0.9 * W / bw) : Math.min(0.36 * H / bh, 0.36 * W / bw)) * lsysSize;
      p.len = s;
      p.x = p.main ? W / 2 - (minX + maxX) / 2 * s : p.ax;
      p.y = p.main ? H * 0.95 - maxY * s : p.ay;
    } else {
      const s = (p.main ? 0.78 : 0.34) * Math.min(W, H) / Math.max(bw, bh) * lsysSize;
      p.len = s;
      p.x = (p.main ? W / 2 : p.ax) - (minX + maxX) / 2 * s;
      p.y = (p.main ? H / 2 : p.ay) - (minY + maxY) / 2 * s;
    }
  }
  // A plant. A main plant grows outward from the root disc along `dir`; a
  // seed grows away from the centre, starting where you clicked.
  function makePlant(main, ax, ay, dir = 0) {
    const n = main ? lsysN : Math.max(1, lsysN - 1);
    const { str, used } = expandLSystem(lsysSys, n);
    const c = compileLSystem(str);
    const plant = lsysKind === 'plant';
    const p = {
      id: lsysNextId++, c, used, main, ax, ay, dir,
      block: new Uint8Array(c.nSeg),
      rot: plant ? 0 : Math.random() * Math.PI * 2,
      angJit: plant && !lsysRadial() ? 1 + (Math.random() * 2 - 1) * 0.06 : 1,
      G: 0, phase: 'grow', alpha: 1, hold: main ? lsysHold : 18 + Math.random() * 10,
    };
    p.h0 = !plant ? p.rot : lsysRadial() && !main ? Math.atan2(ay - H / 2, ax - W / 2) : -Math.PI / 2;
    fitPlant(p);
    return p;
  }
  // The main plant, or the ring of main plants, all growing together
  function addMainPlants() {
    lsysHold = 18 + Math.random() * 10;
    if (lsysRadial()) for (let i = 0; i < lsysK; i++) plants.push(makePlant(true, 0, 0, lsysBase + (i * 2 * Math.PI) / lsysK));
    else plants.push(makePlant(true));
  }
  function regrowPlants() {
    const old = plants.splice(0);
    addMainPlants();
    for (const p of old) if (!p.main) plants.push(makePlant(false, p.ax, p.ay));
  }
  function refitPlants() { for (const p of plants) fitPlant(p); }
  window.addEventListener('resize', () => { if (plants.length) refitPlants(); });

  const escHtml = (s) => s.replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
  function lsysLabel() {
    const lines = lsysText.split('\n').map((l) => l.trim()).filter(Boolean);
    modelText.innerHTML = `<strong>${escHtml(lsysName)}</strong>` +
      lines.map((l) => `<span>${escHtml(l)}</span>`).join('') + '<span id="lsysInfo"></span>';
    lsysInfoAt = 0;
  }

  function randomizeLSystem() {
    const base = lsysPreset ? lsysPreset.angle : lsysAngle;
    lsysAngle = Math.round(base * (0.9 + Math.random() * 0.2) * 10) / 10;
    lsysJ = lsysKind === 'plant' ? Math.round((0.04 + Math.random() * 0.14) * 100) / 100 : 0;
    lsysWind = Math.round((0.5 + Math.random() * 0.7) * 100) / 100;
    lsysBase = Math.random() * Math.PI * 2;
    lsysMusicAng = lsysMusicWind = true;
    regrowPlants();
  }
  function lsysSpec() {
    const main = () => plants.find((p) => p.main);
    const rows = [
      {
        sym: 'δ', desc: 'turning angle in degrees (mid frequencies)', lo: 5, hi: 120, dp: 1,
        get: () => lsysAngle, set: (v) => { lsysAngle = v; refitPlants(); }, live: () => lsysAngLive,
        music: { get: () => lsysMusicAng, set: (on) => { lsysMusicAng = on; } },
      },
      {
        sym: 'n', desc: 'rewriting rounds', lo: 1, hi: 14, dp: 0,
        get: () => lsysN, set: (v) => { if (Math.round(v) !== lsysN) { lsysN = Math.round(v); regrowPlants(); } },
        live: () => main()?.used ?? lsysN,
        noteFn: () => {
          const m = main();
          if (!m) return '';
          return m.used < lsysN
            ? `drawn with ${m.used} rounds: more would pass ${LSYS_MAX_SEG.toLocaleString()} steps`
            : `${m.c.nSeg.toLocaleString()} steps per plant`;
        },
      },
    ];
    if (lsysKind === 'plant') {
      rows.push({
        sym: 'k', desc: 'plants around the centre', lo: 1, hi: 6, dp: 0,
        get: () => lsysK, set: (v) => { if (Math.round(v) !== lsysK) { lsysK = Math.round(v); regrowPlants(); } },
        live: () => lsysK,
      });
    }
    rows.push(
      {
        sym: 'J', desc: 'randomness of each turn', lo: 0, hi: 0.5, dp: 2,
        get: () => lsysJ, set: (v) => { lsysJ = v; refitPlants(); }, live: () => lsysJ,
      },
      {
        sym: 'w', desc: lsysKind === 'plant' ? 'wind strength (bass); around the centre it swirls' : 'wave strength (bass)', lo: 0, hi: 2, dp: 2,
        get: () => lsysWind, set: (v) => { lsysWind = v; }, live: () => lsysWindLive + lsysGust,
        music: { get: () => lsysMusicWind, set: (on) => { lsysMusicWind = on; } },
      },
      {
        sym: 's', desc: 'size', lo: 0.3, hi: 1.3, dp: 2,
        get: () => lsysSize, set: (v) => { lsysSize = v; refitPlants(); }, live: () => lsysSize,
      },
      {
        type: 'text', desc: 'Rules: a start line, then one rule per line. Add (0.5) after a rule to give it a probability.',
        get: () => lsysText,
        set: (text) => {
          let sys;
          try { sys = parseLSystem(text); } catch (err) { return err.message; }
          lsysSys = sys;
          lsysText = text.trim();
          if (!lsysPreset || lsysText !== `axiom: ${lsysPreset.axiom}\n${lsysPreset.rules}`) lsysName = 'Your L-system';
          regrowPlants();
          lsysLabel();
          return null;
        },
      },
    );
    return { params: rows, randomize: randomizeLSystem };
  }

  // Pick a system at random (never the same twice in a row) and grow it.
  // Plants grow as a ring of 3–4 round a root disc in the centre; curves are
  // drawn in the centre.
  function pickLSystem() {
    let pr;
    do pr = LSYS_PRESETS[(Math.random() * LSYS_PRESETS.length) | 0];
    while (pr === lsysPreset && LSYS_PRESETS.length > 1);
    lsysPreset = pr;
    lsysName = pr.name;
    lsysKind = pr.kind;
    lsysText = `axiom: ${pr.axiom}\n${pr.rules}`;
    lsysSys = parseLSystem(lsysText);
    lsysN = pr.n;
    lsysK = pr.kind === 'plant' ? 3 + (Math.random() < 0.5 ? 1 : 0) : 1;
    lsysSize = 1;
    lsysSpin = 0;
    plants.length = 0;
    petals.length = 0;
    lsysMidAvg = mood.mid;
    randomizeLSystem();
    lsysLabel();
    setTuneSpec(lsysSpec());
  }

  // Beat: a growth spurt, and petals shaken loose from the blossoms
  function beatLSystem() {
    lsysSpurt = Math.min(1.5, lsysSpurt + 0.6);
    const n = Math.min(lsysTips.length / 3, 12 + Math.round(mood.level * 25));
    for (let i = 0; i < n; i++) {
      const j = ((Math.random() * lsysTips.length / 3) | 0) * 3;
      petals.push({ x: lsysTips[j], y: lsysTips[j + 1], vx: (Math.random() - 0.5) * 30, vy: -15 - Math.random() * 25, life: 1, r: 1.5 + Math.random() * 2.5, ph: Math.random() * 6 });
    }
    if (petals.length > 500) petals.splice(0, petals.length - 500);
  }
  // Click: plant a seed that grows a smaller copy there (at most four)
  function plantSeedAt(x, y) {
    if (!lsysSys) return;
    const seeds = plants.filter((p) => !p.main);
    if (seeds.length >= 4) plants.splice(plants.indexOf(seeds[0]), 1);
    plants.push(makePlant(false, x, y));
  }
  function gustLSystem(dx) {
    lsysGust = Math.max(-3, Math.min(3, lsysGust + dx * 0.01));
  }

  function updateAndDrawLSystem(t, dt) {
    if (!lsysSys) return;
    const live = isLive();
    const h = hue + tone * 140;
    const plant = lsysKind === 'plant';
    const radial = lsysRadial();
    lsysSpurt = Math.max(0, lsysSpurt - dt * 0.8);
    lsysGust *= Math.exp(-1.2 * dt);

    // Mids bend δ (against their running average, up to ±25%)
    lsysMidAvg = follow(lsysMidAvg, live ? mood.mid : 0, 0.25, 0.2, dt);
    const bendA = live ? Math.max(-0.25, Math.min(0.25, 1.5 * (mood.mid - lsysMidAvg))) : 0;
    lsysAngLive = lsysMusicAng ? lsysAngle * (1 + bendA + 0.03 * Math.sin(t * 0.4)) : lsysAngle;
    // Wind: a gentle breeze, gusts from the bass, and gusts you drag in.
    // Around the centre every branch bends the same way round: a swirl.
    const breeze = 0.35 * Math.sin(t * 0.5) + 0.2 * Math.sin(t * 1.3 + 1);
    lsysWindLive = lsysWind * (lsysMusicWind
      ? breeze + (live ? 1.4 * mood.bass * (0.7 + 0.3 * Math.sin(t * 2.1)) : 0)
      : breeze);
    const wind = lsysWindLive + lsysGust;
    // The ring turns slowly, faster when the music is louder
    lsysSpin += dt * (0.02 + mood.level * 0.08);

    if (t - lsysInfoAt > 0.15) {
      lsysInfoAt = t;
      const el = document.getElementById('lsysInfo');
      const m = plants.find((p) => p.main);
      if (el && m) {
        el.textContent = `n = ${m.used},  δ = ${lsysAngLive.toFixed(1)}°,  ${m.c.nSeg.toLocaleString()} steps` +
          (radial ? `,  ${lsysK} plants round the centre` : '');
      }
    }

    // Each depth (trunk → twigs) or each stretch of a curve follows one part of the spectrum
    const energy = [];
    for (let g = 0; g < LSYS_BINS; g++) {
      const lo = Math.floor((g / LSYS_BINS) * BARS), hi = Math.floor(((g + 1) / LSYS_BINS) * BARS);
      let sum = 0;
      for (let i = lo; i < hi; i++) sum += bars[i];
      energy.push(live ? sum / (hi - lo) : 0.05);
    }

    // Grow, hold, fade. When the main plants have faded, they grow again together.
    const rate = 0.6 + mood.level * 1.6 + lsysSpurt;
    for (let pi = plants.length - 1; pi >= 0; pi--) {
      const p = plants[pi];
      if (p.phase === 'grow') {
        p.G += (p.c.maxDist / 14) * rate * dt;
        if (p.G >= p.c.maxDist + 1) p.phase = 'hold';
      } else if (p.phase === 'hold') {
        p.hold -= dt;
        if (p.hold <= 0) p.phase = 'fade';
      } else {
        p.alpha -= dt / 3;
        if (p.alpha <= 0) plants.splice(pi, 1);
      }
    }
    if (!plants.some((p) => p.main)) addMainPlants();

    // Touching only matters while something grows next to something else
    const touching = plant && plants.some((p) => p.phase === 'grow');
    if (touching) {
      lgHead.fill(-1);
      lgN = 0;
      lgCell = Math.max(3, 0.7 * Math.max(...plants.map((p) => p.len)));
    }
    const front = [];

    // The root disc in the centre, pulsing with the bass
    const r0 = lsysR0();
    if (radial) {
      const rr = r0 * (0.85 + mood.bass * 0.15 + lsysSpurt * 0.05);
      const g = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, rr * 1.6);
      g.addColorStop(0, `hsla(${h - 60}, 70%, ${55 + mood.bass * 20}%, 0.95)`);
      g.addColorStop(0.6, `hsla(${h - 50}, 60%, 40%, 0.6)`);
      g.addColorStop(1, `hsla(${h - 40}, 60%, 30%, 0)`);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, rr * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }

    lsysTips.length = 0;
    lsysKnots.length = 0;
    for (const p of plants) {
      for (const b of lsysBuf) b.length = 0;
      let x = p.x, y = p.y, h0 = p.h0;
      if (radial && p.main) {
        const a = p.dir + lsysSpin;
        x = W / 2 + Math.cos(a) * r0;
        y = H / 2 + Math.sin(a) * r0;
        h0 = a;
      }
      const waveK = (2 * Math.PI * 3) / Math.max(1, p.c.nSeg);
      const tipStart = lsysTips.length;
      const growing = touching && p.phase === 'grow';
      const d0 = p.c.d0, G = p.G, id = p.id;
      walkLSystem(p.c, {
        x, y, h: h0, len: p.len,
        ang: lsysAngLive * Math.PI / 180 * p.angJit, J: lsysJ, G, plant, block: p.block,
        bend: plant ? 0.18 * wind : 0,
        waveA: plant ? 0 : (0.05 + 0.2 * Math.min(2, Math.abs(wind))) * waveK, waveK, wavePh: t * 1.5,
      }, (b, x0, y0, x1, y1, k) => {
        lsysBuf[b].push(x0, y0, x1, y1);
        if (touching) {
          const sa = Math.atan2(y1 - y0, x1 - x0);
          lgAdd(x1, y1, id, k, sa);
          lgAdd((x0 + x1) / 2, (y0 + y1) / 2, id, k, sa);
          if (growing && d0[k] >= G - 1.5) front.push(p, k, x1, y1, sa);
        }
      },
      (tx, ty, k) => { if (lsysTips.length - tipStart < 1800) lsysTips.push(tx, ty, k); },
      (kx, ky) => { if (lsysKnots.length < 1200) lsysKnots.push(kx, ky); });

      ctx.globalCompositeOperation = 'source-over';
      ctx.lineCap = 'round';
      ctx.globalAlpha = Math.max(0, p.alpha);
      for (let b = 0; b < LSYS_BINS; b++) {
        const buf = lsysBuf[b];
        if (!buf.length) continue;
        const e = energy[b];
        ctx.lineWidth = plant ? Math.max(0.6, Math.min(7, p.len * 0.45 * Math.pow(0.68, b))) : 1.4;
        ctx.strokeStyle = plant
          ? `hsla(${h - 60 + b * 22}, ${55 + e * 30}%, ${40 + b * 6 + e * 22}%, 0.9)`
          : `hsla(${h - 50 + b * 20}, 80%, ${60 + e * 22}%, 0.85)`;
        ctx.beginPath();
        for (let i = 0; i < buf.length; i += 4) { ctx.moveTo(buf[i], buf[i + 1]); ctx.lineTo(buf[i + 2], buf[i + 3]); }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // A growing twig that reaches another branch (of another plant, or a
    // branch of its own plant that is not a close relative) stops there for
    // good. Thick limbs, which carry much more growth, push past.
    for (let i = 0; i < front.length; i += 5) {
      const p = front[i], k = front[i + 1];
      if (!p.block[k] && p.c.rem[k] <= Math.max(12, p.c.nSeg * 0.006) && lgTouches(front[i + 2], front[i + 3], p.id, k, p.c.par, Math.max(2.5, 0.6 * p.len), front[i + 4])) p.block[k] = 1;
    }

    ctx.globalCompositeOperation = 'lighter';
    // Knots where branches met glow, pulse with the bass and flash on beats
    if (lsysKnots.length) {
      ctx.fillStyle = `hsl(${h + 60}, 90%, 78%)`;
      const kr = 2 + mood.bass * 3 + lsysSpurt * 3;
      ctx.globalAlpha = 0.55 + lsysSpurt * 0.3;
      ctx.beginPath();
      for (let i = 0; i < lsysKnots.length; i += 2) {
        ctx.moveTo(lsysKnots[i] + kr, lsysKnots[i + 1]);
        ctx.arc(lsysKnots[i], lsysKnots[i + 1], kr, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    // Blossoms at the tips twinkle with the treble
    ctx.fillStyle = `hsl(${h + 140}, 85%, 75%)`;
    const nt = lsysTips.length / 3;
    const stride = Math.max(1, Math.ceil(nt / 500));
    const br = 1.2 + mood.treble * 2.5;
    for (let i = 0; i < nt; i += stride) {
      const x = lsysTips[i * 3], y = lsysTips[i * 3 + 1], k = lsysTips[i * 3 + 2];
      ctx.globalAlpha = 0.25 + 0.6 * (0.5 + 0.5 * Math.sin(t * 3 * (1 + mood.treble * 2) + k * 1.7));
      ctx.beginPath();
      ctx.arc(x, y, br, 0, Math.PI * 2);
      ctx.fill();
    }
    // Petals drift off with the wind and fall
    for (let i = petals.length - 1; i >= 0; i--) {
      const q = petals[i];
      q.vx += (wind * 60 - q.vx) * 0.6 * dt;
      q.vy += 22 * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.life -= dt / 4;
      if (q.life <= 0 || q.y > H + 10) { petals.splice(i, 1); continue; }
      ctx.globalAlpha = q.life * 0.9;
      ctx.beginPath();
      ctx.ellipse(q.x, q.y, q.r, q.r * 0.55, t * 2 + q.ph, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---------- Scene selection ----------
  // Each page load and each new song picks one of the backgrounds at random
  const SCENES = ['glass', 'flow', 'dust', 'brownian', 'attractor', 'life', 'lsys'];
  let scene = 'glass';
  function setScene(name) {
    scene = name;
    if (name === 'flow') tctx.clearRect(0, 0, trail.width, trail.height);
    if (name === 'brownian') pickBrownianModel();
    if (name === 'life') pickLifeRule();
    if (name === 'attractor') pickAttractor();
    if (name === 'lsys') pickLSystem();
    if (name !== 'brownian' && name !== 'attractor' && name !== 'lsys') setTuneSpec(null);
    modelLabel.classList.toggle('show', name === 'brownian' || name === 'life' || name === 'attractor' || name === 'lsys');
  }
  // The refresh button (and M) swaps the equation or rule but keeps the scene
  function refreshModel() {
    if (scene === 'brownian') pickBrownianModel();
    else if (scene === 'life') pickLifeRule();
    else if (scene === 'attractor') pickAttractor();
    else if (scene === 'lsys') pickLSystem();
  }
  $('modelBtn').addEventListener('click', (e) => { refreshModel(); e.currentTarget.blur(); });
  function pickRandomScene() {
    setScene(SCENES[(Math.random() * SCENES.length) | 0]);
  }
  pickRandomScene();

  function nextScene() {
    setScene(SCENES[(SCENES.indexOf(scene) + 1) % SCENES.length]);
  }
  sceneBtn.addEventListener('click', (e) => { nextScene(); e.currentTarget.blur(); });

  // ---------- Floating motes ----------
  const MOTES = 60;
  const motes = [];
  function resetMote(m, anywhere) {
    m.x = Math.random() * W;
    m.y = anywhere ? Math.random() * H : H + 10;
    m.vx = 0;
    m.vy = 0;
    m.rise = 6 + Math.random() * 14;   // px per second
    m.size = 0.6 + Math.random() * 1.6;
    m.ph = Math.random() * Math.PI * 2;
  }
  for (let i = 0; i < MOTES; i++) { const m = {}; resetMote(m, true); motes.push(m); }

  function updateAndDrawMotes(t, dt) {
    ctx.globalCompositeOperation = 'lighter';
    for (const m of motes) {
      // Ripple wavefronts nudge motes outward
      for (const r of ripples) {
        if (r.p <= 0) continue;
        const dx = m.x - r.x, dy = m.y - r.y;
        const d = Math.hypot(dx, dy) || 1;
        if (Math.abs(d - r.radius) < 30) {
          const push = (1 - r.p) * r.alpha * 1500 * dt;
          m.vx += (dx / d) * push;
          m.vy += (dy / d) * push;
        }
      }
      m.vx *= Math.exp(-2 * dt);
      m.vy *= Math.exp(-2 * dt);
      m.x += (m.vx + Math.sin(t * 0.4 + m.ph) * 6) * dt;
      m.y += (m.vy - m.rise * (1 + mood.level)) * dt;
      if (m.y < -10 || m.x < -20 || m.x > W + 20 || m.y > H + 20) resetMote(m, false);

      const twinkle = 0.5 + 0.5 * Math.sin(t * 1.2 + m.ph * 3);
      ctx.fillStyle = `hsla(${hue + 30}, 60%, 85%, ${0.12 + twinkle * (0.15 + mood.treble * 0.5)})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---------- Bars ----------
  // Soft, translucent bars mirrored from the centre: bass in the middle.
  function drawBars() {
    const baseline = H * 0.86;
    const maxH = H * 0.32;
    const n = BARS * 2;
    const slot = W / n;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2, slot * 0.45);
    ctx.globalCompositeOperation = 'screen';
    for (let p = 0; p < n; p++) {
      const i = p < BARS ? BARS - 1 - p : p - BARS;
      const v = bars[i];
      const h = 2 + v * maxH;
      const x = (p + 0.5) * slot;
      ctx.strokeStyle = `hsla(${hue + 20 + i * 1.5}, 55%, 82%, ${0.18 + v * 0.4})`;
      ctx.beginPath();
      ctx.moveTo(x, baseline);
      ctx.lineTo(x, baseline - h);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---------- Ripples ----------
  const ripples = [];
  function addRipple(x, y, opts = {}) {
    const rings = opts.rings ?? 3;
    const maxR = opts.maxR ?? 140 + mood.level * 320 + Math.random() * 60;
    for (let i = 0; i < rings; i++) {
      ripples.push({
        x, y,
        p: -i * 0.12,                // negative = waiting to start (staggered rings)
        maxR: maxR * (1 - i * 0.18),
        duration: opts.duration ?? 1.6,
        width: (opts.width ?? 4) * (1 - i * 0.25),
        alpha: opts.alpha ?? 1,
        hue: hue + 30 + i * 25,
        radius: 0,
      });
    }
  }

  const sparks = [];
  function spawnSparks(x, y, n, h, power) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = (1.5 + Math.random() * 4) * power;
      sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, hue: h + Math.random() * 40 - 20, size: 1 + Math.random() * 2 });
    }
  }

  let pointerDown = false;
  let lastDragRipple = 0;
  let dragFrom = null;
  canvas.addEventListener('pointerdown', (e) => {
    pointerDown = true;
    canvas.setPointerCapture(e.pointerId);
    if (scene === 'life') {
      // No ripple here: it would hide the cell being lit
      lifeLastPainted = -1;
      paintLife(e.clientX, e.clientY, true);
      return;
    }
    addRipple(e.clientX, e.clientY);
    if (scene === 'glass') {
      // Push nearby Voronoi seeds away so the cells warp around the click
      for (const s of sites) {
        const dx = s.x - e.clientX, dy = s.y - e.clientY;
        const d = Math.hypot(dx, dy) || 1;
        if (d < 260) {
          s.vx += (dx / d) * (260 - d) * 2;
          s.vy += (dy / d) * (260 - d) * 2;
        }
      }
    } else if (scene === 'flow') {
      // Drop a strong swirl into the vector field where you clicked
      addVortex(e.clientX, e.clientY, (Math.random() < 0.5 ? -1 : 1) * 4, 160);
      arrowFlash = 1;
    } else if (scene === 'dust') {
      // Nearby fireflies light up and scatter
      for (const f of fireflies) {
        const dx = f.x - e.clientX, dy = f.y - e.clientY;
        const d = Math.hypot(dx, dy) || 1;
        if (d < 220) {
          f.flash = 1;
          f.vx += (dx / d) * 120;
          f.vy += (dy / d) * 120;
        }
      }
    } else if (scene === 'attractor') {
      knotAttractorAt(e.clientX, e.clientY);
      dragFrom = [e.clientX, e.clientY];
    } else if (scene === 'lsys') {
      plantSeedAt(e.clientX, e.clientY);
      dragFrom = [e.clientX, e.clientY];
    } else {
      burstBrownian(e.clientX, e.clientY);
    }
    spawnSparks(e.clientX, e.clientY, 22, hue + 30, 1 + mood.level * 1.5);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointerDown) return;
    if (scene === 'life') { paintLife(e.clientX, e.clientY, false); return; }
    if (scene === 'attractor' && dragFrom) {
      // Dragging turns the attractor instead of leaving ripples
      dragAttractor(e.clientX - dragFrom[0], e.clientY - dragFrom[1]);
      dragFrom = [e.clientX, e.clientY];
      return;
    }
    if (scene === 'lsys' && dragFrom) {
      // Dragging blows a gust of wind the way you drag
      gustLSystem(e.clientX - dragFrom[0]);
      dragFrom = [e.clientX, e.clientY];
      return;
    }
    const now = performance.now();
    if (now - lastDragRipple > 70) {
      lastDragRipple = now;
      addRipple(e.clientX, e.clientY, { rings: 1, maxR: 70 + mood.level * 140, width: 2.5, duration: 1.1 });
      spawnSparks(e.clientX, e.clientY, 4, hue + 30, 0.6);
    }
  });
  const endPointer = () => { pointerDown = false; dragFrom = null; attrReleaseForces(); };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  const easeOut = (x) => 1 - Math.pow(1 - x, 3);

  function updateAndDrawRipples(dt) {
    ctx.globalCompositeOperation = 'lighter';
    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i];
      r.p += dt / r.duration;
      if (r.p < 0) continue;
      if (r.p >= 1) { ripples.splice(i, 1); continue; }
      r.radius = r.maxR * easeOut(r.p);
      const fade = (1 - r.p) * r.alpha;

      // Soft flash at the touch point
      if (r.p < 0.35 && r.alpha > 0.5) {
        const g = ctx.createRadialGradient(r.x, r.y, 0, r.x, r.y, r.radius);
        g.addColorStop(0, `hsla(${r.hue}, 90%, 75%, ${0.22 * (1 - r.p / 0.35)})`);
        g.addColorStop(1, `hsla(${r.hue}, 90%, 60%, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.lineWidth = r.width * (1 - r.p) + 0.5;
      ctx.strokeStyle = `hsla(${r.hue}, 85%, 72%, ${fade})`;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.lineWidth = 1;
      ctx.strokeStyle = `hsla(${r.hue + 40}, 85%, 85%, ${fade * 0.5})`;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius * 0.82, 0, Math.PI * 2);
      ctx.stroke();
    }

    const f = dt * 60;
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.vx *= 0.95; s.vy *= 0.95;
      s.x += s.vx * f; s.y += s.vy * f;
      s.life -= dt * 1.3;
      if (s.life <= 0) { sparks.splice(i, 1); continue; }
      ctx.fillStyle = `hsla(${s.hue}, 90%, 78%, ${s.life})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size * s.life + 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // Come back in the mode you last used
  try { if (localStorage.getItem('mode') === 'listen') setMode('listen'); } catch {}

  // ---------- Main loop ----------
  let last = performance.now();
  let frame = 0;
  function loop() {
    // Read the clock here rather than trusting the rAF timestamp, which can be
    // earlier than `last` and would make dt negative
    const now = performance.now();
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    const t = now / 1000;

    analyse(t, dt);
    drawField();
    if (scene === 'glass') {
      updateAndDrawVoronoi(t, dt);
      updateAndDrawRibbons(t, dt);
    } else if (scene === 'flow') {
      updateAndDrawFlow(t, dt);
    } else if (scene === 'dust') {
      updateAndDrawDust(t, dt);
    } else if (scene === 'brownian') {
      updateAndDrawBrownian(t, dt);
    } else if (scene === 'attractor') {
      updateAndDrawAttractor(t, dt);
    } else if (scene === 'lsys') {
      updateAndDrawLSystem(t, dt);
    } else {
      updateAndDrawLife(t, dt);
    }
    updateAndDrawMotes(t, dt);
    if (showBars) drawBars();
    updateAndDrawRipples(dt);

    if (!seeking && isFinite(audio.duration) && audio.duration > 0) {
      seek.value = Math.round((audio.currentTime / audio.duration) * 1000);
      curTime.textContent = fmt(audio.currentTime);
    }
    // Safety net: keep the play button in step even if a media event was missed
    if (shownPlaying === audio.paused) syncPlayIcon();
    if (frame % 12 === 0) updateParamPanel();
    if (++frame % 10 === 0) {
      document.documentElement.style.setProperty('--accent', `hsl(${(hue + 30) % 360} 70% 72%)`);
    }

    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
