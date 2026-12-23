import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { soundEngine } from './lib/soundEngine';
import { getActiveToken } from './lib/api';
import { captureInstallPrompt } from './lib/install';

// Must run before React starts: Chrome fires beforeinstallprompt only once, early.
captureInstallPrompt();

createRoot(document.getElementById('root')!).render(<App />);

// Fallback: start music on first user interaction if the login/register handler
// couldn't start it (some browsers need a click on any element, not just a form submit).
// The admin panel never plays background music.
// Music only plays for a signed-in player: logged-out visitors never hear it.
const startMusicOnGesture = () => {
  if (/^\/(admin|support)/.test(window.location.pathname)) return;
  if (!getActiveToken()) return;
  soundEngine.startMusic();
  window.removeEventListener('click', startMusicOnGesture);
  window.removeEventListener('keydown', startMusicOnGesture);
};
window.addEventListener('click', startMusicOnGesture);
window.addEventListener('keydown', startMusicOnGesture);

// Service worker: powers phone/desktop push notifications.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* push simply stays unavailable */
    });
  });
}
