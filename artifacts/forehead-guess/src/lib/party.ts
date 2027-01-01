import { useEffect, useState } from 'react';

/** The dordor.games party helper, loaded from www.dordor.games/party.js in index.html. */
interface DordorParty {
  on: boolean;
  entering: boolean;
  host: boolean;
  lost: boolean;
  name: string;
  code: string;
  joinUrl: string;
  state: { guests: Array<{ name: string; here: boolean }> } | null;
  enter(game: {
    resume(code: string): Promise<boolean>;
    create(name: string): Promise<string>;
    join(code: string, name: string): Promise<void>;
    open(code: string): void;
  }): Promise<void>;
  lobby(code: string): void;
  watch(code: string): void;
  leave(): Promise<void>;
  mount(el: HTMLElement, options: {
    extras: () => Array<{ name: string; here: boolean }>;
    kick: (name: string) => void | Promise<void>;
  }): void;
  /** Outside the lobby: who is playing, and how to remove somebody. */
  game?(options: {
    extras: () => Array<{ name: string; here: boolean }>;
    kick: (name: string) => void | Promise<void>;
  }): void;
  onchange(fn: () => void): () => void;
  /** Leaves a start page for www.dordor.games when there is no party. */
  toDordor(): boolean;
  /** The admin already said yes to one token on dordor.games. True once. */
  agreed?(): boolean;
  /** The language of the game on screen, when it is not the phone's own. */
  lang?: 'ar' | 'en';
  refresh?(): void;
  away(): string[];
  ready(): boolean;
  waitingText(): string;
}

declare global {
  interface Window { DordorParty?: DordorParty }
}

/** The party this phone arrived with, or null when it came on its own. */
export const getParty = () => (window.DordorParty?.on ? window.DordorParty : null);

/** Re-renders whenever somebody arrives, leaves or is removed. */
export function useParty() {
  const [, refresh] = useState(0);
  const party = getParty();
  useEffect(() => party?.onchange(() => refresh((n) => n + 1)), [party]);
  return party && !party.lost ? party : null;
}
