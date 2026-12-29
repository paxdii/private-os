'use client';
import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { IconChevronDown } from './icons';

type Reflection = {
  dankbar?: string;
  intention?: string;
  gutGemacht?: string;
  besserMorgen?: string;
};

type Props = {
  initial: Reflection;
  /** Rejects when the text could not be stored. */
  onSave: (patch: Reflection) => Promise<void>;
};

export function DailyReflection({ initial, onSave }: Props) {
  const [r, setR] = useState<Reflection>(initial);
  const [open, setOpen] = useState(true);

  useEffect(() => { setR(initial); }, [initial.dankbar, initial.intention, initial.gutGemacht, initial.besserMorgen]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save(field: keyof Reflection, value: string) {
    setR((prev) => ({ ...prev, [field]: value }));
    await onSave({ [field]: value });
  }

  const filled = [r.dankbar, r.intention, r.gutGemacht, r.besserMorgen].filter(x => x && x.trim()).length;
  const totalFields = 4;
  const progress = filled / totalFields;

  return (
    <div className="card">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="w-full flex items-center justify-between text-left">
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-3">
            <span className="h2">Journal</span>
            <span className="text-secondary text-sm shrink-0 tabular-nums">{filled} von {totalFields}</span>
          </div>
          <div className="mt-2 h-0.5 rounded-full bg-base shadow-well overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${progress * 100}%`, background: progress === 1 ? 'var(--success)' : 'var(--primary)' }}
            />
          </div>
        </div>
        <IconChevronDown size={16} className="text-secondary ml-4 shrink-0 transition-transform" style={{ transform: open ? 'none' : 'rotate(-90deg)' }} />
      </button>

      {open && (
        <div className="mt-5 space-y-6 fade-in">
          <ReflectionSection label="Morgen">
            <Field
              label="Wofür bin ich dankbar?"
              value={r.dankbar || ''}
              onCommit={(v) => save('dankbar', v)}
              placeholder="3 Dinge, die heute schön sind…"
              rows={3}
            />
            <Field
              label="Was ist heute meine Intention?"
              value={r.intention || ''}
              onCommit={(v) => save('intention', v)}
              placeholder="Wie will ich heute in den Tag gehen?"
              rows={2}
            />
          </ReflectionSection>

          <ReflectionSection label="Abend">
            <Field
              label="Was habe ich heute gut gemacht?"
              value={r.gutGemacht || ''}
              onCommit={(v) => save('gutGemacht', v)}
              placeholder="Was ist dir heute gelungen?"
              rows={3}
            />
            <Field
              label="Was kann ich morgen besser machen?"
              value={r.besserMorgen || ''}
              onCommit={(v) => save('besserMorgen', v)}
              placeholder="Eine Sache für morgen…"
              rows={2}
            />
          </ReflectionSection>
        </div>
      )}
    </div>
  );
}

function ReflectionSection({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section>
      <div className="label mb-3">{label}</div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

const AUTOSAVE_DELAY = 1200;

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

function Field({ label, value, onCommit, placeholder, rows }: {
  label: string; value: string; placeholder: string; rows: number;
  onCommit: (v: string) => Promise<void>;
}) {
  const id = useId();
  const [v, setV] = useState(value);
  const [state, setState] = useState<SaveState>('idle');
  // Refs let the unmount/flush handlers see the latest values without re-subscribing.
  const savedRef = useRef(value);
  const commitRef = useRef(onCommit);
  // Typed, but not confirmed by the server. Stays set until a save went through.
  const pendingRef = useRef<string | null>(null);
  const sendingRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { commitRef.current = onCommit; }, [onCommit]);
  // A value arriving from outside must not wipe what is being typed, and the page
  // showing the new text early does not mean that it is stored.
  useEffect(() => {
    if (pendingRef.current !== null) return;
    savedRef.current = value;
    setV(value);
  }, [value]);

  async function flush() {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
    const next = pendingRef.current;
    if (next === null || next === sendingRef.current) return;
    if (next === savedRef.current) { pendingRef.current = null; setState('idle'); return; }
    sendingRef.current = next;
    setState('saving');
    try {
      await commitRef.current(next);
      savedRef.current = next;
      if (pendingRef.current === next) pendingRef.current = null;
      setState('saved');
    } catch {
      setState('error'); // The text stays, the retry is offered right here.
    } finally {
      if (sendingRef.current === next) sendingRef.current = null;
    }
  }

  function handleChange(next: string) {
    setV(next);
    setState('idle');
    pendingRef.current = next;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(flush, AUTOSAVE_DELAY); // auto-save shortly after typing stops
  }

  // Flush when navigating away or switching to another app, so text is never lost.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') void flush(); };
    document.addEventListener('visibilitychange', onHide);
    return () => { document.removeEventListener('visibilitychange', onHide); void flush(); };
  }, []);

  return (
    <div>
      <div className="flex min-h-5 items-center justify-between gap-3 mb-1.5">
        <label htmlFor={id} className="text-[13px] font-medium text-secondary">{label}</label>
        <span role="status" className="shrink-0 text-xs text-muted">
          {state === 'saving' && 'Speichert …'}
          {state === 'saved' && 'Gespeichert'}
          {state === 'error' && <button type="button" className="font-semibold text-red underline underline-offset-2" onClick={() => void flush()}>Nicht gespeichert, erneut versuchen</button>}
        </span>
      </div>
      <textarea
        id={id}
        value={v}
        onChange={(e) => handleChange(e.target.value)}
        onBlur={() => void flush()}
        rows={rows}
        placeholder={placeholder}
        className="input resize-none leading-relaxed"
      />
    </div>
  );
}
