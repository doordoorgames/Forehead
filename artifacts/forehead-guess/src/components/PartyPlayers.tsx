import { useEffect, useRef, type CSSProperties } from 'react';
import type { RoomState } from '@/hooks/useGameSocket';
import { getParty } from '@/lib/party';

/** Friends from the dordor.games room: green and breathing once they are here. */
export default function PartyPlayers({ roomState, onKick, style }: {
  roomState: RoomState;
  onKick: (playerId: number) => void;
  style?: CSSProperties;
}) {
  const box = useRef<HTMLDivElement>(null);
  const players = useRef(roomState.players);
  players.current = roomState.players;

  useEffect(() => {
    if (!box.current) return;
    getParty()?.mount(box.current, {
      extras: () => players.current.filter((p) => !p.isHost).map((p) => ({ name: p.name, here: p.connected })),
      kick: (name) => {
        const player = players.current.find((p) => p.name === name);
        if (player) onKick(player.id);
      },
    });
  }, [roomState.players]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={box} style={{ padding: '10px 12px', ...style }} />;
}
