/**
 * Served by a host program, the game is played together: this signs you in to your account on the
 * host's computer and takes your seat. Served any other way, it finds nobody and steps aside.
 */
import { OnlineSession } from '../net/online';
import type { Refusal, ToHost, ToPlayer } from '../net/protocol';
import { progress, startingGear, taught, unlocked, useAccount, who } from './progress';
import { settings } from './settings';
import { el } from './menu/el';

declare const __VERSION__: string;

const WHY: Record<Refusal, string> = {
  name: 'A name is 2 to 20 letters, numbers, spaces, hyphens or underscores.',
  short: 'A password needs at least 4 characters.',
  taken: 'That name is taken. Sign in, or choose another.',
  unknown: 'There is no account of that name yet. Make one.',
  password: 'That is not the password.',
  playing: 'That account is already playing.',
  often: 'Too many tries. Reload the page to try again.',
};

/** In the Windows app there is no page to reload: there is a Leave button at the top. */
const inApp = (): boolean => navigator.userAgent.includes('SatisDesktop');
const APP_AGAIN = 'Press Leave at the top, then join again.';

const stored = (key: string): string | null => {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
};
const store = (key: string, value: string): void => {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    // A private window: a reload will ask again.
  }
};

export interface Joined {
  session: OnlineSession;
  /** Called if the line to the host is lost. */
  onLost: (then: () => void) => void;
}

/** Whether this page came from a host program. */
export async function hosted(): Promise<string | null> {
  try {
    const said = await fetch('./party.json', { cache: 'no-store' });
    const { version } = (await said.json()) as { version?: unknown };
    return said.ok && typeof version === 'string' ? version : null;
  } catch {
    return null;
  }
}

/** cover: put up over the loading screen while asking. */
export function join(cover: HTMLElement): Promise<Joined> {
  const hostKey = new URLSearchParams(location.search).get('host');
  if (hostKey) store('realms-host', hostKey);
  const form = el('form', { class: 'join' });
  const said = el('p', { role: 'status' }, '');
  const name = el('input', { name: 'name', placeholder: 'Name', maxlength: '20', autocomplete: 'username', required: '' });
  const password = el('input', { name: 'password', type: 'password', placeholder: 'Password', maxlength: '200', autocomplete: 'current-password', required: '' });
  form.append(
    el('h2', {}, 'Join the party'),
    el('p', {}, 'Your account is kept on the host’s computer. Use a password you do not use anywhere else.'),
    name,
    password,
    el('button', { type: 'submit', value: 'in' }, 'Sign in'),
    el('button', { type: 'submit', value: 'new' }, 'Make an account'),
    said,
  );

  return new Promise((resolve) => {
    const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/party`);
    const send = (message: ToHost) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
    };
    const session = new OnlineSession({ send });
    session.onRecord = (characters) => {
      taught(characters);
      session.onParty();
    };
    let lost: (() => void) | null = null;
    let gone = false;
    let seated = false;
    const show = (text: string) => {
      if (!form.isConnected) cover.append(form);
      said.textContent = inApp() ? text.replace(/(Check the program is still running, then reload|Reload) the page( to try again)?\./, APP_AGAIN) : text;
    };

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const create = (e as SubmitEvent).submitter?.getAttribute('value') === 'new';
      said.textContent = '';
      send({ t: 'signin', name: name.value, password: password.value, create });
    });
    // The page asks for a tap to try again when something will not load, which a tap on the form is not.
    form.addEventListener('pointerup', (e) => e.stopPropagation());

    socket.addEventListener('open', () => {
      const who = stored('realms-name');
      const key = stored('realms-key');
      if (who && key) send({ t: 'signin', name: who, key });
      else show('');
    });
    socket.addEventListener('message', (e) => {
      const message = JSON.parse(String(e.data)) as ToPlayer;
      if (message.t === 'unsigned') show(WHY[message.why]);
      else if (message.t === 'signed') {
        store('realms-name', message.name);
        store('realms-key', message.key);
        form.remove();
        useAccount(message.profile, (p) => send({ t: 'save', profile: p }));
        // A run cut short has just been brought home, so say so to the host.
        send({ t: 'save', profile: progress });
        send({ t: 'hello', version: __VERSION__, token: message.name, hostKey: stored('realms-host') ?? undefined, classId: settings.classId, hero: who(), brought: startingGear(settings.classId), unlocked: unlocked() });
      } else {
        session.receive(message);
        if (!seated && session.ready) {
          seated = true;
          resolve({ session, onLost: (then) => (gone ? then() : (lost = then)) });
        }
      }
    });
    session.onRefused = (why) => show(why === 'full' ? 'The party is full.' : 'The host is running a different version. Reload the page.');
    socket.addEventListener('close', () => {
      gone = true;
      if (!seated) show('The host cannot be reached. Check the program is still running, then reload the page.');
      else lost?.();
    });
  });
}
