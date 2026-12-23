import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDownUp, ClipboardList, Copy, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { memo, useCallback, useRef, useState, type ClipboardEvent, type Dispatch, type FormEvent, type SetStateAction } from 'react';
import { MAX_DUCKS, MAX_NAME_LENGTH, addParticipants, cleanName, newId, parseNames, uniqueLook, withNewLooks } from '../lib/ducks';
import { shuffled } from '../lib/race';
import type { Participant } from '../types';
import { DURATION, MOTION } from '../lib/motion';
import { DuckAvatar } from './DuckAvatar';
import { DuckCustomizer } from './DuckCustomizer';
import type { Notify } from './Toast';
import { Button } from './ui/Button';

const FOLD_AT = 12;

interface Props {
  participants: Participant[];
  onChange: Dispatch<SetStateAction<Participant[]>>;
  notify: Notify;
}

export function ParticipantsPanel({ participants, onChange, notify }: Props) {
  const [name, setName] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulk, setBulk] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  /** On phones and tablets, long lists fold after the first rows. */
  const [folded, setFolded] = useState(true);
  const nameInput = useRef<HTMLInputElement>(null);

  // Single rows animate in and out. A bulk change (replace, clear) swaps the whole list at once.
  const shownIds = useRef<string[]>([]);
  const generation = useRef(0);
  const ids = participants.map((p) => p.id);
  if (ids.join() !== shownIds.current.join()) {
    const now = new Set(ids);
    if (shownIds.current.filter((id) => !now.has(id)).length > 1) generation.current++;
    shownIds.current = ids;
  }

  const full = participants.length >= MAX_DUCKS;
  const typed = parseNames(name);
  const bulkNames = parseNames(bulk);
  const capMessage = `A race holds up to ${MAX_DUCKS} ducks.`;

  /** Adds names to the list (or replaces it) and reports what happened. */
  const addNames = (names: string[], replace = false) => {
    const room = replace ? MAX_DUCKS : MAX_DUCKS - participants.length;
    const added = Math.min(room, names.length);
    if (added === 0) {
      notify(capMessage);
      return false;
    }
    onChange((list) => addParticipants(replace ? [] : list, names));
    const skipped = names.length - added;
    if (names.length > 1 || skipped || replace) {
      const ducks = `${added} ${added === 1 ? 'duck' : 'ducks'}`;
      notify(`${replace ? `List replaced with ${ducks}` : `Added ${ducks}`}${skipped ? `. ${skipped} left out: ${capMessage.toLowerCase()}` : '.'}`);
    }
    return true;
  };

  const addTyped = (event: FormEvent) => {
    event.preventDefault();
    const names = typed.length > 1 ? typed : [cleanName(name)].filter(Boolean);
    if (names.length === 0) return;
    if (addNames(names)) setName('');
    nameInput.current?.focus();
  };

  // A pasted column of names becomes one comma-separated line, ready to add at once.
  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData('text');
    if (!/[\n\r\t;]/.test(text)) return;
    event.preventDefault();
    const names = parseNames(text);
    setName((current) => [current.trim(), names.join(', ')].filter(Boolean).join(', '));
  };

  const addBulk = (replace: boolean) => {
    if (!addNames(bulkNames, replace)) return;
    setBulk('');
    setBulkOpen(false);
  };

  const patch = useCallback(
    (id: string, change: Partial<Participant>) =>
      onChange((list) => list.map((p) => (p.id === id ? { ...p, ...change } : p))),
    [onChange],
  );

  const commitName = useCallback(
    (id: string) =>
      onChange((list) => list.map((p, i) => (p.id === id ? { ...p, name: cleanName(p.name) || `Duck ${i + 1}` } : p))),
    [onChange],
  );

  const duplicate = useCallback(
    (id: string) =>
      onChange((list) => {
        const i = list.findIndex((p) => p.id === id);
        if (i < 0 || list.length >= MAX_DUCKS) return list;
        const copy: Participant = { ...list[i], id: newId(), look: uniqueLook(list.map((p) => p.look)) };
        return [...list.slice(0, i + 1), copy, ...list.slice(i + 1)];
      }),
    [onChange],
  );

  const remove = useCallback((id: string) => onChange((list) => list.filter((p) => p.id !== id)), [onChange]);
  const open = useCallback((index: number) => setEditing(index), []);
  const editIndex = editing !== null && editing < participants.length ? editing : null;

  return (
    <section className="card flex min-h-0 flex-col" aria-labelledby="participants-title">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="participants-title" className="text-lg font-extrabold">
          Ducks
        </h2>
        <span className="text-sm font-bold tabular-nums text-ink-soft">
          {participants.length}
          <span className="text-ink-soft/60"> / {MAX_DUCKS}</span>
        </span>
      </div>

      <form onSubmit={addTyped} className="flex gap-2">
        <input
          ref={nameInput}
          className="field min-w-0 flex-1"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onPaste={onPaste}
          maxLength={typed.length > 1 ? undefined : MAX_NAME_LENGTH}
          placeholder="Add a name, or paste a list"
          aria-label="Name to add"
          enterKeyHint="done"
          autoComplete="off"
        />
        <Button type="submit" variant="primary" disabled={!name.trim()}>
          <Plus size={18} aria-hidden /> {typed.length > 1 ? `Add ${typed.length}` : 'Add'}
        </Button>
      </form>

      <div className="mt-2 flex flex-wrap gap-1" role="toolbar" aria-label="List tools">
        <Button size="sm" variant="ghost" aria-expanded={bulkOpen} aria-controls="bulk-add" onClick={() => setBulkOpen((v) => !v)}>
          <ClipboardList size={16} aria-hidden /> Bulk add
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onChange(withNewLooks)} disabled={participants.length === 0}>
          <Sparkles size={16} aria-hidden /> New looks
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onChange((list) => shuffled(list, Math.random))} disabled={participants.length < 2}>
          <ArrowDownUp size={16} aria-hidden /> Shuffle order
        </Button>
        {confirmClear ? (
          <div role="group" aria-label="Confirm clear all" className="flex items-center gap-1 rounded-xl bg-red-50 pl-3">
            <span className="text-sm font-bold text-coral-dark">Remove everyone?</span>
            <Button
              size="sm"
              variant="danger"
              autoFocus
              onClick={() => {
                onChange([]);
                setEditing(null);
                setConfirmClear(false);
              }}
            >
              Clear
            </Button>
            <Button icon variant="ghost" aria-label="Keep participants" onClick={() => setConfirmClear(false)}>
              <X size={18} aria-hidden />
            </Button>
          </div>
        ) : (
          <Button size="sm" variant="ghost" className="sm:ml-auto" onClick={() => setConfirmClear(true)} disabled={participants.length === 0}>
            <Trash2 size={16} aria-hidden /> Clear all
          </Button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {bulkOpen && (
          <motion.div
            id="bulk-add"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="-mx-1 overflow-hidden px-1"
          >
            <label htmlFor="bulk-names" className="label mb-1.5 mt-3 block">
              One per line, or separated by commas, semicolons or tabs
            </label>
            <textarea
              id="bulk-names"
              className="field min-h-[112px] resize-y py-3"
              value={bulk}
              onChange={(e) => setBulk(e.target.value)}
              placeholder={'Ana\nBen, Carlo; Dani'}
            />
            <div className="mb-1 mt-2 flex flex-wrap gap-2">
              <Button variant="primary" disabled={bulkNames.length === 0 || full} onClick={() => addBulk(false)}>
                Add {bulkNames.length}
              </Button>
              <Button disabled={bulkNames.length === 0} onClick={() => addBulk(true)}>
                Replace list
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {participants.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-ink/15 px-4 py-10 text-center text-sm text-ink-soft">
          No ducks yet. Add at least two names to race.
        </p>
      ) : (
        <>
          <ul className="-mx-1 mt-2 grid min-h-0 grid-cols-[minmax(0,1fr)] gap-x-2 gap-y-1 p-1 sm:grid-cols-2 lg:max-h-[min(36rem,calc(100dvh-17rem))] lg:overflow-y-auto">
            <AnimatePresence initial={false} key={generation.current}>
              {participants.map((p, i) => (
                <Row
                  key={p.id}
                  person={p}
                  index={i}
                  folded={folded && i >= FOLD_AT}
                  canCopy={!full}
                  onPatch={patch}
                  onCommit={commitName}
                  onCopy={duplicate}
                  onRemove={remove}
                  onOpen={open}
                />
              ))}
            </AnimatePresence>
          </ul>
          {participants.length > FOLD_AT && (
            <Button size="sm" variant="ghost" className="mt-1 w-full lg:hidden" aria-expanded={!folded} onClick={() => setFolded((f) => !f)}>
              {folded ? `Show all ${participants.length} ducks` : 'Show fewer'}
            </Button>
          )}
        </>
      )}

      <AnimatePresence>
        {editIndex !== null && (
          <DuckCustomizer
            people={participants}
            index={editIndex}
            onIndex={setEditing}
            onPatch={patch}
            onCommitName={commitName}
            onClose={() => setEditing(null)}
          />
        )}
      </AnimatePresence>
    </section>
  );
}

interface RowProps {
  person: Participant;
  index: number;
  folded: boolean;
  canCopy: boolean;
  onPatch: (id: string, change: Partial<Participant>) => void;
  onCommit: (id: string) => void;
  onCopy: (id: string) => void;
  onRemove: (id: string) => void;
  onOpen: (index: number) => void;
}

const Row = memo(function Row({ person, index, folded, canCopy, onPatch, onCommit, onCopy, onRemove, onOpen }: RowProps) {
  const label = person.name || `Duck ${index + 1}`;
  return (
    <motion.li
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96, transition: { duration: DURATION.fast } }}
      transition={MOTION.snap}
      className={`group flex items-center gap-1 rounded-xl py-0.5 pl-0.5 transition-colors hover:bg-mist-light focus-within:bg-mist-light ${folded ? 'max-lg:hidden' : ''}`}
    >
      <span className="w-6 shrink-0 text-right text-xs font-bold tabular-nums text-ink-soft/70" aria-hidden>
        {index + 1}
      </span>
      <button
        type="button"
        onClick={() => onOpen(index)}
        aria-haspopup="dialog"
        aria-label={`Customize ${label}`}
        title="Customize"
        className="shrink-0 rounded-xl bg-mist p-0.5 transition hover:bg-mist-dark active:scale-95"
      >
        <DuckAvatar look={person.look} size={40} />
      </button>
      <input
        value={person.name}
        onChange={(e) => onPatch(person.id, { name: e.target.value })}
        onBlur={() => onCommit(person.id)}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        maxLength={MAX_NAME_LENGTH}
        placeholder={`Duck ${index + 1}`}
        aria-label={`Name of duck ${index + 1}`}
        autoComplete="off"
        className="h-11 min-w-0 flex-1 rounded-lg bg-transparent px-2 text-[15px] font-bold text-ellipsis hover:bg-white focus:bg-white"
      />
      <Button
        icon
        variant="ghost"
        className="sm:opacity-50 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
        disabled={!canCopy}
        onClick={() => onCopy(person.id)}
        aria-label={`Add another duck for ${label}`}
        title="Add another duck"
      >
        <Copy size={16} aria-hidden />
      </Button>
      <Button
        icon
        variant="ghost"
        className="sm:opacity-50 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
        onClick={() => onRemove(person.id)}
        aria-label={`Delete ${label}`}
        title="Delete"
      >
        <Trash2 size={16} aria-hidden />
      </Button>
    </motion.li>
  );
});
