import './style.css';
import { loadSettings } from './settings';
import { showDisclaimerIfNeeded } from './ui/disclaimer';
import { renderHome } from './ui/home';
import { renderLive } from './ui/live';
import { renderData } from './ui/data';
import { renderSetView } from './ui/setview';
import { renderSummary } from './ui/summary';
import { renderVideo } from './ui/video';

const root = document.getElementById('app')!;
const settings = loadSettings();
let cleanup: (() => void) | null = null;

function go(render: () => (() => void) | void) {
  cleanup?.();
  cleanup = null;
  cleanup = render() ?? null;
}

const nav = {
  home: () => go(() => renderHome(root, settings, nav)),
  live: (id: string) =>
    go(() =>
      renderLive(root, id, settings, {
        home: nav.home,
        summary: (session, saved) => go(() => renderSummary(root, session, saved, { home: nav.home, again: () => nav.live(id) })),
      }),
    ),
  video: (id: string) => go(() => renderVideo(root, id, settings, { home: nav.home, openSet: (setId) => nav.set(setId) })),
  data: () => go(() => renderData(root, { home: nav.home, openSet: (setId) => nav.set(setId) })),
  set: (setId: string) => go(() => renderSetView(root, setId, { back: nav.data })),
};

nav.home();
showDisclaimerIfNeeded();
