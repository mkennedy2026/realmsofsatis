/**
 * The recorded sounds. They are fetched in the background, a few at a time, and kept as they came: opened out
 * they would fill the memory of a phone, so each is opened when it is wanted. One that cannot be had is left out,
 * and the synthesiser is heard instead (see sound.ts).
 */
import { ASSETS, assetName } from '../assets';
import { SETS, type SetName, type TakeSet } from './bank';

const AT_ONCE = 6;
/** Seconds to wait before each further try. */
const AGAIN = [1, 4];

export type Fetch = (file: string) => Promise<ArrayBuffer>;
type Open = (data: ArrayBuffer) => Promise<AudioBuffer>;

/** It is not there, and asking again will not bring it. */
class Missing extends Error {}

export const fetchSound: Fetch = async (file) => {
  const answer = await fetch(new URL(ASSETS + assetName(file), document.baseURI));
  if (!answer.ok) throw new (answer.status === 404 ? Missing : Error)(`${file}: ${answer.status}`);
  return answer.arrayBuffer();
};

/** One file: on its way if there is nothing here yet. */
interface Take {
  data?: ArrayBuffer;
  sound?: AudioBuffer | Promise<AudioBuffer | undefined>;
}

export class Samples {
  private readonly sets = new Map<SetName, Take[]>();
  /** Those to be opened as soon as they come. */
  private readonly wanted = new Set<SetName>();
  private readonly queue: { set: SetName; i: number; tries: number }[] = [];
  private busy = 0;

  constructor(
    private readonly decode: Open,
    private readonly get: Fetch = fetchSound,
  ) {}

  /** Sends for these, the first take of each before the second of any. */
  fetch(sets: readonly SetName[]): void {
    const fresh = [...new Set(sets)].filter((s) => !this.sets.has(s));
    for (const s of fresh) this.sets.set(s, Array.from({ length: SETS[s].takes }, () => ({})));
    const most = Math.max(0, ...fresh.map((s) => SETS[s].takes));
    for (let i = 0; i < most; i++) for (const set of fresh) if (i < SETS[set].takes) this.queue.push({ set, i, tries: 0 });
    this.next();
  }

  /** Has these ready to be heard without a moment's wait. */
  open(sets: readonly SetName[]): void {
    this.fetch(sets);
    for (const s of sets) {
      if (this.wanted.has(s)) continue;
      this.wanted.add(s);
      for (const i of this.takes(s)) void this.take(s, i);
    }
  }

  /** Which takes of it have come. */
  takes(set: SetName): number[] {
    return (this.sets.get(set) ?? []).flatMap((t, i) => (t.data || t.sound ? [i] : []));
  }

  /** One that has come: at once if it has been opened, and in a few milliseconds if not. Undefined: it was no sound at all. */
  take(set: SetName, i: number): AudioBuffer | Promise<AudioBuffer | undefined> | undefined {
    const t = this.sets.get(set)?.[i];
    if (!t?.data) return t?.sound;
    const { data } = t;
    t.data = undefined; // opening it uses it up
    return (t.sound = this.decode(data).then(
      (b) => (t.sound = b),
      (e: unknown) => {
        console.warn(`No sound in ${set}-${i + 1}:`, e);
        return (t.sound = undefined);
      },
    ));
  }

  private next(): void {
    while (this.busy < AT_ONCE && this.queue.length) {
      const job = this.queue.shift()!;
      this.busy++;
      void this.get(`audio/${job.set}-${job.i + 1}.mp3`)
        .then(
          (data) => {
            this.sets.get(job.set)![job.i].data = data;
            if (this.wanted.has(job.set)) void this.take(job.set, job.i);
          },
          (e: unknown) => {
            const wait = e instanceof Missing ? undefined : AGAIN[job.tries];
            if (wait === undefined) return console.warn('A recording could not be had:', e instanceof Error ? e.message : e);
            setTimeout(() => {
              this.queue.push({ ...job, tries: job.tries + 1 });
              this.next();
            }, wait * 1000);
          },
        )
        .finally(() => {
          this.busy--;
          this.next();
        });
    }
  }
}

/** The room a set is heard in, if it brings none of its own. */
export const roomOf = (set: SetName): TakeSet => SETS[set];
