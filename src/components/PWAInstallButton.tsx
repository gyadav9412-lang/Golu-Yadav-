import React, { useState } from 'react';
import { Check, Copy, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, inIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  // Automatically hide when already running as an installed standalone app
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked silently
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        title="Install FrameCut app on phone or laptop"
        className="h-9 px-2.5 sm:px-3 rounded-lg bg-[#1C202C] hover:bg-[#252B3B] border border-[#262B3A] text-[#E2E8F0] text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
      >
        <Smartphone className="w-3.5 h-3.5 text-[#A78BFA]" />
        <span className="hidden sm:inline">Install App</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[#141720] border border-[#262B3A] p-5 shadow-2xl space-y-4 animate-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="FrameCut"
                  className="w-11 h-11 rounded-xl border border-[#262B3A] shrink-0"
                />
                <div>
                  <h3 className="text-sm font-semibold text-[#F4F6FB]">Install FrameCut</h3>
                  <p className="text-[11px] text-[#98A2B3] mt-0.5">
                    Phone aur laptop par native app jaisa chalao
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-7 h-7 rounded-lg hover:bg-[#1C202C] text-[#98A2B3] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="rounded-xl bg-[#0B0D12] border border-[#262B3A] p-3.5 space-y-2 text-xs text-[#CBD5E1] leading-relaxed">
                <div className="flex items-center gap-2 text-[#F4F6FB] font-medium">
                  <Share className="w-3.5 h-3.5 text-[#A78BFA]" />
                  iPhone / iPad (Safari)
                </div>
                <p>1. Safari toolbar mein <strong>Share</strong> icon par tap karo.</p>
                <p>2. Neeche scroll karke <strong>Add to Home Screen</strong> select karo.</p>
                <p>3. Top-right <strong>Add</strong> daba do — icon home screen par aa jayega.</p>
              </div>
            ) : (
              <div className="rounded-xl bg-[#0B0D12] border border-[#262B3A] p-3.5 space-y-2 text-xs text-[#CBD5E1] leading-relaxed">
                <div className="text-[#F4F6FB] font-medium">Android Phone / PC (Chrome / Edge)</div>
                {inIframe && (
                  <p className="text-amber-300 text-[11px]">
                    Preview window ke andar direct install popup block hota hai — pehle link copy karke Chrome/Edge mein alag tab mein kholo.
                  </p>
                )}
                <p>1. App link ko Chrome ya Edge browser mein open karo.</p>
                <p>2. Address bar ke <strong>Install icon</strong> ya 3-dot menu → <strong>Install app / Add to Home screen</strong> par tap karo.</p>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void copyUrl()}
                className="flex-1 h-9 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Link Copied' : 'Copy App Link'}
              </button>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="h-9 px-4 rounded-lg bg-[#1C202C] hover:bg-[#252B3B] border border-[#262B3A] text-[#CBD5E1] text-xs font-medium cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
