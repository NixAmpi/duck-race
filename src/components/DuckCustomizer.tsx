import { motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, RotateCcw, Shuffle, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { audio } from '../lib/audio';
import { ACCESSORIES, MAX_NAME_LENGTH, PALETTES, PATTERNS, getPalette, sameLook, uniqueLook } from '../lib/ducks';
import type { DuckLook, Participant } from '../types';
import { DuckAvatar } from './DuckAvatar';
import { Button } from './ui/Button';

interface Props {
  people: Participant[];
  index: number;
  onIndex: (index: number) => void;
  onPatch: (id: string, change: Partial<Participant>) => void;
  onCommitName: (id: string) => void;
  onClose: () => void;
}

type Tab = 'colour' | 'pattern' | 'hats' | 'themes';
const TABS: { id: Tab; label: string }[] = [
  { id: 'colour', label: 'Colour' },
  { id: 'pattern', label: 'Pattern' },
  { id: 'hats', label: 'Hats' },
  { id: 'themes', label: 'Themes' },
];

const pairKey = (l: Pick<DuckLook, 'palette' | 'accessory'>) => `${l.palette}/${l.accessory}`;

/** Dialog for one duck: name and look, with a live preview. */
export function DuckCustomizer({ people, index, onIndex, onPatch, onCommitName, onClose }: Props) {
  const person = people[index];
  const panel = useRef<HTMLDivElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<Tab>('colour');
  const [cheer, setCheer] = useState(0);
  /** Each duck's look when the dialog first showed it, for Reset. */
  const original = useRef(new Map<string, DuckLook>());
  if (person && !original.current.has(person.id)) original.current.set(person.id, person.look);
  const others = new Set(people.filter((_, i) => i !== index).map((p) => pairKey(p.look)));

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => opener?.focus();
  }, []);

  useEffect(() => {
    if (!cheer) return;
    const timer = window.setTimeout(() => setCheer(0), 1300);
    return () => window.clearTimeout(timer);
  }, [cheer]);

  if (!person) return null;
  const label = person.name || `Duck ${index + 1}`;
  const look = person.look;
  const start = original.current.get(person.id) ?? look;
  const setLook = (change: Partial<DuckLook>) => onPatch(person.id, { look: { ...look, ...change } });
  const go = (step: number) => {
    onCommitName(person.id);
    onIndex((index + step + people.length) % people.length);
  };
  const close = () => {
    onCommitName(person.id);
    onClose();
  };

  // Keep Tab inside the dialog; Escape closes it.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== 'Tab' || !panel.current) return;
    const items = panel.current.querySelectorAll<HTMLElement>('button:not(:disabled):not([tabindex="-1"]), input');
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const onTabKey = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = TABS[(TABS.findIndex((t) => t.id === tab) + step + TABS.length) % TABS.length].id;
    setTab(next);
    tabs.current?.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus();
  };

  const takenMark = <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-ink/40 ring-2 ring-white" aria-hidden />;
  const takenTitle = (name: string, taken: boolean) => (taken ? `${name} (another duck has this look)` : name);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center sm:p-4" onKeyDown={onKeyDown}>
      <motion.div
        className="absolute inset-0 bg-navy/55 backdrop-blur-[2px]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={close}
        aria-hidden
      />
      <motion.div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="customizer-title"
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 24, opacity: 0, transition: { duration: 0.16 } }}
        transition={{ type: 'spring', stiffness: 380, damping: 34 }}
        className="relative flex max-h-[94dvh] w-full max-w-[460px] flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl"
      >
        {/* Stage */}
        <div className="relative flex h-40 shrink-0 items-end justify-center overflow-hidden bg-[linear-gradient(#bfe8f2_0%,#e3f6f4_54%,#56c3cf_54%,#2a9fb4_100%)] sm:h-44">
          <h2 id="customizer-title" className="absolute left-4 top-3 text-xs font-extrabold uppercase tracking-[.14em] text-ink/70">
            Duck {index + 1} of {people.length}
          </h2>
          <Button icon variant="ghost" className="!absolute right-1.5 top-1.5 !text-ink hover:!bg-white/50" aria-label="Close" onClick={close}>
            <X size={20} aria-hidden />
          </Button>
          <Button icon variant="ghost" className="!absolute left-1.5 top-1/2 -translate-y-1/2 !text-ink hover:!bg-white/50" aria-label="Previous duck" onClick={() => go(-1)} disabled={people.length < 2}>
            <ChevronLeft size={22} aria-hidden />
          </Button>
          <Button icon variant="ghost" className="!absolute right-1.5 top-1/2 -translate-y-1/2 !text-ink hover:!bg-white/50" aria-label="Next duck" onClick={() => go(1)} disabled={people.length < 2}>
            <ChevronRight size={22} aria-hidden />
          </Button>
          <button
            type="button"
            aria-label={`Quack, ${label}`}
            title="Tap to quack"
            onClick={() => {
              audio.unlock();
              audio.quack(0.9 + Math.random() * 0.3);
              setCheer((c) => c + 1);
            }}
            className="relative mb-1 rounded-full transition active:scale-95"
          >
            <motion.div key={cheer} animate={cheer ? { y: [0, -18, 0] } : undefined} transition={{ duration: 0.45, ease: 'easeOut' }}>
              <DuckAvatar look={look} size={140} animated celebrate={cheer > 0} />
            </motion.div>
          </button>
        </div>

        <div className="overflow-y-auto px-4 pb-3 pt-3">
          <label htmlFor="duck-name" className="label">
            Name
          </label>
          <input
            id="duck-name"
            data-autofocus
            className="field mt-1.5 font-bold"
            value={person.name}
            maxLength={MAX_NAME_LENGTH}
            placeholder={`Duck ${index + 1}`}
            autoComplete="off"
            onChange={(e) => onPatch(person.id, { name: e.target.value })}
            onBlur={() => onCommitName(person.id)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />

          <div ref={tabs} role="tablist" aria-label="Look" className="mt-4 grid grid-cols-4 gap-1 rounded-xl bg-mist p-1" onKeyDown={onTabKey}>
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`look-tab-${t.id}`}
                data-tab={t.id}
                aria-selected={tab === t.id}
                aria-controls="look-panel"
                tabIndex={tab === t.id ? 0 : -1}
                onClick={() => setTab(t.id)}
                className={`min-h-[44px] rounded-lg text-sm font-bold transition ${tab === t.id ? 'bg-white text-ink shadow-sm' : 'text-ink-soft hover:text-ink'}`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div id="look-panel" role="tabpanel" aria-labelledby={`look-tab-${tab}`} className="mt-3 min-h-[8.5rem]">
            {tab === 'colour' && (
              <div role="group" aria-label={`Colour for ${label}`}>
                <p className="label mb-1.5">{getPalette(look.palette).name}</p>
                <div className="grid grid-cols-6 gap-1">
                  {PALETTES.map((p) => {
                    const taken = others.has(pairKey({ palette: p.id, accessory: look.accessory }));
                    return (
                      <button
                        key={p.id}
                        type="button"
                        title={takenTitle(p.name, taken)}
                        aria-label={p.name}
                        aria-pressed={look.palette === p.id}
                        onClick={() => setLook({ palette: p.id })}
                        className="relative flex h-11 items-center justify-center rounded-xl transition hover:bg-mist"
                      >
                        <span
                          className={`h-8 w-8 rounded-full ring-offset-2 ${look.palette === p.id ? 'ring-[2.5px] ring-ink' : 'ring-1 ring-ink/10'}`}
                          style={{ background: `radial-gradient(circle at 35% 30%, ${p.light}, ${p.body} 50%, ${p.shade})` }}
                        />
                        {taken && takenMark}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {tab === 'pattern' && (
              <div role="group" aria-label={`Pattern for ${label}`} className="grid grid-cols-3 gap-1.5">
                {PATTERNS.map((pt) => (
                  <button
                    key={pt.id}
                    type="button"
                    aria-pressed={look.pattern === pt.id}
                    onClick={() => setLook({ pattern: pt.id })}
                    className={`flex h-[4.25rem] items-center gap-1 rounded-xl bg-mist pl-1 pr-2 text-left text-xs font-bold transition hover:bg-mist-dark ${
                      look.pattern === pt.id ? 'ring-[2.5px] ring-inset ring-ink' : ''
                    }`}
                  >
                    <DuckAvatar look={{ ...look, accessory: 'none', pattern: pt.id }} size={52} />
                    <span className="min-w-0 leading-tight">{pt.name}</span>
                  </button>
                ))}
              </div>
            )}

            {(tab === 'hats' || tab === 'themes') && (
              <div role="group" aria-label={`${tab === 'hats' ? 'Accessory' : 'Theme'} for ${label}`} className="grid grid-cols-5 gap-1.5">
                {ACCESSORIES.filter((a) => Boolean(a.theme) === (tab === 'themes')).map((a) => {
                  const taken = others.has(pairKey({ palette: look.palette, accessory: a.id }));
                  return (
                    <button
                      key={a.id}
                      type="button"
                      title={takenTitle(a.name, taken)}
                      aria-label={a.name}
                      aria-pressed={look.accessory === a.id}
                      onClick={() => setLook({ accessory: a.id })}
                      className={`relative flex h-[3.75rem] items-center justify-center rounded-xl bg-mist transition hover:bg-mist-dark ${
                        look.accessory === a.id ? 'ring-[2.5px] ring-inset ring-ink' : ''
                      }`}
                    >
                      <DuckAvatar look={{ ...look, accessory: a.id }} size={50} />
                      {taken && takenMark}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 gap-2 border-t border-ink/[.07] p-3 pb-[calc(.75rem+env(safe-area-inset-bottom))]">
          <Button
            icon
            title="Reset look"
            aria-label="Reset look"
            disabled={sameLook(look, start)}
            onClick={() => onPatch(person.id, { look: start })}
          >
            <RotateCcw size={18} aria-hidden />
          </Button>
          <Button onClick={() => onPatch(person.id, { look: uniqueLook(people.filter((p) => p.id !== person.id).map((p) => p.look)) })}>
            <Shuffle size={17} aria-hidden /> Randomize
          </Button>
          <Button variant="primary" className="flex-1" onClick={close}>
            Done
          </Button>
        </div>
      </motion.div>
    </div>
  );
}
