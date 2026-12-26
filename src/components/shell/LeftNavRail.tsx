import React, { useMemo } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, Disc3, Download, Music, SlidersHorizontal, Sun } from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import type { NavTab } from '../../types/studio';

interface NavItemConfig {
  id: NavTab;
  label: string;
  shortLabel: string;
  renderIcon: () => React.ReactNode;
}

const NAV_ITEMS: NavItemConfig[] = [
  {
    id: 'deck',
    label: 'Your Music Deck',
    shortLabel: 'Deck',
    renderIcon: () => <Disc3 className="h-[19px] w-[19px] stroke-[1.85]" />,
  },
  {
    id: 'vault',
    label: 'MP3 Vault',
    shortLabel: 'Vault',
    renderIcon: () => <Music className="h-[18px] w-[18px] stroke-[1.8]" />,
  },
  {
    id: 'downloader',
    label: 'Clipboard Downloader',
    shortLabel: 'MP3',
    renderIcon: () => <Download className="h-[18px] w-[18px] stroke-[1.8]" />,
  },
  {
    id: 'fx',
    label: 'FX & Mastering',
    shortLabel: 'FX',
    renderIcon: () => <SlidersHorizontal className="h-[18px] w-[18px] stroke-[1.8]" />,
  },
  {
    id: 'settings',
    label: 'Settings',
    shortLabel: 'Prefs',
    renderIcon: () => <Sun className="h-[18px] w-[18px] stroke-[1.8]" />,
  },
];

export const LeftNavRail: React.FC = () => {
  const { activeTab, setActiveTab, settings, updateSettings, downloadJobs } = useStudio();

  const hasActiveDownload = useMemo(
    () =>
      downloadJobs.some(
        (j) => j.status === 'queued' || j.status === 'fetching' || j.status === 'converting',
      ),
    [downloadJobs],
  );

  const isExpanded = settings.navExpanded;

  const handleBackOrToggle = () => {
    if (activeTab !== 'deck') {
      setActiveTab('deck');
      return;
    }
    updateSettings({ navExpanded: !isExpanded });
  };

  return (
    <>
      {/* Desktop Vertical Left Navigation Rail (lg+) */}
      <aside
        aria-label="Primary studio navigation"
        className={`relative z-30 hidden shrink-0 flex-col transition-[width] duration-250 ease-out lg:flex ${
          isExpanded ? 'w-[186px]' : 'w-[52px]'
        }`}
      >
        {/* Top Back / Expand Toggle aligned with STUDIO wordmark */}
        <div className="flex h-[48px] items-center justify-center">
          <button
            type="button"
            onClick={handleBackOrToggle}
            title={
              activeTab !== 'deck'
                ? 'Back to Your Music Deck'
                : isExpanded
                  ? 'Collapse navigation'
                  : 'Expand navigation labels'
            }
            aria-label={activeTab !== 'deck' ? 'Back to Your Music Deck' : 'Toggle navigation rail'}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[#111112] transition hover:bg-white hover:shadow-[0_2px_10px_rgba(0,0,0,0.05)]"
          >
            <ArrowLeft
              className={`h-[18px] w-[18px] stroke-[1.8] transition-transform duration-200 ${
                isExpanded && activeTab === 'deck' ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>

        {/* Vertical Stack of Circular 46px Nav Buttons */}
        <nav className="mt-[48px] flex flex-col gap-[16px]">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            const showDownloadPulse = item.id === 'downloader' && hasActiveDownload;
            return (
              <div key={item.id} className="group relative flex items-center">
                <button
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  aria-label={item.label}
                  className={`relative flex h-[46px] cursor-pointer items-center rounded-full transition-colors duration-200 ${
                    isExpanded
                      ? 'w-full justify-start gap-3 px-3.5'
                      : 'mx-auto w-[46px] justify-center'
                  } ${
                    isActive
                      ? 'text-white'
                      : 'border border-black/[0.04] bg-white text-[#111112] shadow-[0_2px_10px_rgba(0,0,0,0.04)] hover:bg-neutral-50'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="left-nav-active-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className={`absolute inset-0 rounded-full shadow-[0_8px_20px_rgba(0,0,0,0.18)] ${
                        settings.theme === 'black'
                          ? 'bg-[#FF5D0A] shadow-[0_8px_22px_rgba(255,93,10,0.38)]'
                          : 'bg-[#0F0F10]'
                      }`}
                    />
                  )}

                  <span className="relative z-10 flex shrink-0 items-center justify-center">
                    {item.renderIcon()}
                  </span>

                  {isExpanded && (
                    <span
                      className={`relative z-10 truncate text-[13px] font-medium ${
                        isActive ? 'text-white' : 'text-[#111112]'
                      }`}
                    >
                      {item.label}
                    </span>
                  )}

                  {showDownloadPulse && (
                    <span
                      aria-label="Download active"
                      className="absolute top-1.5 right-1.5 z-20 h-2.5 w-2.5 animate-pulse rounded-full bg-[#FF5D0A] ring-2 ring-white"
                    />
                  )}
                </button>

                {/* Crisp hover tooltip in compact circular mode */}
                {!isExpanded && (
                  <span
                    role="tooltip"
                    className="pointer-events-none absolute left-full z-50 ml-3 translate-x-1 rounded-full bg-[#0E0E0F] px-2.5 py-1 text-[11.5px] font-medium text-white opacity-0 shadow-lg transition-all duration-150 group-hover:translate-x-0 group-hover:opacity-100 whitespace-nowrap"
                  >
                    {item.label}
                  </span>
                )}
              </div>
            );
          })}
        </nav>
      </aside>

      {/* Mobile & Tablet Floating Dark Glass Bottom Dock (< lg) */}
      <nav
        aria-label="Mobile studio navigation"
        className="fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-[480px] items-center justify-around rounded-full border border-white/10 bg-[#0D0D0E]/95 px-2 py-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.34)] backdrop-blur-xl lg:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          const showDownloadPulse = item.id === 'downloader' && hasActiveDownload;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              aria-label={item.label}
              className={`relative flex min-h-[46px] min-w-[54px] flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full px-2 py-1 transition-colors ${
                isActive ? 'text-white' : 'text-white/60 hover:text-white'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="mobile-dock-active-pill"
                  transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                  className="absolute inset-0 rounded-full bg-[#FF5D0A] shadow-[0_6px_18px_rgba(255,93,10,0.45)]"
                />
              )}

              <span className="relative z-10 flex items-center justify-center">
                {item.renderIcon()}
              </span>
              <span className="relative z-10 text-[10px] leading-none font-semibold tracking-tight">
                {item.shortLabel}
              </span>

              {showDownloadPulse && (
                <span
                  aria-label="Download active"
                  className="absolute top-1.5 right-2.5 z-20 h-2 w-2 animate-pulse rounded-full bg-[#FF5D0A] ring-2 ring-[#0D0D0E]"
                />
              )}
            </button>
          );
        })}
      </nav>
    </>
  );
};
