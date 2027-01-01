import './charades-host.css';
import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { Loader2, Copy, Check } from 'lucide-react';
import { useLang } from '@/context/LanguageContext';
import { BackArrow } from '@/components/BackArrow';
import type { RoomState } from '@/hooks/useGameSocket';
import RoomJoinQR from '@/components/RoomJoinQR';
import PartyPlayers from '@/components/PartyPlayers';
import RoundOver from '@/components/RoundOver';
import { getParty, useParty } from '@/lib/party';

const TURN_DURATION = 60;

// ─── SHARED PIECES ────────────────────────────────────────────────────────────

/** Corner button (back), the title, and a free corner where the party's "Players" button sits. */
function Top({ title, onBack, backLabel, t }: { title: string; onBack?: () => void; backLabel?: string; t: any }) {
  return (
    <header className="ch-top">
      {onBack ? <button type="button" className="ch-corner" onClick={onBack} aria-label={backLabel}><BackArrow />{t.back}</button> : <span />}
      <h1>{title}</h1>
      <span />
    </header>
  );
}

function Clock({ seconds, timesUp, wordNumber, t }: { seconds: number; timesUp: boolean; wordNumber: number; t: any }) {
  return (
    <div className="ch-time">
      {timesUp ? <p className="ch-up">{t.charadesTimesUp}</p> : (
        <div className={seconds <= 10 ? 'ch-clock is-last' : 'ch-clock'}>
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle className="track" cx="60" cy="60" r="55" />
            <circle className="left" cx="60" cy="60" r="55" pathLength={TURN_DURATION} strokeDasharray={`${seconds} ${TURN_DURATION}`} />
          </svg>
          <b>{seconds}</b>
        </div>
      )}
      <p>{t.charadesWordNumber} {wordNumber}</p>
    </div>
  );
}

/** The word, written on the card in the player's hands. It shrinks until it fits the card. */
function HeldWord({ word }: { word: string }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const fit = () => {
      const el = box.current, text = el?.firstElementChild as HTMLElement | null;
      if (!el || !text) return;
      const card = el.parentElement!.clientWidth;
      for (let size = 0.094; size >= 0.03; size -= 0.004) {
        el.style.fontSize = `${card * size}px`;
        if (text.offsetHeight <= el.clientHeight && text.scrollWidth <= el.clientWidth) break;
      }
    };
    fit();
    document.fonts?.ready.then(fit);
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [word]);
  return <div className="ch-hands"><div><div className="ch-word" ref={box} dir="auto"><span>{word}</span></div></div></div>;
}

// ─── MAIN COMPONENT ───────────────────────────────────────────────────────────

interface CharadesRoomProps {
  code: string;
  playerId: number;
  roomState: RoomState | null;
  socket: {
    roomState: RoomState | null;
    charadesState: any;
    error: string | null;
    kickPlayer: (playerId: number) => void;
    charadesStart: () => void;
    charadesLang: (lang: 'ar' | 'en') => void;
    charadesNext: () => void;
    charadesEndGame: () => void;
    charadesBackToLobby: () => void;
    playAgain: () => void;
  };
  onGoHome: () => void;
}

export default function CharadesRoom({ code, playerId, roomState, socket, onGoHome }: CharadesRoomProps) {
  const { t, lang, setLang, setRoomLang } = useLang();
  const isAr = lang === 'ar';

  const status = roomState?.status ?? 'waiting';

  // Everyone reads the language the admin picked for this room.
  const roomLang = roomState?.lang;
  useEffect(() => { if (roomLang) setRoomLang(roomLang); }, [roomLang]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => setRoomLang(null), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const party = getParty();
    if (!party) return;
    party.lang = lang;
    party.refresh?.();
  }, [lang]);

  const pickLang = (next: 'ar' | 'en') => { setLang(next); socket.charadesLang(next); };
  // "Back to main menu": the game ends and everyone returns to the Dordor room.
  const endGame = () => {
    socket.charadesEndGame();
    const party = getParty();
    if (party) void party.leave(); else onGoHome();
  };

  // The hands are ready before the first word, so nothing pops in.
  useEffect(() => { new Image().src = '/charades-hands.webp'; }, []);


  return (
    <div className="ch" dir={isAr ? 'rtl' : 'ltr'}>
      {socket.error && <div className="ch-error">{socket.error}</div>}

      {status === 'waiting' && roomState && (
        <CharadesLobbyView
          roomCode={code}
          playerId={playerId}
          roomState={roomState}
          onStart={socket.charadesStart}
          onLang={pickLang}
          lang={lang}
          onKick={socket.kickPlayer}
          t={t}
        />
      )}

      {status === 'charades_playing' && (
        <CharadesGameView
          playerId={playerId}
          roomState={roomState}
          charadesState={socket.charadesState}
          onNext={socket.charadesNext}
          onEndGame={endGame}
          onBackToLobby={socket.charadesBackToLobby}
          t={t}
        />
      )}

      {status === 'finished' && (
        <CharadesFinishedView isHost={!!roomState?.players.find((p) => p.id === playerId)?.isHost} onAnother={socket.playAgain} onGoHome={onGoHome} t={t} />
      )}
    </div>
  );
}

// ─── LOBBY VIEW ───────────────────────────────────────────────────────────────

function CharadesLobbyView({
  roomCode, playerId, roomState, onStart, onLang, lang, onKick, t,
}: {
  roomCode: string;
  playerId: number;
  roomState: RoomState;
  onStart: () => void;
  onLang: (lang: 'ar' | 'en') => void;
  lang: string;
  onKick: (playerId: number) => void;
  t: any;
}) {
  const party = useParty();
  const [copied, setCopied] = useState(false);
  const players = roomState.players;
  const isHost = players.find(p => p.id === playerId)?.isHost ?? false;
  const connected = players.filter(p => p.connected);
  const canStart = connected.length >= 2 && (!party || party.ready());

  const handleCopy = () => {
    navigator.clipboard.writeText(party?.code ?? roomCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <>
      <Top title={t.charadesLobbyTitle} t={t} />
      <div className="ch-mid">
        {isHost && (
          <div className="ch-langs" role="group" aria-label={t.charadesLanguage}>
            <button type="button" lang="ar" aria-pressed={lang === 'ar'} onClick={() => onLang('ar')}>العربية</button>
            <button type="button" lang="en" aria-pressed={lang === 'en'} onClick={() => onLang('en')}>English</button>
          </div>
        )}
        <div>
          <p className="ch-small">{t.roomCodeLabel}</p>
          <button type="button" className="ch-code" onClick={handleCopy} aria-label={t.roomCodeLabel}>
            {party?.code ?? roomCode}
            {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          </button>
        </div>
        <RoomJoinQR roomCode={roomCode} mode="charades" />
        <div className="ch-players">
          <p className="ch-small">{t.players} ({connected.length})</p>
          {party ? <PartyPlayers roomState={roomState} onKick={onKick} /> : (
            <ul>
              {players.map(p => (
                <li key={p.id}>{p.name} {p.id === playerId && <small>{t.you}</small>} {p.isHost && <small>{t.host}</small>}</li>
              ))}
            </ul>
          )}
        </div>
        {!isHost && <p className="ch-wait"><Loader2 className="animate-spin" aria-hidden="true" />{t.charadesWaitingToStart}</p>}
        {isHost && !canStart && <p className="ch-wait">{connected.length < 2 ? t.charadesNeedPlayers : party?.waitingText()}</p>}
      </div>
      {isHost && (
        <div className="ch-stack">
          <button type="button" className="ch-row" disabled={!canStart} onClick={onStart}>{t.charadesStartGame}</button>
        </div>
      )}
    </>
  );
}

// ─── GAME VIEW (timer logic lives here) ───────────────────────────────────────

function CharadesGameView({
  playerId, roomState, charadesState, onNext, onEndGame, onBackToLobby, t,
}: {
  playerId: number;
  roomState: RoomState | null;
  charadesState: any;
  onNext: () => void;
  onEndGame: () => void;
  onBackToLobby: () => void;
  t: any;
}) {
  const [timeLeft, setTimeLeft] = useState(TURN_DURATION);
  const [timesUp, setTimesUp] = useState(false);
  const onNextRef = useRef(onNext);
  onNextRef.current = onNext;

  // Build a stable key that identifies the current turn
  const turnKey = charadesState
    ? `${charadesState.performerName}-${charadesState.wordNumber}`
    : null;

  // Reset timer whenever turn changes
  useEffect(() => {
    if (!turnKey) return;
    setTimeLeft(TURN_DURATION);
    setTimesUp(false);
  }, [turnKey]);

  // Countdown tick
  useEffect(() => {
    if (!turnKey || timesUp) return;

    const interval = setInterval(() => {
      setTimeLeft(prev => {
        if (prev <= 1) {
          clearInterval(interval);
          setTimesUp(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [turnKey, timesUp]);

  // When time's up AND this client is host → auto-advance
  useEffect(() => {
    if (!timesUp || !charadesState?.isHost) return;
    const timeout = setTimeout(() => {
      onNextRef.current();
    }, 1500);
    return () => clearTimeout(timeout);
  }, [timesUp, charadesState?.isHost]);

  if (!charadesState) {
    return (
      <div className="ch-mid"><Loader2 className="ch-spin animate-spin" /></div>
    );
  }

  const { isHost, isPerformer, performerName, nextPerformerName, word, wordNumber } = charadesState;

  // Host always gets End Turn — check isHost first.
  // When host is also performer, HostGameView shows the word.
  if (isHost) {
    return (
      <HostGameView
        word={word}
        isPerformer={isPerformer}
        performerName={performerName}
        nextPerformerName={nextPerformerName}
        wordNumber={wordNumber}
        timeLeft={timeLeft}
        timesUp={timesUp}
        onNext={onNext}
        onEndGame={onEndGame}
        onBackToLobby={onBackToLobby}
        t={t}
      />
    );
  }

  if (isPerformer) {
    return (
      <PerformerView
        word={word}
        wordNumber={wordNumber}
        timeLeft={timeLeft}
        timesUp={timesUp}
        t={t}
      />
    );
  }

  return (
    <SpectatorView
      performerName={performerName}
      wordNumber={wordNumber}
      timeLeft={timeLeft}
      timesUp={timesUp}
      t={t}
    />
  );
}

// ─── PERFORMER VIEW ───────────────────────────────────────────────────────────

function PerformerView({ word, wordNumber, timeLeft, timesUp, t }: {
  word?: string; wordNumber: number; timeLeft: number; timesUp: boolean; t: any;
}) {
  return (
    <>
      <HeldWord word={word ?? '…'} />
      <Top title={t.charadesYourTurn} t={t} />
      <Clock seconds={timeLeft} timesUp={timesUp} wordNumber={wordNumber} t={t} />
      <p className="ch-foot">{t.charadesPerformWord}</p>
    </>
  );
}

// ─── HOST GAME VIEW ───────────────────────────────────────────────────────────

function HostGameView({
  word, isPerformer, performerName, nextPerformerName, wordNumber,
  timeLeft, timesUp,
  onNext, onEndGame, onBackToLobby, t,
}: {
  word?: string; isPerformer: boolean; performerName: string; nextPerformerName: string;
  wordNumber: number;
  timeLeft: number; timesUp: boolean;
  onNext: () => void; onEndGame: () => void; onBackToLobby: () => void;
  t: any;
}) {
  return (
    <>
      {isPerformer && <HeldWord word={word ?? '…'} />}
      <Top title={isPerformer ? t.charadesYourTurn : t.charadesLobbyTitle} onBack={onBackToLobby} backLabel={t.backToLobby} t={t} />
      <Clock seconds={timeLeft} timesUp={timesUp} wordNumber={wordNumber} t={t} />
      <div className="ch-mid">
        {!isPerformer && (
          <div>
            <p className="ch-small">{t.charadesCurrentPerformer}</p>
            <p className="ch-name" dir="auto">{performerName}</p>
          </div>
        )}
        {!isPerformer && nextPerformerName && nextPerformerName !== performerName && (
          <p className="ch-next">{t.charadesUpNext}: <bdi>{nextPerformerName}</bdi></p>
        )}
      </div>
      <div className="ch-stack">
        <button type="button" className="ch-row" onClick={onNext}>{t.charadesEndTurn} <small>({t.charadesEndTurnNote})</small></button>
        <button type="button" className="ch-row" onClick={onEndGame}>{t.charadesEndGame} <small>({t.charadesEndGameNote})</small></button>
      </div>
    </>
  );
}

// ─── SPECTATOR VIEW ───────────────────────────────────────────────────────────

function SpectatorView({ performerName, wordNumber, timeLeft, timesUp, t }: {
  performerName: string; wordNumber: number; timeLeft: number; timesUp: boolean; t: any;
}) {
  return (
    <>
      <Top title={t.charadesLobbyTitle} t={t} />
      <Clock seconds={timeLeft} timesUp={timesUp} wordNumber={wordNumber} t={t} />
      <div className="ch-mid">
        <div>
          <p className="ch-name">{(t.charadesWatchingTitle as string).replace('{name}', performerName)}</p>
          <p className="ch-small">{t.charadesWatchingDesc}</p>
        </div>
      </div>
    </>
  );
}

// ─── FINISHED VIEW ────────────────────────────────────────────────────────────

function CharadesFinishedView({ isHost, onAnother, onGoHome, t }: { isHost: boolean; onAnother: () => void; onGoHome: () => void; t: any }) {
  return (
    <>
      <Top title={t.charadesLobbyTitle} t={t} />
      <div className="ch-mid"><p className="ch-name">{t.gameOver}</p></div>
      <RoundOver stacked isHost={isHost} onAnother={onAnother} onGoHome={onGoHome} />
    </>
  );
}
