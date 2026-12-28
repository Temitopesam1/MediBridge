import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, CircleAlert, Mic, MicOff, Plus, Star, X } from 'lucide-react';
import { canListen, listen } from './speech.js';

export function Button({ kind = 'primary', to, icon: Icon, busy, children, className = '', ...rest }) {
  const props = { className: `btn btn-${kind} ${className}`, ...rest };
  const inside = <>{Icon && <Icon aria-hidden="true" size="1.25em" />}{children && <span>{children}</span>}</>;
  if (to) return <Link to={to} {...props}>{inside}</Link>;
  return <button type="button" {...props} aria-busy={busy || undefined} disabled={busy || rest.disabled}>{inside}</button>;
}

export const IconButton = ({ icon: Icon, label, className = '', ...rest }) => (
  <button type="button" className={`icon-btn ${className}`} aria-label={label} title={label} {...rest}><Icon aria-hidden="true" size="1.35em" /></button>
);

// Every page: sets the tab title and moves focus to the heading, so screen readers hear where they are.
let firstPage = true;
export function Page({ title, lead, actions, children, className = '', hideTitle }) {
  const ref = useRef(null);
  useEffect(() => { document.title = `${title} | MediBridge`; }, [title]);
  useEffect(() => {
    window.scrollTo(0, 0);
    if (!firstPage) ref.current?.focus({ preventScroll: true });
    firstPage = false;
  }, []);
  return (
    <div className={`page ${className}`}>
      <header className={hideTitle ? 'sr-only' : 'page-head'}>
        <div>
          <h1 ref={ref} tabIndex={-1}>{title}</h1>
          {lead && <p className="lead">{lead}</p>}
        </div>
        {actions && <div className="row">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

export function Loading({ of, children }) {
  const { data, error, reload } = of;
  if (data) return children(data);
  if (error) return <Notice kind="error" title={error.message} action={error.status !== 404 && <Button kind="quiet" onClick={reload}>Try again</Button>} />;
  return <div className="loading" role="status"><span className="sr-only">Loading</span><i /><i /><i /></div>;
}

export const Notice = ({ kind = 'info', title, children, action }) => (
  <div className={`notice notice-${kind}`} role={kind === 'error' ? 'alert' : undefined}>
    <CircleAlert aria-hidden="true" />
    <div><p className="strong">{title}</p>{children && <div>{children}</div>}</div>
    {action}
  </div>
);

export const Empty = ({ icon: Icon, title, children, action }) => (
  <div className="empty"><span className="arch-icon"><Icon aria-hidden="true" /></span><p className="strong">{title}</p>{children && <p className="muted">{children}</p>}{action}</div>
);

const hue = (s) => [...s].reduce((n, c) => n + c.charCodeAt(0), 0) % 5;
export function Avatar({ name, size = '', online }) {
  const initials = name.replace(/^Dr\.? /, '').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return <span className={`avatar tint-${hue(name)} ${size}`} aria-hidden="true">{initials}{online && <i />}</span>;
}

export const Stars = ({ value, count }) => (
  <span className="stars"><Star aria-hidden="true" size="1.1em" fill="currentColor" />
    {count ? <><strong>{value.toFixed(1)}</strong><span className="sr-only"> out of 5</span> ({count})</> : 'New'}
  </span>
);

export const Chips = ({ items, highlight = [], label }) => items?.length > 0 && (
  <ul className="chips" aria-label={label}>{items.map((s) => <li key={s} className={highlight.includes(s) ? 'chip chip-match' : 'chip'}>{highlight.includes(s) && <><Check aria-hidden="true" size="1em" /><span className="sr-only">Matches your needs: </span></>}{s}</li>)}</ul>
);

const STATUS = {
  requested: ['wait', 'Waiting for the doctor'], confirmed: ['good', 'Confirmed'], declined: ['bad', 'Declined'], cancelled: ['bad', 'Cancelled'], completed: ['plain', 'Finished'],
  pending: ['wait', 'Being checked'], approved: ['good', 'Approved'], rejected: ['bad', 'Needs a change'], draft: ['wait', 'Draft'], published: ['good', 'Published'],
};
export const Status = ({ value }) => <span className={`status status-${STATUS[value][0]}`}>{STATUS[value][1]}</span>;

/* ---------- Forms ---------- */

// Holds a form's values, sends it, and puts each error beside its field.
export function useForm(initial, submit) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const formRef = useRef(null);
  const set = (key, value) => {
    setValues((v) => ({ ...v, [key]: typeof value === 'function' ? value(v[key]) : value }));
    setErrors((e) => { const { [key]: _, ...rest } = e; return rest; });
  };
  const fail = (text, fields = {}) => {
    setMessage(text);
    // The server names nested fields "doctor.fee"; the form knows them as "fee".
    setErrors(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k in initial ? k : (k.split('.').find((part) => part in initial) ?? k), v])));
    requestAnimationFrame(() => (formRef.current?.querySelector('[aria-invalid="true"]') ?? formRef.current?.querySelector('.form-error'))?.focus());
  };
  const onSubmit = async (e) => {
    e?.preventDefault();
    if (busy) return;
    const pressed = e?.nativeEvent?.submitter?.value; // Which button was used, for forms with two.
    setBusy(true); setMessage(''); setErrors({});
    try { await submit(values, pressed); } catch (err) { fail(err.message, err.fields); } finally { setBusy(false); }
  };
  const field = (key) => ({ name: key, value: values[key] ?? '', onChange: (v) => set(key, v), error: errors[key] });
  return { values, set, setValues, errors, message, busy, field, fail, setMessage, form: { ref: formRef, onSubmit, noValidate: true } };
}

export const FormError = ({ children }) => (children ? <p className="form-error" role="alert" tabIndex={-1}><CircleAlert aria-hidden="true" /> {children}</p> : null);

export function Field({ label, hint, error, value, onChange, as = 'input', options, optional, dictate, type = 'text', ...rest }) {
  const id = useId();
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  const props = { id, value, onChange: (e) => onChange(e.target.value), 'aria-invalid': error ? true : undefined, 'aria-describedby': described, ...rest };
  return (
    <div className="field">
      <label htmlFor={id}>{label}{optional && <span className="muted"> (optional)</span>}</label>
      {hint && <p id={`${id}-hint`} className="hint">{hint}</p>}
      {as === 'select' && <select {...props}>{options.map((o) => { const [v, text] = Array.isArray(o) ? o : [o, o]; return <option key={v} value={v}>{text}</option>; })}</select>}
      {as === 'textarea' && <textarea rows={4} {...props} />}
      {as === 'input' && <input type={type} {...props} />}
      {dictate && <Dictate onText={(t) => onChange(value ? `${value.trimEnd()} ${t}` : t)} />}
      {error && <p id={`${id}-error`} className="field-error"><CircleAlert aria-hidden="true" size="1.1em" /> {error}</p>}
    </div>
  );
}

export function Dictate({ onText, compact }) {
  const [on, setOn] = useState(false);
  const stop = useRef(null);
  const latest = useRef(onText);
  latest.current = onText;
  useEffect(() => () => stop.current?.(), []);
  if (!canListen) return null;
  const toggle = () => {
    if (on) { stop.current?.(); setOn(false); return; }
    stop.current = listen({ onText: (t, final) => final && latest.current(t), onStop: () => setOn(false) });
    setOn(true);
  };
  if (compact) return <IconButton icon={on ? MicOff : Mic} label={on ? 'Stop dictating' : 'Speak instead of typing'} aria-pressed={on} className={on ? 'is-on' : ''} onClick={toggle} />;
  return <Button kind="quiet" icon={on ? MicOff : Mic} aria-pressed={on} onClick={toggle}>{on ? 'Stop dictating' : 'Speak instead of typing'}</Button>;
}

// A group of large tick boxes or radio buttons.
export function Choices({ legend, hint, options, value, onChange, multiple, error, name, optional }) {
  const id = useId();
  const has = (v) => (multiple ? value.includes(v) : value === v);
  const flip = (v) => onChange(multiple ? (has(v) ? value.filter((x) => x !== v) : [...value, v]) : v);
  return (
    <fieldset className="field" aria-describedby={[hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined}>
      <legend>{legend}{optional && <span className="muted"> (optional)</span>}</legend>
      {hint && <p id={`${id}-hint`} className="hint">{hint}</p>}
      <div className="choices">
        {options.map((o) => { const [v, text] = Array.isArray(o) ? o : [o, o]; return (
          <label key={v} className="choice">
            <input type={multiple ? 'checkbox' : 'radio'} name={name ?? id} checked={has(v)} onChange={() => flip(v)} aria-invalid={error ? true : undefined} />
            <span>{text}</span>
          </label>
        ); })}
      </div>
      {error && <p id={`${id}-error`} className="field-error"><CircleAlert aria-hidden="true" size="1.1em" /> {error}</p>}
    </fieldset>
  );
}

export function Segmented({ legend, options, value, onChange }) {
  const name = useId();
  return (
    <fieldset className="segmented">
      <legend>{legend}</legend>
      <div>{options.map(([v, text, spoken]) => (
        <label key={v}><input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} aria-label={spoken} /><span>{text}</span></label>
      ))}</div>
    </fieldset>
  );
}

export function Switch({ label, hint, checked, onChange }) {
  const id = useId();
  return (
    <div className="switch">
      <div><label htmlFor={id}>{label}</label>{hint && <p id={`${id}-hint`} className="hint">{hint}</p>}</div>
      <input id={id} type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-describedby={hint && `${id}-hint`} />
    </div>
  );
}

// Type a word, press Add. Used for allergies, languages, sources and so on.
export function ListInput({ label, hint, value, onChange, error, optional, placeholder }) {
  const [draft, setDraft] = useState('');
  const add = () => { const t = draft.trim(); if (t && !value.includes(t)) onChange([...value, t]); setDraft(''); };
  return (
    <div className="list-input">
      <Field label={label} hint={hint} error={error} optional={optional} placeholder={placeholder} value={draft} onChange={setDraft} onBlur={add}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
      <Button kind="quiet" icon={Plus} onClick={add} aria-label={`Add to ${label.toLowerCase()}`}>Add</Button>
      {value.length > 0 && <ul className="chips">{value.map((v) => <li key={v} className="chip">{v}<button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))}><X aria-hidden="true" size="1em" /></button></li>)}</ul>}
    </div>
  );
}

/* ---------- Dialogs and messages ---------- */

export function Dialog({ open, onClose, title, children, side, className = '' }) {
  const ref = useRef(null);
  const id = useId();
  useEffect(() => {
    const el = ref.current;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog ref={ref} className={`dialog ${side ? 'dialog-side' : ''} ${className}`} aria-labelledby={id}
      onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {open && (
        <div className="dialog-body">
          <header><h2 id={id}>{title}</h2><IconButton icon={X} label="Close" onClick={onClose} /></header>
          {children}
        </div>
      )}
    </dialog>
  );
}

const Say = createContext(null);
export const useSay = () => useContext(Say);

export function MessagesProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [question, setQuestion] = useState(null);
  const drop = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback((text, kind = 'info') => {
    const id = crypto.randomUUID?.() ?? String(Math.random());
    setToasts((t) => [...t.slice(-2), { id, text, kind }]);
    setTimeout(() => drop(id), 9000);
  }, [drop]);
  const ask = useCallback((q) => new Promise((resolve) => { setQuestion({ ...q, resolve }); }), []);
  const answer = (v) => { question?.resolve(v); setQuestion(null); };
  const value = useMemo(() => ({ toast, ask }), [toast, ask]);
  return (
    <Say.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast toast-${t.kind}`}><span>{t.text}</span><IconButton icon={X} label="Dismiss" onClick={() => drop(t.id)} /></div>)}
      </div>
      <Dialog open={Boolean(question)} onClose={() => answer(false)} title={question?.title ?? ''}>
        <p>{question?.body}</p>
        <div className="row">
          <Button kind="quiet" onClick={() => answer(false)}>{question?.no ?? 'Go back'}</Button>
          <Button kind={question?.danger ? 'danger' : 'primary'} onClick={() => answer(true)}>{question?.yes}</Button>
        </div>
      </Dialog>
    </Say.Provider>
  );
}

// Runs an action, and shows what went wrong if it fails.
export function useAct() {
  const { toast } = useSay();
  return useCallback(async (work, done) => {
    try { const result = await work(); if (done) toast(done, 'good'); return result ?? true; } catch (err) { toast(err.message, 'error'); return null; }
  }, [toast]);
}
