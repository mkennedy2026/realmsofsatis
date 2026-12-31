/**
 * The only bridge between a page and the app, and it is given to the app's own pages alone. A page
 * loaded from a host, ours or a friend's, gets nothing. The main process checks the sender again.
 */
import { contextBridge, ipcRenderer } from 'electron';

if (location.protocol === 'app:') {
  if (location.host === 'game') {
    contextBridge.exposeInMainWorld('satisDesktop', {
      friends: () => ipcRenderer.send('satis', 'friends'),
      fullScreen: () => ipcRenderer.send('satis', 'fullScreen'),
      quit: () => ipcRenderer.send('satis', 'quit'),
      giveMouse: () => ipcRenderer.send('satis', 'giveMouse'),
      mouseHeld: (held: boolean) => ipcRenderer.send('satis', held ? 'mouseHeld' : 'mouseFree'),
    });
  } else if (location.host === 'shell') {
    contextBridge.exposeInMainWorld('shell', {
      send: (what: string, text?: string) => ipcRenderer.send('satis', what, text),
      onState: (show: (state: unknown) => void) => {
        ipcRenderer.on('state', (_, state) => show(state));
        ipcRenderer.send('satis', 'ready');
      },
    });
  }
}
