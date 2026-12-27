import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { Button, Dialog, Segmented, Switch } from './ui.jsx';
import { canSpeak, useReader } from './speech.js';

const KEY = 'medibridge-comfort';
const DEFAULTS = { text: '1', theme: 'auto', spacing: 'normal', motion: 'auto', view: 'full', captions: 'off', sound: 'on' };
const Comfort = createContext(null);
export const useComfort = () => useContext(Comfort);

const load = () => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return DEFAULTS; } };

export function ComfortProvider({ children }) {
  const [settings, setSettings] = useState(load);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    Object.assign(document.documentElement.dataset, settings);
    try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* Private browsing: lasts for this visit only. */ }
  }, [settings]);
  const set = useCallback((key, value) => setSettings((s) => ({ ...s, [key]: value })), []);
  const value = useMemo(() => ({ settings, set, open: () => setOpen(true) }), [settings, set]);
  return (
    <Comfort.Provider value={value}>
      {children}
      <Dialog open={open} onClose={() => setOpen(false)} title="Comfort settings" side>
        <p className="muted">Changes happen straight away and are remembered on this device.</p>
        <ComfortControls full />
        <div className="row">
          <Button kind="quiet" onClick={() => setSettings(DEFAULTS)}>Reset everything</Button>
          <Button onClick={() => setOpen(false)}>Done</Button>
        </div>
      </Dialog>
    </Comfort.Provider>
  );
}

export function ComfortControls({ full }) {
  const { settings, set } = useComfort();
  const pick = (key) => ({ value: settings[key], onChange: (v) => set(key, v) });
  const toggle = (key, on, off) => ({ checked: settings[key] === on, onChange: (c) => set(key, c ? on : off) });
  return (
    <div className="stack">
      <Segmented legend="Text size" {...pick('text')} options={[
        ['1', <span key="a" style={{ fontSize: '1rem' }}>A</span>, 'Standard'], ['2', <span key="b" style={{ fontSize: '1.2rem' }}>A</span>, 'Large'],
        ['3', <span key="c" style={{ fontSize: '1.45rem' }}>A</span>, 'Larger'], ['4', <span key="d" style={{ fontSize: '1.75rem' }}>A</span>, 'Largest']]} />
      <Segmented legend="Colours" {...pick('theme')} options={[['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark'], ['contrast', 'High contrast']]} />
      {full && (
        <>
          <Switch label="Simple view" hint="A calmer home page with a few big buttons." {...toggle('view', 'simple', 'full')} />
          <Switch label="More space between lines" hint="Can make reading easier, including with dyslexia." {...toggle('spacing', 'roomy', 'normal')} />
          <Switch label="Less movement" hint="Turns off animations." {...toggle('motion', 'less', 'auto')} />
          <Switch label="Ask for captions in every call" hint="See what the other person says as text." {...toggle('captions', 'on', 'off')} />
          <Switch label="Sounds" hint="Calls and reminders always show on screen too, with or without sound." {...toggle('sound', 'on', 'off')} />
        </>
      )}
    </div>
  );
}

// Reads the main part of whatever page you are on.
export function ReadPageButton({ target = 'main', label = 'Read aloud', kind = 'quiet' }) {
  const { reading, toggle } = useReader(() => document.querySelector(target));
  if (!canSpeak) return null;
  return (
    <Button kind={kind} onClick={toggle} aria-pressed={reading} icon={reading ? VolumeX : Volume2}>
      {reading ? 'Stop reading' : label}
    </Button>
  );
}
