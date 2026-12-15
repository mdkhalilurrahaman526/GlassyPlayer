import './style.css';

interface Track {
  id: string;
  title: string;
  artist: string;
  hue: number;
  url: string;
  demo?: boolean;
}

/** Render a short ambient chord-pad loop to a WAV blob so the player works out of the box. */
function makeDemoTrack(chords: number[][], seconds = 32): string {
  const sampleRate = 22050;
  const frames = sampleRate * seconds;
  const data = new Float32Array(frames);
  const chordLen = frames / chords.length;
  chords.forEach((chord, ci) => {
    chord.forEach((freq) => {
      for (let i = 0; i < chordLen; i++) {
        const t = i / sampleRate;
        const env = Math.min(1, i / (sampleRate * 0.8)) * Math.min(1, (chordLen - i) / (sampleRate * 0.8));
        data[ci * chordLen + i] +=
          (Math.sin(2 * Math.PI * freq * t) * 0.16 +
            Math.sin(2 * Math.PI * freq * 2 * t) * 0.05 +
            Math.sin(2 * Math.PI * freq * 0.5 * t) * 0.08) *
          env;
      }
    });
  });
  // Soft beat pulse
  for (let beat = 0; beat < seconds * 2; beat++) {
    const start = Math.floor(beat * 0.5 * sampleRate);
    for (let i = 0; i < sampleRate * 0.12 && start + i < frames; i++) {
      const t = i / sampleRate;
      data[start + i] += Math.sin(2 * Math.PI * 60 * t) * 0.22 * Math.exp(-t * 18);
    }
  }
  const buffer = new ArrayBuffer(44 + frames * 2);
  const view = new DataView(buffer);
  const writeStr = (off: number, s: string) => [...s].forEach((c, i) => view.setUint8(off + i, c.charCodeAt(0)));
  writeStr(0, 'RIFF'); view.setUint32(4, 36 + frames * 2, true); writeStr(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); writeStr(36, 'data');
  view.setUint32(40, frames * 2, true);
  for (let i = 0; i < frames; i++) {
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, data[i])) * 0x7fff, true);
  }
  return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
}

const tracks: Track[] = [
  { id: 'demo-1', title: 'Midnight Glass', artist: 'Built-in Demo', hue: 265, demo: true,
    url: makeDemoTrack([[220, 261.63, 329.63], [174.61, 220, 261.63], [196, 246.94, 293.66], [164.81, 196, 246.94]]) },
  { id: 'demo-2', title: 'Neon Rain', artist: 'Built-in Demo', hue: 190, demo: true,
    url: makeDemoTrack([[293.66, 369.99, 440], [246.94, 293.66, 369.99], [220, 277.18, 329.63], [196, 246.94, 293.66]]) },
  { id: 'demo-3', title: 'Golden Hour', artist: 'Built-in Demo', hue: 35, demo: true,
    url: makeDemoTrack([[261.63, 329.63, 392], [220, 261.63, 329.63], [174.61, 220, 349.23], [196, 293.66, 392]]) },
];

const favorites = new Set<string>(JSON.parse(localStorage.getItem('glass-favorites') ?? '[]'));
let current = 0;
let shuffle = false;
let repeat: 'off' | 'all' | 'one' = 'all';

const audio = new Audio();
audio.preload = 'metadata';

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <div class="blob b1"></div><div class="blob b2"></div><div class="blob b3"></div>
  <main class="phone">
    <header class="glass bar">
      <div><h1>Glass Music</h1><p>Your songs, in glass</p></div>
      <label class="add-btn">＋ Add songs
        <input id="picker" type="file" accept="audio/*" multiple hidden />
      </label>
    </header>

    <section class="glass player">
      <div class="disc-wrap">
        <div id="disc" class="disc"><div class="disc-hole"></div></div>
        <canvas id="viz" width="320" height="72"></canvas>
      </div>
      <h2 id="title">—</h2>
      <p id="artist" class="muted">—</p>
      <input id="seek" type="range" min="0" max="1000" value="0" />
      <div class="times"><span id="elapsed">0:00</span><span id="duration">0:00</span></div>
      <div class="controls">
        <button id="shuffle" class="icon" title="Shuffle">⇄</button>
        <button id="prev" class="icon big">⏮</button>
        <button id="play" class="play">▶</button>
        <button id="next" class="icon big">⏭</button>
        <button id="repeat" class="icon" title="Repeat">↻</button>
      </div>
      <div class="row">
        <span>🔊</span>
        <input id="volume" type="range" min="0" max="100" value="85" />
        <button id="fav" class="icon" title="Favorite">♡</button>
      </div>
    </section>

    <section class="glass list-card">
      <div class="list-head">
        <h3>Playlist</h3>
        <input id="search" type="search" placeholder="Search songs…" />
      </div>
      <ul id="playlist"></ul>
      <p class="hint">Tap “Add songs” to play music files from your phone. Demo tracks are generated in-app, no downloads needed.</p>
    </section>
  </main>`;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const titleEl = $<HTMLHeadingElement>('title');
const artistEl = $<HTMLParagraphElement>('artist');
const playBtn = $<HTMLButtonElement>('play');
const seek = $<HTMLInputElement>('seek');
const volume = $<HTMLInputElement>('volume');
const disc = $<HTMLDivElement>('disc');
const favBtn = $<HTMLButtonElement>('fav');

const fmt = (s: number) => (isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');

function renderPlaylist(filter = '') {
  const ul = $<HTMLUListElement>('playlist');
  ul.innerHTML = '';
  tracks.forEach((t, i) => {
    if (filter && !`${t.title} ${t.artist}`.toLowerCase().includes(filter.toLowerCase())) return;
    const li = document.createElement('li');
    li.className = i === current ? 'active' : '';
    li.innerHTML = `
      <span class="thumb" style="background:linear-gradient(135deg,hsl(${t.hue} 85% 65%),hsl(${(t.hue + 60) % 360} 85% 50%))">♪</span>
      <span class="meta"><strong>${t.title}</strong><small>${t.artist}${favorites.has(t.id) ? ' · ♥' : ''}</small></span>
      <span class="state">${i === current && !audio.paused ? '❚❚' : '▶'}</span>`;
    li.onclick = () => load(i, true);
    ul.appendChild(li);
  });
}

function load(index: number, autoplay = false) {
  current = (index + tracks.length) % tracks.length;
  const t = tracks[current];
  audio.src = t.url;
  titleEl.textContent = t.title;
  artistEl.textContent = t.artist;
  document.documentElement.style.setProperty('--hue', String(t.hue));
  disc.style.background = `conic-gradient(from 0deg, hsl(${t.hue} 80% 60%), hsl(${(t.hue + 70) % 360} 85% 45%), hsl(${t.hue} 80% 60%))`;
  favBtn.textContent = favorites.has(t.id) ? '♥' : '♡';
  favBtn.classList.toggle('on', favorites.has(t.id));
  renderPlaylist($<HTMLInputElement>('search').value);
  if (autoplay) void audio.play();
}

function next(auto = false) {
  if (auto && repeat === 'one') { audio.currentTime = 0; void audio.play(); return; }
  if (auto && repeat === 'off' && current === tracks.length - 1 && !shuffle) { audio.pause(); return; }
  load(shuffle ? Math.floor(Math.random() * tracks.length) : current + 1, true);
}

playBtn.onclick = () => (audio.paused ? void audio.play() : audio.pause());
$<HTMLButtonElement>('next').onclick = () => next();
$<HTMLButtonElement>('prev').onclick = () => {
  if (audio.currentTime > 3) { audio.currentTime = 0; return; }
  load(current - 1, true);
};
$<HTMLButtonElement>('shuffle').onclick = (e) => {
  shuffle = !shuffle;
  (e.currentTarget as HTMLButtonElement).classList.toggle('on', shuffle);
};
$<HTMLButtonElement>('repeat').onclick = (e) => {
  repeat = repeat === 'all' ? 'one' : repeat === 'one' ? 'off' : 'all';
  const btn = e.currentTarget as HTMLButtonElement;
  btn.textContent = repeat === 'one' ? '↻¹' : '↻';
  btn.classList.toggle('on', repeat !== 'off');
  btn.title = `Repeat: ${repeat}`;
};
favBtn.onclick = () => {
  const id = tracks[current].id;
  favorites.has(id) ? favorites.delete(id) : favorites.add(id);
  localStorage.setItem('glass-favorites', JSON.stringify([...favorites]));
  load(current, !audio.paused);
  if (!audio.paused) void audio.play();
};
seek.oninput = () => { if (isFinite(audio.duration)) audio.currentTime = (Number(seek.value) / 1000) * audio.duration; };
volume.oninput = () => { audio.volume = Number(volume.value) / 100; };
audio.volume = 0.85;

audio.onplay = () => { playBtn.textContent = '❚❚'; disc.classList.add('spinning'); renderPlaylist($<HTMLInputElement>('search').value); startViz(); };
audio.onpause = () => { playBtn.textContent = '▶'; disc.classList.remove('spinning'); renderPlaylist($<HTMLInputElement>('search').value); };
audio.onended = () => next(true);
audio.ontimeupdate = () => {
  $<HTMLSpanElement>('elapsed').textContent = fmt(audio.currentTime);
  if (isFinite(audio.duration) && audio.duration > 0) seek.value = String((audio.currentTime / audio.duration) * 1000);
};
audio.onloadedmetadata = () => { $<HTMLSpanElement>('duration').textContent = fmt(audio.duration); };

$<HTMLInputElement>('picker').onchange = (e) => {
  const files = [...((e.target as HTMLInputElement).files ?? [])];
  files.forEach((f, i) => {
    tracks.push({
      id: `file-${Date.now()}-${i}`,
      title: f.name.replace(/\.[^.]+$/, ''),
      artist: 'My songs',
      hue: Math.floor(Math.random() * 360),
      url: URL.createObjectURL(f),
    });
  });
  if (files.length) load(tracks.length - files.length, true);
};

$<HTMLInputElement>('search').oninput = (e) => renderPlaylist((e.target as HTMLInputElement).value);

// Visualizer
let analyser: AnalyserNode | null = null;
function startViz() {
  if (!analyser) {
    try {
      const ctx = new AudioContext();
      const src = ctx.createMediaElementSource(audio);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      src.connect(analyser).connect(ctx.destination);
    } catch { return; }
  }
  const canvas = $<HTMLCanvasElement>('viz');
  const g = canvas.getContext('2d')!;
  const data = new Uint8Array(analyser.frequencyBinCount);
  const draw = () => {
    if (audio.paused) return;
    requestAnimationFrame(draw);
    analyser!.getByteFrequencyData(data);
    g.clearRect(0, 0, canvas.width, canvas.height);
    const bars = 36;
    const w = canvas.width / bars;
    for (let i = 0; i < bars; i++) {
      const v = data[Math.floor((i / bars) * data.length * 0.75)] / 255;
      const h = Math.max(3, v * canvas.height);
      g.fillStyle = `hsla(${tracks[current].hue + i * 2}, 90%, 70%, 0.9)`;
      g.beginPath();
      g.roundRect(i * w + 1.5, canvas.height - h, w - 3, h, 3);
      g.fill();
    }
  };
  draw();
}

load(0);
