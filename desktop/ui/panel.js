const by = (id) => document.getElementById(id);
const send = (what, text) => window.shell.send(what, text);
let state;
/** Ending a party others are in takes a second click. */
let sure = 0;

function leaveLabel() {
  return state.mode === 'joined' ? 'Leave' : sure ? 'Click again to end it for everyone' : 'Stop hosting';
}

by('host').onclick = () => send('host');
by('join').onsubmit = (e) => {
  e.preventDefault();
  send('join', by('code').value);
};
by('back').onclick = () => send('back');
by('full').onclick = () => send('fullScreen');
by('hide').onclick = () => send('hide');
for (const id of ['copyCode', 'copyLink']) {
  by(id).onclick = () => {
    send(id);
    const button = by(id);
    const label = button.textContent;
    if (label === 'Copied') return;
    button.textContent = 'Copied';
    setTimeout(() => (button.textContent = label), 1500);
  };
}
by('leave').onclick = () => {
  if (state.mode === 'joined' || sure) return send('leave');
  sure = setTimeout(() => {
    sure = 0;
    by('leave').textContent = leaveLabel();
  }, 4000);
  by('leave').textContent = leaveLabel();
};
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && state?.show === 'menu') send('back');
});

window.shell.onState((next) => {
  const opened = next.show === 'menu' && state?.show !== 'menu';
  if (next.mode !== state?.mode) {
    clearTimeout(sure);
    sure = 0;
  }
  state = next;
  by('menu').hidden = state.show !== 'menu';
  by('bar').hidden = state.show !== 'bar';
  by('busy').textContent = state.busy;
  by('error').textContent = state.error;
  for (const id of ['host', 'go', 'code']) by(id).disabled = !!state.busy;
  by('back').textContent = state.busy ? 'Cancel' : 'Back';

  const invite = by('invite');
  invite.replaceChildren();
  const bold = (text) => Object.assign(document.createElement('b'), { textContent: text });
  if (state.mode === 'joined') invite.append("You are in your friend's game.");
  else if (state.code) invite.append('Invite code: ', bold(state.code), state.ready ? '  Ready to send.' : '  Getting ready, this can take a few minutes...', state.lan ? `   (same Wi-Fi: ${state.lan})` : '');
  else invite.append(state.note, ...(state.lan ? [' Their code: ', bold(state.lan)] : []));
  invite.title = invite.textContent;
  by('copyCode').hidden = state.mode !== 'hosting' || !(state.code || state.lan);
  by('copyLink').hidden = state.mode !== 'hosting' || !state.link;
  by('leave').textContent = leaveLabel();
  if (opened) by('code').focus();
});
