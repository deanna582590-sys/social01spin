import React, { useEffect, useState } from 'react';
import { Download, Share } from 'lucide-react';
import {
  INSTALL_EVENT,
  clearInstallPrompt,
  getInstallPrompt,
  isIosSafari,
  isStandalone,
} from '../lib/install';

interface InstallPromptProps {
  /** Shown in the popup text, e.g. "Social Spin". */
  appName?: string;
}

/**
 * Permanent "Install app" popup button, pinned to the bottom of the screen.
 * It has no close button: it stays until the app is actually installed (then the browser reports
 * standalone mode / appinstalled and it disappears for good).
 */
export const InstallPrompt: React.FC<InstallPromptProps> = ({ appName = 'Social Spin' }) => {
  const [canInstall, setCanInstall] = useState<boolean>(() => Boolean(getInstallPrompt()));
  const [installed, setInstalled] = useState<boolean>(() => isStandalone());
  const [showIosHelp, setShowIosHelp] = useState(false);
  const ios = isIosSafari();

  useEffect(() => {
    const sync = () => {
      setCanInstall(Boolean(getInstallPrompt()));
      setInstalled(isStandalone());
    };
    window.addEventListener(INSTALL_EVENT, sync);
    const mq = window.matchMedia('(display-mode: standalone)');
    mq.addEventListener?.('change', sync);
    return () => {
      window.removeEventListener(INSTALL_EVENT, sync);
      mq.removeEventListener?.('change', sync);
    };
  }, []);

  if (installed || (!canInstall && !ios)) return null;

  const install = async () => {
    if (ios) {
      setShowIosHelp((v) => !v);
      return;
    }
    const evt = getInstallPrompt();
    if (!evt) return;
    await evt.prompt();
    const choice = await evt.userChoice.catch(() => undefined);
    // Chrome only lets one prompt() happen per event; if they declined, the browser fires a fresh
    // beforeinstallprompt later and the button comes back. Until then keep the button visible.
    if (choice?.outcome === 'accepted') {
      clearInstallPrompt();
      setCanInstall(false);
      setInstalled(true);
    }
  };

  return (
    <div
      className="fixed left-0 right-0 z-[250] flex justify-center px-3 pointer-events-none"
      style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)' }}
    >
      <div className="pointer-events-auto w-full max-w-sm rounded-2xl border border-[#ff5d73]/40 bg-[#08201e]/95 backdrop-blur p-3 shadow-2xl shadow-black/50">
        <div className="flex items-center gap-3">
          <img src="/icon-192.png" alt="" className="w-10 h-10 rounded-xl shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-extrabold text-white truncate">Install {appName} app</p>
            <p className="text-[11px] text-slate-400">Faster access from your home screen.</p>
          </div>
          <button
            type="button"
            onClick={install}
            className="shrink-0 flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-[#e11d48] to-[#e8590c] hover:brightness-110 active:scale-95 transition-all cursor-pointer"
          >
            <Download className="w-4 h-4" />
            {ios ? 'How to' : 'Install'}
          </button>
        </div>
        {showIosHelp && (
          <p className="mt-2.5 text-xs text-slate-300 flex items-center gap-1.5 flex-wrap">
            Tap <Share className="w-3.5 h-3.5 text-[#ff5d73]" /> Share, then <b>Add to Home Screen</b>.
          </p>
        )}
      </div>
    </div>
  );
};
