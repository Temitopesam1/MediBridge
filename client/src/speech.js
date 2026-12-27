import { useCallback, useEffect, useRef, useState } from 'react';

export const canSpeak = 'speechSynthesis' in window;
const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
export const canListen = Boolean(Recognition);

const SPOKEN = 'h1, h2, h3, h4, p, li, dt, dd, legend, [data-read]';

// Reads a part of the page one block at a time and highlights the block being read.
export function useReader(getTarget) {
  const [reading, setReading] = useState(false);
  const run = useRef(0);
  const stop = useCallback(() => {
    run.current += 1;
    window.speechSynthesis?.cancel();
    document.querySelectorAll('.is-spoken').forEach((el) => el.classList.remove('is-spoken'));
    setReading(false);
  }, []);
  useEffect(() => stop, [stop]);

  const start = () => {
    stop();
    const target = getTarget();
    if (!target) return;
    const blocks = [...target.querySelectorAll(SPOKEN)].filter((el) => el.innerText?.trim() && el.checkVisibility?.() !== false && !el.parentElement.closest(SPOKEN));
    const ticket = run.current;
    setReading(true);
    const speak = (i) => {
      if (ticket !== run.current) return;
      blocks[i - 1]?.classList.remove('is-spoken');
      const el = blocks[i];
      if (!el) { setReading(false); return; }
      el.classList.add('is-spoken');
      el.scrollIntoView({ block: 'nearest' });
      const words = new SpeechSynthesisUtterance(el.innerText);
      words.rate = 0.95;
      words.onend = () => speak(i + 1);
      words.onerror = () => { if (ticket === run.current) stop(); };
      window.speechSynthesis.speak(words);
    };
    speak(0);
  };
  return { reading, toggle: () => (reading ? stop() : start()) };
}

export function speakText(text) {
  if (!canSpeak) return;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}

// Turns speech into text. Keeps listening through pauses until told to stop.
export function listen({ onText, onStop }) {
  const recognition = new Recognition();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = navigator.language;
  let on = true;
  recognition.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i += 1) onText(e.results[i][0].transcript.trim(), e.results[i].isFinal);
  };
  recognition.onerror = (e) => {
    if (['no-speech', 'aborted'].includes(e.error)) return;
    on = false;
    onStop?.(e.error);
  };
  recognition.onend = () => { if (on) setTimeout(() => { if (on) try { recognition.start(); } catch { /* Already started. */ } }, 250); };
  recognition.start();
  return () => { on = false; recognition.stop(); };
}

let audio;
export function chime(notes = [660, 880]) {
  if (document.documentElement.dataset.sound === 'off') return;
  try {
    audio ??= new AudioContext();
    notes.forEach((frequency, i) => {
      const at = audio.currentTime + i * 0.18;
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0.0001, at);
      volume.gain.exponentialRampToValueAtTime(0.18, at + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.35);
      tone.connect(volume).connect(audio.destination);
      tone.start(at);
      tone.stop(at + 0.4);
    });
  } catch { /* Sound is a bonus. Everything is on screen too. */ }
}
