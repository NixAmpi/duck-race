import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useState } from 'react';

interface Message {
  id: number;
  text: string;
}

export type Notify = (text: string) => void;

export function useToast(): { message: Message | null; notify: Notify } {
  const [message, setMessage] = useState<Message | null>(null);
  const notify = useCallback<Notify>((text) => setMessage({ id: Date.now() + Math.random(), text }), []);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(null), 3200);
    return () => window.clearTimeout(timer);
  }, [message]);
  return { message, notify };
}

export function Toast({ message }: { message: Message | null }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] z-50 flex justify-center px-4"
    >
      <AnimatePresence mode="wait">
        {message && (
          <motion.p
            key={message.id}
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            className="max-w-md rounded-2xl bg-lagoon-950 px-5 py-3 text-center text-sm font-semibold text-white shadow-glass"
          >
            {message.text}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
