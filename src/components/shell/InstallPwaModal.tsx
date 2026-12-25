import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Archive, Check, Copy, Download, Share, Smartphone, X } from 'lucide-react';
import { useStudio } from '../../context/StudioContext';

const LIVE_STUDIO_URL = 'https://aduvjp2k3.github.io/studio-music/';
const RELEASE_APK_URL =
  'https://github.com/Aduvjp2k3/studio-music/releases/latest/download/YOUR-MUSIC-Android.apk';
const RELEASE_ZIP_URL =
  'https://github.com/Aduvjp2k3/studio-music/releases/latest/download/YOUR-MUSIC-v1.0.0-App.zip';

export const InstallPwaModal: React.FC = () => {
  const {
    installModalOpen,
    setInstallModalOpen,
    canInstallPwa,
    triggerInstallPwa,
    appVersion,
    pushToast,
  } = useStudio();

  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!installModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInstallModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [installModalOpen, setInstallModalOpen]);

  const shareUrl =
    typeof window !== 'undefined' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
      ? window.location.origin + window.location.pathname
      : LIVE_STUDIO_URL;

  const handleCopyLink = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        const input = document.createElement('input');
        input.value = shareUrl;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setCopied(true);
      pushToast('Copied live YOUR MUSIC link — ready to send to your friend!', 'success');
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      pushToast(shareUrl, 'info');
    }
  };

  return (
    <AnimatePresence>
      {installModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Install YOUR MUSIC on Mobile"
          className="fixed inset-0 z-[75] flex items-center justify-center p-4"
        >
          {/* Dim blurred backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setInstallModalOpen(false)}
            className="absolute inset-0 bg-black/65 backdrop-blur-md"
          />

          {/* Anodized Dark Hardware Install Dialog */}
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="studio-hardware-chassis studio-scroll-dark relative z-10 max-h-[90dvh] w-full max-w-[476px] overflow-y-auto rounded-[28px] p-5 text-white sm:p-6"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <img
                  src="./icons/icon-192.png"
                  alt="YOUR MUSIC App Icon"
                  className="h-12 w-12 shrink-0 rounded-[14px] object-cover ring-1 ring-white/15 shadow-[0_8px_20px_rgba(255,93,10,0.28)]"
                />
                <div>
                  <h2 className="font-display text-lg font-bold tracking-[-0.02em] text-white">
                    Install YOUR MUSIC on Mobile
                  </h2>
                  <p className="mt-0.5 text-xs text-white/55">
                    Add to Home Screen for full-screen turntable &amp; offline MP3 vault
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInstallModalOpen(false)}
                aria-label="Close install instructions"
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/[0.08] text-white/75 transition hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Prominent Tactile Direct Android .APK Download Button */}
            <a
              href={RELEASE_APK_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 flex w-full items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-[#FF5D0A] to-[#FF7426] px-4 py-3 text-white shadow-[0_12px_28px_rgba(255,93,10,0.36)] transition hover:brightness-105 active:scale-[0.99]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-black/20">
                  <Smartphone className="h-4.5 w-4.5 text-white" />
                </span>
                <div className="min-w-0 text-left">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[13px] font-bold leading-tight text-white">
                      Download Android .APK (Direct Install)
                    </span>
                    <span className="shrink-0 rounded-full bg-black/25 px-2 py-[1.5px] font-mono text-[10px] font-semibold text-white">
                      v{appVersion}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[10.5px] text-white/85">
                    Signed Android app · In-place updatable without losing tracks
                  </div>
                </div>
              </div>
              <Download className="h-4.5 w-4.5 shrink-0 text-white" />
            </a>

            {/* Native 1-Tap Prompt when supported (Chrome/Edge/Android) */}
            {canInstallPwa && (
              <button
                type="button"
                onClick={() => void triggerInstallPwa()}
                className="mt-2.5 flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.08] text-xs font-semibold text-white transition hover:bg-white/15"
              >
                <Download className="h-3.5 w-3.5 text-[#FF7A33]" />
                <span>Or Add Web App to Home Screen</span>
              </button>
            )}

            {/* 2-Step Mobile Guides */}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {/* iPhone / Safari */}
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.04] p-3.5">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#FF5D0A]/20 text-[#FF7A33]">
                    <Share className="h-3.5 w-3.5" />
                  </span>
                  <span>iPhone (Safari)</span>
                </div>
                <ol className="mt-2.5 space-y-1.5 text-[11.5px] leading-relaxed text-white/70">
                  <li>
                    <span className="font-semibold text-white">1.</span> Open the live link in{' '}
                    <strong className="text-white">Safari</strong> and tap{' '}
                    <strong className="text-white">Share</strong>.
                  </li>
                  <li>
                    <span className="font-semibold text-white">2.</span> Tap{' '}
                    <strong className="text-white">Add to Home Screen</strong> →{' '}
                    <strong className="text-[#FF7A33]">Add</strong>.
                  </li>
                </ol>
              </div>

              {/* Android / Chrome */}
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.04] p-3.5">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#FF5D0A]/20 text-[#FF7A33]">
                    <Smartphone className="h-3.5 w-3.5" />
                  </span>
                  <span>Android (Chrome)</span>
                </div>
                <ol className="mt-2.5 space-y-1.5 text-[11.5px] leading-relaxed text-white/70">
                  <li>
                    <span className="font-semibold text-white">1.</span> Open in{' '}
                    <strong className="text-white">Chrome</strong> and tap the{' '}
                    <strong className="text-white">⋮ menu</strong>.
                  </li>
                  <li>
                    <span className="font-semibold text-white">2.</span> Tap{' '}
                    <strong className="text-white">Install app</strong> →{' '}
                    <strong className="text-[#FF7A33]">Install</strong>.
                  </li>
                </ol>
              </div>
            </div>

            {/* 1-Click Share Live Link Bar */}
            <div className="studio-hardware-well mt-4 rounded-2xl p-3">
              <div className="mb-1.5 text-[10px] font-semibold tracking-wider text-white/45 uppercase">
                Live Shareable Link for Friends (Fastest for Mobile Install)
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1 truncate rounded-xl bg-white/[0.05] px-3 py-2 font-mono text-[11px] text-white/85">
                  {shareUrl}
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  className="inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#FF5D0A] px-4 text-xs font-semibold text-white shadow-[0_6px_16px_rgba(255,93,10,0.3)] transition hover:bg-[#FF6A1A]"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy Live Link</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Standalone Offline .ZIP Bundle (GitHub Release) */}
            <div className="mt-3 flex flex-col gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="text-[11.5px] font-semibold text-white/90">
                  Standalone Offline Web Bundle
                </div>
                <p className="mt-0.5 text-[10.5px] leading-snug text-white/50">
                  Opening the live link in Safari/Chrome is fastest on phones; use .ZIP for an
                  offline bundle.
                </p>
              </div>
              <a
                href={RELEASE_ZIP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-3.5 text-[11.5px] font-semibold text-white transition hover:border-[#FF5D0A]/60 hover:bg-[#FF5D0A]/20"
              >
                <Archive className="h-3.5 w-3.5 text-[#FF7A33]" />
                <span>Download App .ZIP (GitHub Release)</span>
              </a>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
