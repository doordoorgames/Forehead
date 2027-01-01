import type { CSSProperties } from 'react';
import { getParty } from '@/lib/party';
import { useLang } from '@/context/LanguageContext';

/** The end of every game: the admin starts another round or takes everyone back; the rest wait. */
export default function RoundOver({ isHost, onAnother, onGoHome, primary, secondary, text, stacked }: {
  isHost: boolean;
  onAnother: () => void;
  onGoHome: () => void;
  primary?: CSSProperties;
  secondary?: CSSProperties;
  text?: CSSProperties;
  /** Charades: gold lines, one button over the other. */
  stacked?: boolean;
}) {
  const { t } = useLang();
  const party = getParty();
  if (!isHost && stacked) return <p className="ch-foot">{t.waitingAdmin}</p>;
  if (!isHost) return <p className="text-xl font-bold text-center" style={text}>{t.waitingAdmin}</p>;
  if (stacked) return (
    <div className="ch-stack">
      <button type="button" className="ch-row" onClick={onAnother}>{t.anotherRound}</button>
      <button type="button" className="ch-row" onClick={() => (party ? void party.leave() : onGoHome())}>{t.backToDordor}</button>
    </div>
  );
  const shape = 'min-h-14 px-7 py-2 text-xl font-black transition-transform active:scale-95';
  return (
    <div className="round-over flex flex-wrap justify-center gap-3">
      <button type="button" className={shape} style={{ borderRadius: 0, ...text, ...primary }} onClick={onAnother}>{t.anotherRound}</button>
      <button type="button" className={shape} style={{ borderRadius: 0, ...text, ...secondary }} onClick={() => (party ? void party.leave() : onGoHome())}>{t.backToDordor}</button>
    </div>
  );
}
