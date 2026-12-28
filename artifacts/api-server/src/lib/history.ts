import { db, roomsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "./logger";
import { supabaseRpc } from "./supabase-forehead";

/*
 * The admin's account remembers every word, character and phrase it has had, on any phone and in any room,
 * until all of them have been played. History lives in Supabase (public.seen_entries).
 */

/** The same text is the same entry, whatever its id, spelling variant or capitals. */
export const contentKey = (text: string) => text.normalize("NFKD").replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, "")
  .toLowerCase().replace(/[\u0622\u0623\u0625\u0671]/g, "\u0627").replace(/\u0649/g, "\u064a").replace(/\u0629/g, "\u0647")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim().slice(0, 200);

const roomMemory = new Map<string, Set<string>>();
const lastShown = new Map<string, string>();

async function accountOf(roomCode: string) {
  const room = await db.query.roomsTable.findFirst({ where: eq(roomsTable.code, roomCode) });
  return room?.ownerAccount ?? null;
}

const shuffle = <T>(list: T[]) => {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

/** `count` different entries the admin has not had yet; when they run out, a new circle starts. */
export async function pickUnseen<T>(roomCode: string, game: string, items: T[], text: (item: T) => string, count = 1): Promise<T[]> {
  const unique = new Map<string, T>();
  for (const item of shuffle(items)) {
    const key = contentKey(text(item));
    if (key && !unique.has(key)) unique.set(key, item);
  }
  const account = await accountOf(roomCode).catch(() => null);
  const memoryKey = `${roomCode}:${game}`;
  let seen = roomMemory.get(memoryKey) ?? new Set<string>();
  try {
    if (account) seen = new Set([...seen, ...((await supabaseRpc("seen_entry_ids", { p_account: account, p_game: game })) as string[] ?? [])]);
  } catch (err) {
    logger.warn({ err, game }, "[History] not reachable, using this room's memory");
  }
  const fresh = [...unique.keys()].filter((key) => !seen.has(key));
  let picked = fresh.slice(0, count);
  if (picked.length < count) {
    const left = [...unique.keys()].filter((key) => !picked.includes(key));
    // The entry on screen now goes to the back of the new circle.
    const last = lastShown.get(memoryKey);
    const rest = [...left.filter((key) => key !== last), ...left.filter((key) => key === last)].slice(0, count - picked.length);
    // Only this pool starts again; other categories keep their history.
    picked = [...picked, ...rest];
    seen = new Set([...seen].filter((key) => !unique.has(key)));
    if (account) await supabaseRpc("reset_seen_entries", { p_account: account, p_game: game, p_keep: [...seen] }).catch(() => {});
  }
  picked.forEach((key) => seen.add(key));
  roomMemory.set(memoryKey, seen);
  if (picked.length) lastShown.set(memoryKey, picked[picked.length - 1]!);
  if (roomMemory.size > 500) {
    const oldest = roomMemory.keys().next().value!;
    roomMemory.delete(oldest);
    lastShown.delete(oldest);
  }
  if (account && picked.length) {
    await supabaseRpc("mark_entries_seen", { p_account: account, p_game: game, p_ids: picked })
      .catch((err: unknown) => logger.warn({ err, game }, "[History] could not save"));
  }
  return picked.map((key) => unique.get(key)!);
}
