import './charades-host.css';
import { useState, useEffect, useRef } from 'react';
import { useLocation } from 'wouter';
import PetalSwoop from '@/components/PetalSwoop';
import grassBg from '@assets/6E21F754-65A0-4119-A739-67DD40CAA6B4_1780250343871.png';
import { BackArrow } from '@/components/BackArrow';
import './charades-host.css';
import charadesHowToEn from '@assets/IMG_2149_1782759041386.png';
import charadesHowToAr from '@assets/IMG_2148_1782759041386.jpeg';
import characterHowToEn from '@assets/IMG_2150_1782760713908.jpeg';
import characterHowToAr from '@assets/IMG_2151_1782760713908.jpeg';
import foreheadHowToEn from '@assets/IMG_2152_1782761534645.jpeg';
import foreheadHowToAr from '@assets/IMG_2153_1782761534644.jpeg';
import khaminLogo from '@assets/IMG_1974_1780586546169.png';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useCreateRoom, useJoinRoom } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { useLang } from '@/context/LanguageContext';
import { getParty } from '@/lib/party';
import { backendUrl } from '@/lib/backend';

const createRoomSchema = z.object({
  hostName: z.string().min(1).max(20),
});

const joinRoomSchema = z.object({
  roomCode: z.string().length(5).toUpperCase(),
  playerName: z.string().min(1).max(20),
});

const modeBackPath: Record<string, string> = {
  forehead: '/forehead',
  character: '/character',
  charades: '/charades',
  dykm: '/dykm',
};

type AccessDialogState = {
  title: string;
  message: string;
  confirmText: string;
  cancelText: string;
  resolve: (confirmed: boolean) => void;
};

const Bracket = ({ children }: { children: string }) => <small style={{ color: '#140b52', textShadow: 'none', fontSize: '0.72em' }}>({children})</small>;

export default function Home({ mode }: { mode: 'forehead' | 'character' | 'charades' | 'dykm' }) {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { t, lang, setLang } = useLang();
  const [view, setView] = useState<'main' | 'create' | 'join'>('main');
  const [tutorial, setTutorial] = useState<null | 'en' | 'ar'>(null);
  const [accessDialog, setAccessDialog] = useState<AccessDialogState | null>(null);

  const askForAccess = (dialog: Omit<AccessDialogState, 'resolve'>) =>
    new Promise<boolean>((resolve) => {
      setAccessDialog({ ...dialog, resolve });
    });

  const closeAccessDialog = (confirmed: boolean) => {
    setAccessDialog((current) => {
      current?.resolve(confirmed);
      return null;
    });
  };

  // Tells the server whose no-repeat history this room uses.
  const adminHeaders = useRef<Record<string, string>>({});
  const rememberAdmin = (id?: string | number) => { if (id) adminHeaders.current['X-Dordor-Admin'] = String(id); };
  const createRoomMutation = useCreateRoom({ request: { headers: adminHeaders.current } });
  const joinRoomMutation = useJoinRoom();

  const createForm = useForm<z.infer<typeof createRoomSchema>>({
    resolver: zodResolver(createRoomSchema),
    defaultValues: { hostName: '' },
  });

  const joinForm = useForm<z.infer<typeof joinRoomSchema>>({
    resolver: zodResolver(joinRoomSchema),
    defaultValues: { roomCode: '', playerName: '' },
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const preCode = params.get('room');
    if (preCode) {
      joinForm.setValue('roomCode', preCode.toUpperCase().slice(0, 5));
      setView('join');
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Arriving with a party from dordor.games: no menu, no name, straight to the lobby.
  // Coming back here afterwards means the game is over, so return to the same room.
  useEffect(() => {
    const party = getParty();
    if (!party) {
      window.DordorParty?.toDordor();
      return;
    }
    if (!party.entering) {
      void party.leave();
      return;
    }
    const seatKey = (code: string) => `fg_seat_${code}`;
    const sit = (code: string, seat: { id: number; name: string; metered?: boolean }) => {
      if (seat.metered !== undefined) sessionStorage.setItem(`fg_metered_${code}`, seat.metered ? '1' : '0');
      sessionStorage.setItem(`fg_playerId_${code}`, String(seat.id));
      sessionStorage.setItem(`fg_playerName_${code}`, seat.name);
      sessionStorage.setItem(`fg_roomMode_${code}`, mode);
      localStorage.setItem(seatKey(code), JSON.stringify(seat));
    };
    // dordor.games already checked this when the room was created; it may have run out since.
    const canHost = async () => {
      const origin = 'https://dordorgames-production.up.railway.app';
      const ask = () => fetch(`${origin}/api/auth/me`, { credentials: 'include', headers: { Accept: 'application/json' } });
      let response = await ask();
      if (response.status === 401 && (await fetch(`${origin}/api/auth/refresh`, { method: 'POST', credentials: 'include' })).ok) response = await ask();
      if (!response.ok) throw Object.assign(new Error('ACCOUNT'), { status: response.status === 403 ? 401 : response.status });
      const account = await response.json() as { id?: string | number; role?: string; tokenBalance?: number; tokenGames?: string[]; permanentTestAccess?: boolean; remainingMinutes?: number; activeSessionEndsAt?: string | null };
      rememberAdmin(account.id);
      return account.role === 'host' && (account.permanentTestAccess === true || (account.tokenBalance ?? 0) > 0 || !!account.tokenGames?.includes(mode) ||
        (account.remainingMinutes ?? 0) > 0 || (!!account.activeSessionEndsAt && new Date(account.activeSessionEndsAt).getTime() > Date.now()));
    };
    // The same phone coming back takes its own seat again.
    const sitAgain = async (code: string) => {
      const seat = JSON.parse(localStorage.getItem(seatKey(code)) ?? 'null') as { id: number; name: string; metered?: boolean } | null;
      if (!seat || seat.name !== party.name) return false;
      const response = await fetch(backendUrl(`/api/rooms/${code}`));
      if (!response.ok) return false;
      const room = await response.json() as { status: string; players: Array<{ id: number }> };
      if (room.status === 'finished' || !room.players.some((p) => p.id === seat.id)) return false;
      sit(code, seat);
      return true;
    };
    void party.enter({
      resume: sitAgain,
      create: async (hostName) => {
        if (!(await canHost())) throw Object.assign(new Error('NO_ACCESS'), { status: 402 });
        const data = await createRoomMutation.mutateAsync({ data: { hostName, mode, lang } });
        const host = data.players.find((p) => p.isHost)!;
        sit(data.code, { id: host.id, name: host.name, metered: 'tokenRoom' in data && data.tokenRoom === true });
        return data.code;
      },
      join: async (code, playerName) => {
        if (await sitAgain(code)) return;
        const data = await joinRoomMutation.mutateAsync({ code, data: { playerName } });
        sit(code, { id: data.playerId, name: data.playerName });
      },
      open: (code) => window.location.replace(`${import.meta.env.BASE_URL.replace(/\/$/, '')}/room/${code}`),
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!tutorial) return undefined;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTutorial(null);
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [tutorial]);

  const requestCreateAccess = async () => {
    type HostAccess = { id?: string | number; tokenBalance?: number; tokenGames?: string[]; permanentTestAccess?: boolean; role?: string; remainingMinutes?: number; activeSessionEndsAt?: string | null };
    const apiOrigin = "https://dordorgames-production.up.railway.app";
    try {
      let response = await fetch(`${apiOrigin}/api/auth/me`, { credentials: 'include', headers: { Accept: 'application/json' } });
      if (response.status === 401) {
        const refreshed = await fetch(`${apiOrigin}/api/auth/refresh`, { method: 'POST', credentials: 'include' });
        if (refreshed.ok) response = await fetch(`${apiOrigin}/api/auth/me`, { credentials: 'include', headers: { Accept: 'application/json' } });
      }
      if (response.status === 401 || response.status === 403) {
        const message = lang === 'ar'
          ? 'استخدم الرموز للعب.\n\nينضم أصدقاؤك مجاناً باستخدام رمز الغرفة.'
          : 'Use tokens to play.\n\nYour friends join for free using your room code.';
        if (await askForAccess({
          title: lang === 'ar' ? 'سجّل الدخول لإنشاء غرفة' : 'Sign in to create a room',
          message,
          confirmText: lang === 'ar' ? 'أنشئ حساباً / سجّل الدخول' : 'Create Account / Log In',
          cancelText: lang === 'ar' ? 'ربما لاحقاً' : 'Maybe Later',
        })) window.location.assign(`https://www.dordor.games/account?returnTo=${encodeURIComponent(window.location.href)}`);
        return false;
      }
      if (!response.ok) throw new Error('Account verification failed');
      const account = await response.json() as HostAccess;
      rememberAdmin(account.id);
      const active = !!account.activeSessionEndsAt && new Date(account.activeSessionEndsAt).getTime() > Date.now();
      if (account.role === 'host' && (mode === 'forehead' || mode === 'character' || mode === 'charades') &&
          ((account.tokenBalance ?? 0) > 0 || account.tokenGames?.includes(mode))) return true;
      if (account.role === 'host' && (account.permanentTestAccess === true || active || (account.remainingMinutes ?? 0) > 0)) return true;
      if (account.role !== 'host') {
        const message = lang === 'ar'
          ? 'استخدم الرموز للعب.\n\nينضم أصدقاؤك مجاناً باستخدام رمز الغرفة.'
          : 'Use tokens to play.\n\nYour friends join for free using your room code.';
        if (await askForAccess({
          title: lang === 'ar' ? 'سجّل الدخول لإنشاء غرفة' : 'Sign in to create a room',
          message,
          confirmText: lang === 'ar' ? 'أنشئ حساباً / سجّل الدخول' : 'Create Account / Log In',
          cancelText: lang === 'ar' ? 'ربما لاحقاً' : 'Maybe Later',
        })) window.location.assign(`https://www.dordor.games/account?returnTo=${encodeURIComponent(window.location.href)}`);
        return false;
      }
      const message = lang === 'ar' ? 'اشترِ رموزًا للعب. ينضم أصدقاؤك مجانًا برمز الغرفة.' : 'Buy tokens to play. Friends join for free with a room code.';
      if (await askForAccess({
        title: lang === 'ar' ? 'تحتاج إلى رموز' : 'Tokens needed',
        message,
        confirmText: lang === 'ar' ? 'اشترِ رموز' : 'Buy tokens',
        cancelText: lang === 'ar' ? 'ربما لاحقاً' : 'Maybe Later',
      })) window.location.assign('https://www.dordor.games/pricing');
      return false;
    } catch {
      toast({ title: t.errorTitle, description: lang === 'ar' ? 'تعذر التحقق من رصيد الرموز. حاول مرة أخرى.' : 'We couldn’t check your token balance. Please try again.', variant: 'destructive' });
      return false;
    }
  };

  const openCreateView = async () => {
    if (await requestCreateAccess()) setView('create');
  };

  const onCreateSubmit = async (values: z.infer<typeof createRoomSchema>) => {
    if (!(await requestCreateAccess())) return;
    console.log('[CreateRoom] submitting', { hostName: values.hostName, mode, lang });
    createRoomMutation.mutate(
      { data: { hostName: values.hostName, mode, lang } },
      {
        onSuccess: (data) => {
          console.log('[CreateRoom] success', data);
          const host = data.players.find(p => p.isHost);
          try {
            if (host) {
              sessionStorage.setItem(`fg_metered_${data.code}`, 'tokenRoom' in data && data.tokenRoom === true ? '1' : '0');
              sessionStorage.setItem(`fg_playerId_${data.code}`, String(host.id));
              sessionStorage.setItem(`fg_playerName_${data.code}`, host.name);
              sessionStorage.setItem(`fg_roomMode_${data.code}`, mode);
            }
          } catch (storageErr) {
            console.warn('[CreateRoom] sessionStorage failed (non-fatal):', storageErr);
          }
          setLocation(`/room/${data.code}`);
        },
        onError: (err) => {
          console.error('[CreateRoom] error', err);
          const msg = err instanceof Error ? err.message : String(err);
          toast({ title: t.errorTitle, description: msg || t.errorCreate, variant: 'destructive' });
        }
      }
    );
  };

  const onJoinSubmit = (values: z.infer<typeof joinRoomSchema>) => {
    console.log('[JoinRoom] submitting', { roomCode: values.roomCode, playerName: values.playerName });
    joinRoomMutation.mutate(
      { code: values.roomCode, data: { playerName: values.playerName } },
      {
        onSuccess: (data) => {
          console.log('[JoinRoom] success', data);
          try {
            sessionStorage.setItem(`fg_playerId_${data.room.code}`, String(data.playerId));
            sessionStorage.setItem(`fg_playerName_${data.room.code}`, data.playerName);
            sessionStorage.setItem(`fg_roomMode_${data.room.code}`, mode);
          } catch (storageErr) {
            console.warn('[JoinRoom] sessionStorage failed (non-fatal):', storageErr);
          }
          setLocation(`/room/${data.room.code}`);
        },
        onError: (err) => {
          console.error('[JoinRoom] error', err);
          const msg = err instanceof Error ? err.message : String(err);
          toast({ title: t.errorTitle, description: msg || t.errorJoin, variant: 'destructive' });
        }
      }
    );
  };

  const isAr = lang === 'ar';
  const howToLabel = isAr ? 'طريقة اللعب' : 'How to Play';
  const howToImage = mode === 'charades'
    ? (tutorial === 'ar' ? charadesHowToAr : charadesHowToEn)
    : mode === 'character'
      ? (tutorial === 'ar' ? characterHowToAr : characterHowToEn)
      : (tutorial === 'ar' ? foreheadHowToAr : foreheadHowToEn);
  const backToGamesLink = (
    <a
      href="https://www.dordor.games/"
      aria-label={t.back}
      style={{
        position: 'fixed', top: 'max(14px, env(safe-area-inset-top))', left: 16, zIndex: 60,
        display: 'inline-flex', alignItems: 'center', gap: 6,
        minHeight: 42, padding: '8px 12px',
        color: '#fff', background: 'rgba(8, 8, 18, 0.78)',
        border: '1px solid rgba(255,255,255,0.45)', borderRadius: 10,
        textDecoration: 'none', fontSize: 14, fontWeight: 800,
        boxShadow: '0 4px 16px rgba(0,0,0,0.28)', backdropFilter: 'blur(8px)',
      }}
    >
      <span aria-hidden="true">←</span> {t.back}
    </a>
  );
  const languageSwitcher = (
    <button
      type="button"
      onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
      aria-label="Switch language"
      style={{
        position: 'fixed', top: 'max(14px, env(safe-area-inset-top))', right: 16, zIndex: 60,
        minWidth: 72, minHeight: 42, padding: '8px 12px',
        color: '#fff', background: 'rgba(8, 8, 18, 0.78)',
        border: '1px solid rgba(255,255,255,0.45)', borderRadius: 10,
        fontSize: 14, fontWeight: 800, cursor: 'pointer',
        boxShadow: '0 4px 16px rgba(0,0,0,0.28)', backdropFilter: 'blur(8px)',
      }}
    >
      {lang === 'ar' ? 'English' : 'العربية'}
    </button>
  );
  const tutorialOverlay = tutorial ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={howToLabel}
      onClick={(event) => {
        if (event.currentTarget === event.target) setTutorial(null);
      }}
      style={{
        position: 'fixed', inset: 0, zIndex: 200,
        background: 'rgba(0,0,0,0.9)', padding: 16,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
    >
      <img
        src={howToImage}
        alt={howToLabel}
        style={{ maxWidth: '100%', maxHeight: 'calc(100dvh - 32px)', objectFit: 'contain' }}
      />
      <button
        type="button"
        onClick={() => setTutorial(null)}
        style={{
          position: 'absolute', top: 'max(16px, env(safe-area-inset-top))', right: 16,
          background: 'rgba(0,0,0,0.72)', border: '2px solid #fff',
          borderRadius: '50%', width: 44, height: 44,
          color: '#fff', fontSize: 20, fontWeight: 900, cursor: 'pointer',
        }}
        aria-label="Close how to play"
      >
        ✕
      </button>
    </div>
  ) : null;

  const accessDialogOverlay = (
    <AlertDialog open={!!accessDialog} onOpenChange={(open) => { if (!open) closeAccessDialog(false); }}>
      <AlertDialogContent className="w-[calc(100%-2rem)] max-w-lg rounded-2xl border-2 border-fuchsia-400 bg-[#10071d] p-6 text-white shadow-[0_24px_80px_rgba(0,0,0,0.65)] sm:p-8" dir={isAr ? 'rtl' : 'ltr'}>
        <button
          type="button"
          onClick={() => closeAccessDialog(false)}
          aria-label={isAr ? 'إغلاق' : 'Close'}
          className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full border-2 border-white bg-[#28133b] text-2xl font-black leading-none text-white hover:bg-[#3a1c55] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-300"
        >
          ×
        </button>
        <AlertDialogHeader className={isAr ? 'text-right' : 'text-left'}>
          <AlertDialogTitle className="pr-12 text-2xl font-black text-yellow-300">{accessDialog?.title}</AlertDialogTitle>
          <AlertDialogDescription className="whitespace-pre-line text-base leading-7 text-white/85">{accessDialog?.message}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="mt-3 flex-col gap-3 sm:flex-col sm:space-x-0">
          <AlertDialogAction onClick={() => closeAccessDialog(true)} className="min-h-12 w-full bg-fuchsia-600 font-black text-white hover:bg-fuchsia-500">{accessDialog?.confirmText}</AlertDialogAction>
          <AlertDialogCancel onClick={() => closeAccessDialog(false)} className="mt-0 min-h-12 w-full border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white">{accessDialog?.cancelText}</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  // ──── CHARADES SPECIAL LAYOUTS ────────────────────────────────────────────
  if (mode === 'charades') {
    const joining = view === 'join';
    const action = joining ? t.joinRoom : t.createRoom;
    return (
      <main className="ch" dir={isAr ? 'rtl' : 'ltr'}>
        <header className="ch-top">
          <a className="ch-corner" href="https://www.dordor.games/"><BackArrow />{t.back}</a>
          <span />
          <button type="button" className="ch-corner is-end" onClick={() => setLang(isAr ? 'en' : 'ar')}>{isAr ? 'English' : 'العربية'}</button>
        </header>
        {accessDialogOverlay}
        <section className="ch-entry">
          <h1>{view === 'main' ? t.charadesMode : action}</h1>
          {view === 'main' && <div className="ch-stack">
            <button type="button" className="ch-row" onClick={openCreateView}>{t.createRoom} <Bracket>{isAr ? 'كمضيف' : 'as admin'}</Bracket></button>
            <button type="button" className="ch-row" onClick={() => setView('join')}>{t.joinRoom} <Bracket>{isAr ? 'كضيف' : 'as guest'}</Bracket></button>
            <button type="button" className="ch-row" onClick={() => setTutorial(lang)}>{howToLabel}</button>
          </div>}
          {view === 'create' && <Form {...createForm}>
            <form onSubmit={createForm.handleSubmit(onCreateSubmit)}>
              <FormField control={createForm.control} name="hostName" render={({ field }) => (
                <FormItem><FormLabel>{t.yourName}</FormLabel><FormControl>
                  <Input {...field} maxLength={20} placeholder={t.namePlaceholder} />
                </FormControl><FormMessage /></FormItem>
              )} />
              <div className="ch-stack">
                <button type="submit" className="ch-row" disabled={createRoomMutation.isPending}>
                  {createRoomMutation.isPending ? '…' : action}
                </button>
                <button type="button" className="ch-row" onClick={() => setView('main')}>{t.back}</button>
              </div>
            </form>
          </Form>}
          {joining && <Form {...joinForm}>
            <form onSubmit={joinForm.handleSubmit(onJoinSubmit)}>
              <FormField control={joinForm.control} name="roomCode" render={({ field }) => (
                <FormItem><FormLabel>{isAr ? 'رمز الغرفة' : 'Room code'}</FormLabel><FormControl>
                  <Input {...field} dir="ltr" maxLength={5} autoCapitalize="characters" onChange={event => field.onChange(event.target.value.toUpperCase())} />
                </FormControl><FormMessage /></FormItem>
              )} />
              <FormField control={joinForm.control} name="playerName" render={({ field }) => (
                <FormItem><FormLabel>{t.yourName}</FormLabel><FormControl>
                  <Input {...field} maxLength={20} placeholder={t.namePlaceholder} />
                </FormControl><FormMessage /></FormItem>
              )} />
              <div className="ch-stack">
                <button type="submit" className="ch-row" disabled={joinRoomMutation.isPending}>
                  {joinRoomMutation.isPending ? '…' : action}
                </button>
                <button type="button" className="ch-row" onClick={() => setView('main')}>{t.back}</button>
              </div>
            </form>
          </Form>}
        </section>
        {tutorialOverlay}
      </main>
    );
  }

  return (
    <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center p-6 relative overflow-hidden">
      {backToGamesLink}
      {languageSwitcher}
        {accessDialogOverlay}
      {tutorialOverlay}
      {/* Character mode: replace the cyberpunk city with the vending-machine scene */}
      {mode === 'character' && (
        <>
          <div
            className="absolute inset-0"
            style={{
              backgroundImage: "url('/character-bg.png')",
              backgroundSize: 'cover',
              backgroundPosition: 'center top',
              backgroundRepeat: 'no-repeat',
            }}
          />
          <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.52)' }} />
        </>
      )}
      {/* DYKM mode: grass garden background */}
      {mode === 'dykm' && (
        <>
          <div
            className="absolute inset-0"
            style={{
              backgroundImage: `linear-gradient(rgba(10,28,10,0.22), rgba(10,28,10,0.22)), url(${grassBg})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }}
          />
          <PetalSwoop />
        </>
      )}
      {mode !== 'character' && mode !== 'dykm' && (
        <>
          <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] rounded-full bg-primary/20 blur-3xl" />
          <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] rounded-full bg-secondary/20 blur-3xl" />
        </>
      )}

      <div className="max-w-md w-full relative z-10">
        <div className="text-center mb-3 animate-in fade-in slide-in-from-bottom-4 duration-500">
          {mode === 'forehead' && (
            <img
              src={khaminLogo}
              alt="Khamin"
              style={{
                width: 'clamp(220px, 68vw, 400px)',
                display: 'block',
                margin: '0 auto 4px',
                mixBlendMode: 'screen',
              }}
            />
          )}
          {mode === 'character' && (
            <div className="mb-4 flex flex-col items-center gap-2">
              <div style={{
                width: 'clamp(320px, 90vw, 720px)',
                height: 'clamp(160px, 45vw, 360px)',
                overflow: 'hidden',
                flexShrink: 0,
              }}>
                <img
                  src="/character-neon-logo-nobg.png"
                  alt="خمّن"
                  style={{
                    width: '100%',
                    display: 'block',
                    marginTop: '-25%',
                    filter: [
                      'drop-shadow(0 0 6px #c219a6)',
                      'drop-shadow(0 0 16px #c219a6)',
                      'drop-shadow(0 0 32px rgba(194,25,166,0.75))',
                    ].join(' '),
                  }}
                />
              </div>
              <p
                className="font-black leading-tight"
                style={{
                  fontSize: 'clamp(24px, 6.5vw, 46px)',
                  color: '#c219a6',
                  textShadow: '0 0 5px white',
                  fontFamily: "'Changa', sans-serif",
                  direction: 'rtl',
                }}
              >
                خمّن الشخصية
              </p>
              <p
                className="font-black leading-tight tracking-widest"
                style={{
                  fontSize: 'clamp(13px, 3.5vw, 22px)',
                  color: 'white',
                  textTransform: 'uppercase',
                  letterSpacing: '0.12em',
                  textShadow: '0 1px 0 rgba(255,255,255,0.5)',
                }}
              >
                Guess the Character
              </p>
            </div>
          )}
          {mode === 'dykm' && (
            <div className="mb-4 flex flex-col items-center gap-1" style={{
              background: 'rgba(253,246,238,0.92)',
              backdropFilter: 'blur(6px)',
              WebkitBackdropFilter: 'blur(6px)',
              padding: '18px 28px 14px',
              borderRadius: 0,
              border: '2px solid rgba(139,0,0,0.35)',
              boxShadow: '4px 4px 0 rgba(139,0,0,0.18)',
            }}>
              <div style={{
                fontFamily: "Georgia, 'Times New Roman', serif",
                fontSize: 'clamp(11px, 2.5vw, 14px)',
                color: '#3d7a6a',
                letterSpacing: '0.35em',
                textTransform: 'uppercase',
                marginBottom: 4,
              }}>
                MEMORY ARCHIVE
              </div>
              <h1 style={{
                fontFamily: isAr ? "'Al Nile', 'Changa', sans-serif" : "Georgia, 'Times New Roman', serif",
                fontSize: isAr ? 'clamp(36px, 10vw, 72px)' : 'clamp(26px, 7vw, 52px)',
                fontWeight: 900,
                color: '#8b0000',
                letterSpacing: isAr ? undefined : '0.04em',
                lineHeight: 1.1,
                textShadow: '2px 2px 0 rgba(139,0,0,0.25)',
                direction: isAr ? 'rtl' : undefined,
              }}>
                {t.dykmMode}
              </h1>
              <p style={{
                fontFamily: "Georgia, 'Times New Roman', serif",
                fontSize: 'clamp(10px, 2.2vw, 13px)',
                color: '#8b0000',
                letterSpacing: '0.2em',
                textTransform: 'uppercase',
                opacity: 0.7,
              }}>
                DO YOU KNOW ME ?
              </p>
            </div>
          )}
        </div>

        {view === 'main' && (
          <div className="flex flex-col gap-4 animate-in fade-in zoom-in-95 duration-300">
            {mode === 'dykm' ? (
              <>
                <button
                  className="w-full text-xl h-16 font-black tracking-wide transition-transform active:scale-95"
                  style={{
                    background: '#fdf6ee',
                    border: '2px solid #8b0000',
                    borderRadius: 0,
                    color: '#8b0000',
                    textShadow: 'none',
                    boxShadow: '4px 4px 0 rgba(139,0,0,0.4)',
                    fontFamily: isAr ? "'Al Nile', 'Changa', sans-serif" : "Georgia, 'Times New Roman', serif",
                    fontWeight: 700,
                    letterSpacing: '0.05em',
                  }}
                  onClick={openCreateView}
                >
                  {t.createRoom} <Bracket>{isAr ? 'كمضيف' : 'as admin'}</Bracket>
                </button>
                <button
                  className="w-full text-xl h-16 font-black tracking-wide transition-transform active:scale-95"
                  style={{
                    background: '#8b0000',
                    border: '2px solid #8b0000',
                    borderRadius: 0,
                    color: 'white',
                    textShadow: 'none',
                    boxShadow: '4px 4px 0 rgba(139,0,0,0.4)',
                    fontFamily: isAr ? "'Al Nile', 'Changa', sans-serif" : "Georgia, 'Times New Roman', serif",
                    fontWeight: 700,
                    letterSpacing: '0.05em',
                  }}
                  onClick={() => setView('join')}
                >
                  {t.joinRoom} <Bracket>{isAr ? 'كضيف' : 'as guest'}</Bracket>
                </button>
              </>
            ) : mode === 'character' ? (
              <>
                <button
                  className="w-full text-xl h-16 font-black text-white tracking-wide transition-transform active:scale-95"
                  style={{
                    background: '#e22bbf',
                    border: '2px solid #ffb8f0',
                    borderRadius: 0,
                    color: '#fff',
                    textShadow: '0 2px 0 rgba(74,0,62,0.45)',
                    boxShadow: '0 5px 0 #760065, 0 0 24px rgba(226,43,191,0.55)',
                    ...(isAr ? { fontFamily: "'Changa', sans-serif", fontWeight: 700 } : {}),
                  }}
                  onClick={openCreateView}
                >
                  {t.createRoom} <Bracket>{isAr ? 'كمضيف' : 'as admin'}</Bracket>
                </button>
                <button
                  className="w-full text-xl h-16 font-black tracking-wide transition-transform active:scale-95"
                  style={{
                    background: '#39d5ff',
                    border: '2px solid #baf4ff',
                    borderRadius: 0,
                    color: '#06131a',
                    textShadow: 'none',
                    boxShadow: '0 5px 0 #08768f, 0 0 24px rgba(57,213,255,0.55)',
                    ...(isAr ? { fontFamily: "'Changa', sans-serif", fontWeight: 700 } : {}),
                  }}
                  onClick={() => setView('join')}
                >
                  {t.joinRoom} <Bracket>{isAr ? 'كضيف' : 'as guest'}</Bracket>
                </button>
                <button
                  type="button"
                  onClick={() => setTutorial(lang)}
                  className="w-full h-12 font-bold tracking-wide transition-transform active:scale-95"
                  style={{
                    background: '#f8e8ff', border: '2px solid #c219a6',
                    color: '#4f0750', fontFamily: isAr ? "'Changa', sans-serif" : undefined,
                    boxShadow: '0 4px 0 #7b126d',
                  }}
                >
                  ▶ {howToLabel}
                </button>
              </>
            ) : mode === 'forehead' ? (
              <>
                <button
                  className="w-full text-xl h-16 font-black tracking-wide transition-transform active:scale-95"
                  style={{
                    background: '#ff4fa3',
                    border: 'none',
                    borderRadius: 0,
                    color: 'white',
                    fontFamily: "Arial, 'Helvetica Neue', sans-serif",
                    fontWeight: 900,
                    letterSpacing: '0.04em',
                    boxShadow: '0 5px 0 #a8005a, 0 0 24px rgba(255,79,163,0.5)',
                  }}
                  onClick={openCreateView}
                >
                  {t.createRoom} <Bracket>{isAr ? 'كمضيف' : 'as admin'}</Bracket>
                </button>
                <button
                  className="w-full text-xl h-16 font-black tracking-wide transition-transform active:scale-95"
                  style={{
                    background: '#ffe600',
                    border: 'none',
                    borderRadius: 0,
                    color: '#000',
                    fontFamily: "Arial, 'Helvetica Neue', sans-serif",
                    fontWeight: 900,
                    letterSpacing: '0.04em',
                    boxShadow: '0 5px 0 #a89600, 0 0 24px rgba(255,230,0,0.4)',
                  }}
                  onClick={() => setView('join')}
                >
                  {t.joinRoom} <Bracket>{isAr ? 'كضيف' : 'as guest'}</Bracket>
                </button>
                <button
                  type="button"
                  onClick={() => setTutorial(lang)}
                  className="w-full h-12 font-bold tracking-wide transition-transform active:scale-95"
                  style={{
                    background: '#fff', border: '2px solid #ff4fa3',
                    color: '#8b0048', fontFamily: isAr ? "'Changa', sans-serif" : "Arial, 'Helvetica Neue', sans-serif",
                    boxShadow: '0 4px 0 #a8005a',
                  }}
                >
                  ▶ {howToLabel}
                </button>
              </>
            ) : (
              <>
                <Button
                  size="lg"
                  className="w-full text-xl h-16 rounded-full shadow-[0_6px_0_0_hsl(var(--primary-border))]"
                  style={isAr ? { fontFamily: "'Changa', sans-serif", fontWeight: 700 } : {}}
                  onClick={openCreateView}
                >
                  {t.createRoom} <Bracket>{isAr ? 'كمضيف' : 'as admin'}</Bracket>
                </Button>
                <Button
                  size="lg"
                  variant="secondary"
                  className="w-full text-xl h-16 rounded-full shadow-[0_6px_0_0_hsl(var(--secondary-border))]"
                  style={isAr ? { fontFamily: "'Changa', sans-serif", fontWeight: 700 } : {}}
                  onClick={() => setView('join')}
                >
                  {t.joinRoom} <Bracket>{isAr ? 'كضيف' : 'as guest'}</Bracket>
                </Button>
              </>
            )}

          </div>
        )}

        {view === 'create' && (
          <Card
            className="animate-in slide-in-from-right-8 duration-300"
            style={mode === 'character' ? {
              borderRadius: 0,
              border: '2px solid rgba(57,213,255,0.65)',
              background: 'rgba(0,4,18,0.88)',
              backdropFilter: 'blur(14px)',
              boxShadow: '0 0 28px rgba(57,213,255,0.2)',
            } : mode === 'dykm' ? {
              borderRadius: 0,
              border: '2px solid #8b0000',
              background: '#fdf6ee',
              boxShadow: '4px 4px 0 rgba(139,0,0,0.4)',
            } : mode === 'forehead' ? {
              borderRadius: 0,
              border: '2px solid #ff4fa3',
              background: 'rgba(0,0,0,0.9)',
              boxShadow: '0 0 28px rgba(255,79,163,0.2)',
            } : undefined}
          >
            <CardHeader>
              <CardTitle
                className="text-2xl"
                style={mode === 'character' ? { color: '#39d5ff', textShadow: '0 0 10px rgba(57,213,255,0.7)' } : mode === 'dykm' ? { color: '#8b0000', fontFamily: "Georgia, 'Times New Roman', serif" } : mode === 'forehead' ? { color: '#ff4fa3', fontFamily: "Arial, 'Helvetica Neue', sans-serif", fontWeight: 900 } : undefined}
              >
                {t.createRoomTitle}
              </CardTitle>
              <CardDescription style={mode === 'character' ? { color: 'rgba(255,255,255,0.55)' } : mode === 'dykm' ? { color: '#5a0a0a', fontFamily: "Georgia, 'Times New Roman', serif" } : mode === 'forehead' ? { color: 'rgba(255,255,255,0.6)' } : undefined}>
                {t.createRoomDesc}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Form {...createForm}>
                <form onSubmit={createForm.handleSubmit(onCreateSubmit)} className="space-y-6">
                  <FormField
                    control={createForm.control}
                    name="hostName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel
                          className="text-lg font-bold"
                          style={mode === 'character' ? { color: 'rgba(255,255,255,0.85)' } : mode === 'dykm' ? { color: '#8b0000', fontFamily: "Georgia, 'Times New Roman', serif" } : mode === 'forehead' ? { color: '#ff4fa3', fontFamily: "Arial, 'Helvetica Neue', sans-serif", fontWeight: 700 } : undefined}
                        >
                          {t.yourName}
                        </FormLabel>
                        <FormControl>
                          <Input
                            placeholder={t.namePlaceholder}
                            className="text-xl h-14 border-2"
                            style={mode === 'character' ? {
                              borderRadius: 0,
                              border: '2px solid rgba(57,213,255,0.5)',
                              background: 'rgba(0,0,0,0.55)',
                              color: 'white',
                              boxShadow: '0 0 8px rgba(57,213,255,0.15)',
                            } : mode === 'dykm' ? {
                              borderRadius: 0,
                              border: '2px solid #8b0000',
                              background: '#ffffff',
                              color: '#1a0505',
                              fontFamily: "Georgia, 'Times New Roman', serif",
                            } : mode === 'forehead' ? {
                              borderRadius: 0,
                              border: '2px solid #ff4fa3',
                              background: 'rgba(0,0,0,0.8)',
                              color: 'white',
                              fontFamily: "Arial, 'Helvetica Neue', sans-serif",
                              boxShadow: '0 0 8px rgba(255,79,163,0.2)',
                            } : undefined}
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <div className="flex gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      className="h-14 px-6"
                      style={mode === 'character' ? {
                        borderRadius: 0,
                        border: '2px solid rgba(255,255,255,0.25)',
                        background: 'transparent',
                        color: 'rgba(255,255,255,0.7)',
                      } : mode === 'dykm' ? {
                        borderRadius: 0,
                        border: '2px solid #8b0000',
                        background: 'transparent',
                        color: '#8b0000',
                      } : mode === 'forehead' ? {
                        borderRadius: 0,
                        border: '2px solid rgba(255,255,255,0.35)',
                        background: 'transparent',
                        color: 'white',
                      } : { borderRadius: '1rem' }}
                      onClick={() => setView('main')}
                    >
                      {t.back}
                    </Button>
                    <Button
                      type="submit"
                      className="h-14 flex-1 text-lg"
                      style={mode === 'character' ? {
                        borderRadius: 0,
                        background: 'transparent',
                        border: '2px solid #c219a6',
                        color: '#c219a6',
                        textShadow: '0 0 8px #c219a6',
                        boxShadow: '0 0 14px rgba(194,25,166,0.5)',
                      } : mode === 'dykm' ? {
                        borderRadius: 0,
                        background: '#8b0000',
                        border: 'none',
                        color: 'white',
                        fontFamily: "Georgia, 'Times New Roman', serif",
                        fontWeight: 700,
                      } : mode === 'forehead' ? {
                        borderRadius: 0,
                        background: '#ff4fa3',
                        border: 'none',
                        color: 'white',
                        fontFamily: "Arial, 'Helvetica Neue', sans-serif",
                        fontWeight: 900,
                        boxShadow: '0 4px 0 #a8005a, 0 0 16px rgba(255,79,163,0.4)',
                      } : undefined}
                      disabled={createRoomMutation.isPending}
                    >
                      {createRoomMutation.isPending ? t.creating : t.letsGo}
                    </Button>
                  </div>
                </form>
              </Form>
            </CardContent>
          </Card>
        )}

        {view === 'join' && (
          <Card
            className="animate-in slide-in-from-left-8 duration-300"
            style={mode === 'character' ? {
              borderRadius: 0,
              border: '2px solid rgba(57,213,255,0.65)',
              background: 'rgba(0,4,18,0.88)',
              backdropFilter: 'blur(14px)',
              boxShadow: '0 0 28px rgba(57,213,255,0.2)',
            } : mode === 'dykm' ? {
              borderRadius: 0,
              border: '2px solid #8b0000',
              background: '#fdf6ee',
              boxShadow: '4px 4px 0 rgba(139,0,0,0.4)',
            } : mode === 'forehead' ? {
              borderRadius: 0,
              border: '2px solid #ffe600',
              background: 'rgba(0,0,0,0.9)',
              boxShadow: '0 0 28px rgba(255,230,0,0.15)',
            } : undefined}
          >
            <CardHeader>
              <CardTitle
                className="text-2xl"
                style={mode === 'character' ? { color: '#39d5ff', textShadow: '0 0 10px rgba(57,213,255,0.7)' } : mode === 'dykm' ? { color: '#8b0000', fontFamily: "Georgia, 'Times New Roman', serif" } : mode === 'forehead' ? { color: '#ffe600', fontFamily: "Arial, 'Helvetica Neue', sans-serif", fontWeight: 900 } : undefined}
              >
                {t.joinRoomTitle}
              </CardTitle>
              <CardDescription style={mode === 'character' ? { color: 'rgba(255,255,255,0.55)' } : mode === 'dykm' ? { color: '#5a0a0a', fontFamily: "Georgia, 'Times New Roman', serif" } : mode === 'forehead' ? { color: 'rgba(255,255,255,0.6)' } : undefined}>
                {t.joinRoomDesc}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Form {...joinForm}>
                <form onSubmit={joinForm.handleSubmit(onJoinSubmit)} className="space-y-6">
                  <FormField
                    control={joinForm.control}
                    name="roomCode"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel
                          className="text-lg font-bold"
                          style={mode === 'character' ? { color: 'rgba(255,255,255,0.85)' } : mode === 'dykm' ? { color: '#8b0000', fontFamily: "Georgia, 'Times New Roman', serif" } : mode === 'forehead' ? { color: '#ffe600', fontFamily: "Arial, 'Helvetica Neue', sans-serif", fontWeight: 700 } : undefined}
                        >
                          {t.roomCode}
                        </FormLabel>
                        <FormControl>
                          <Input
                            placeholder="ABCDE"
                            className="text-2xl h-14 border-2 font-mono text-center uppercase tracking-widest"
                            style={mode === 'character' ? {
                              borderRadius: 0,
                              border: '2px solid rgba(57,213,255,0.5)',
                              background: 'rgba(0,0,0,0.55)',
                              color: '#39d5ff',
                              letterSpacing: '0.25em',
                              boxShadow: '0 0 8px rgba(57,213,255,0.15)',
                            } : mode === 'dykm' ? {
                              borderRadius: 0,
                              border: '2px solid #8b0000',
                              background: '#ffffff',
                              color: '#8b0000',
                              letterSpacing: '0.3em',
                              fontFamily: "Georgia, 'Times New Roman', serif",
                              fontWeight: 900,
                            } : mode === 'forehead' ? {
                              borderRadius: 0,
                              border: '2px solid #ffe600',
                              background: 'rgba(0,0,0,0.8)',
                              color: '#ffe600',
                              letterSpacing: '0.3em',
                              fontFamily: "Arial, 'Helvetica Neue', sans-serif",
                              fontWeight: 900,
                              boxShadow: '0 0 12px rgba(255,230,0,0.3)',
                            } : undefined}
                            maxLength={5}
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={joinForm.control}
                    name="playerName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel
                          className="text-lg font-bold"
                          style={mode === 'character' ? { color: 'rgba(255,255,255,0.85)' } : mode === 'dykm' ? { color: '#8b0000', fontFamily: "Georgia, 'Times New Roman', serif" } : mode === 'forehead' ? { color: '#ff4fa3', fontFamily: "Arial, 'Helvetica Neue', sans-serif", fontWeight: 700 } : undefined}
                        >
                          {t.yourName}
                        </FormLabel>
                        <FormControl>
                          <Input
                            placeholder={t.joinNamePlaceholder}
                            className="text-xl h-14 border-2"
                            style={mode === 'character' ? {
                              borderRadius: 0,
                              border: '2px solid rgba(57,213,255,0.5)',
                              background: 'rgba(0,0,0,0.55)',
                              color: 'white',
                              boxShadow: '0 0 8px rgba(57,213,255,0.15)',
                            } : mode === 'dykm' ? {
                              borderRadius: 0,
                              border: '2px solid #8b0000',
                              background: '#ffffff',
                              color: '#1a0505',
                              fontFamily: "Georgia, 'Times New Roman', serif",
                            } : mode === 'forehead' ? {
                              borderRadius: 0,
                              border: '2px solid #ff4fa3',
                              background: 'rgba(0,0,0,0.8)',
                              color: 'white',
                              fontFamily: "Arial, 'Helvetica Neue', sans-serif",
                              boxShadow: '0 0 8px rgba(255,79,163,0.2)',
                            } : undefined}
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <div className="flex gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      className="h-14 px-6"
                      style={mode === 'character' ? {
                        borderRadius: 0,
                        border: '2px solid rgba(255,255,255,0.25)',
                        background: 'transparent',
                        color: 'rgba(255,255,255,0.7)',
                      } : mode === 'dykm' ? {
                        borderRadius: 0,
                        border: '2px solid #8b0000',
                        background: 'transparent',
                        color: '#8b0000',
                      } : mode === 'forehead' ? {
                        borderRadius: 0,
                        border: '2px solid rgba(255,255,255,0.35)',
                        background: 'transparent',
                        color: 'white',
                      } : { borderRadius: '1rem' }}
                      onClick={() => setView('main')}
                    >
                      {t.back}
                    </Button>
                    <Button
                      type="submit"
                      variant="secondary"
                      className="h-14 flex-1 text-lg"
                      style={mode === 'character' ? {
                        borderRadius: 0,
                        background: 'transparent',
                        border: '2px solid #39d5ff',
                        color: '#39d5ff',
                        textShadow: '0 0 8px #39d5ff',
                        boxShadow: '0 0 14px rgba(57,213,255,0.5)',
                      } : mode === 'dykm' ? {
                        borderRadius: 0,
                        background: '#8b0000',
                        border: 'none',
                        color: 'white',
                        fontFamily: "Georgia, 'Times New Roman', serif",
                        fontWeight: 700,
                      } : mode === 'forehead' ? {
                        borderRadius: 0,
                        background: '#ffe600',
                        border: 'none',
                        color: '#000',
                        fontFamily: "Arial, 'Helvetica Neue', sans-serif",
                        fontWeight: 900,
                        boxShadow: '0 4px 0 #a89600, 0 0 16px rgba(255,230,0,0.3)',
                      } : undefined}
                      disabled={joinRoomMutation.isPending}
                    >
                      {joinRoomMutation.isPending ? t.joining : t.joinGame}
                    </Button>
                  </div>
                </form>
              </Form>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

