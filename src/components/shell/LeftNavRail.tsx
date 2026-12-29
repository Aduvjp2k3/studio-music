import React, { useMemo } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, Disc3, Download, Music, SlidersHorizontal, Sun } from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import type { TranslationKey } from '../../i18n/translations';
import type { NavTab } from '../../types/studio';

interface NavItemConfig {
  id: NavTab;
  labelKey: TranslationKey;
  shortLabelKey: TranslationKey;
  renderIcon: () => React.ReactNode;
}

const NAV_ITEMS: NavItemConfig[] = [
  {
    id: 'deck',
    labelKey: 'nav.deck',
    shortLabelKey: 'nav.deckShort',
    renderIcon: () => <Disc3 className="h-[19px] w-[19px] stroke-[1.85]" />,
  },
  {
    id: 'vault',
    labelKey: 'nav.vault',
    shortLabelKey: 'nav.vaultShort',
    renderIcon: () => <Music className="h-[18px] w-[18px] stroke-[1.8]" />,
  },
  {
    id: 'downloader',
    labelKey: 'nav.downloader',
    shortLabelKey: 'nav.downloaderShort',
    renderIcon: () => <Download className="h-[18px] w-[18px] stroke-[1.8]" />,
  },
  {
    id: 'fx',
    labelKey: 'nav.fx',
    shortLabelKey: 'nav.fxShort',
    renderIcon: () => <SlidersHorizontal className="h-[18px] w-[18px] stroke-[1.8]" />,
  },
  {
    id: 'settings',
    labelKey: 'nav.settings',
    shortLabelKey: 'nav.settingsShort',
    renderIcon: () => <Sun className="h-[18px] w-[18px] stroke-[1.8]" />,
  },
];

export const LeftNavRail: React.FC = () => {
  const { activeTab, setActiveTab, settings, updateSettings, downloadJobs, t } = useStudio();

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
        {/* Top Back Toggle — hidden on main deck, shown on secondary views to return cleanly */}
        {activeTab !== 'deck' && (
          <div className="mb-3 flex h-[44px] items-center justify-center">
            <button
              type="button"
              onClick={handleBackOrToggle}
              title={t('nav.backToDeck')}
              aria-label={t('nav.backToDeck')}
              className="liquid-glass-btn group relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-black/[0.04] bg-white text-[#111112] shadow-[0_2px_10px_rgba(0,0,0,0.04)] transition hover:bg-neutral-50 hover:text-[#FF5D0A] touch-manipulation"
            >
              <ArrowLeft className="h-[18px] w-[18px] stroke-[1.8]" />
              {!isExpanded && (
                <span
                  role="tooltip"
                  className="pointer-events-none absolute left-full z-50 ml-3 translate-x-1 rounded-full border border-white/10 bg-[#0E0E0F] px-3 py-1.5 text-[11.5px] font-semibold text-white opacity-0 shadow-xl transition-all duration-150 before:absolute before:top-1/2 before:-left-1 before:h-2 before:w-2 before:-translate-y-1/2 before:rotate-45 before:border-b before:border-l before:border-white/10 before:bg-[#0E0E0F] before:content-[''] group-hover:translate-x-0 group-hover:opacity-100 whitespace-nowrap"
                >
                  {t('nav.backToDeck')}
                </span>
              )}
            </button>
          </div>
        )}

        {/* Vertical Stack of Circular 46px Nav Buttons */}
        <nav className={`flex flex-col gap-[16px] ${activeTab === 'deck' ? 'mt-2' : ''}`}>
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            const showDownloadPulse = item.id === 'downloader' && hasActiveDownload;
            const label = t(item.labelKey);
            return (
              <div key={item.id} className="group relative flex items-center">
                <button
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  aria-label={label}
                  className={`relative flex h-[46px] cursor-pointer items-center rounded-full transition-colors duration-200 touch-manipulation ${
                    isExpanded
                      ? 'w-full justify-start gap-3 px-3.5'
                      : 'mx-auto w-[46px] justify-center'
                  } ${
                    isActive
                      ? 'text-white'
                      : 'liquid-glass-btn border border-black/[0.04] bg-white text-[#111112] shadow-[0_2px_10px_rgba(0,0,0,0.04)] hover:bg-neutral-50'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="left-nav-active-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className={`liquid-glass-accent absolute inset-0 rounded-full shadow-[0_8px_20px_rgba(0,0,0,0.18)] ${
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
                      {label}
                    </span>
                  )}

                  {showDownloadPulse && (
                    <span
                      aria-label="Download active"
                      className="absolute top-1.5 right-1.5 z-20 h-2.5 w-2.5 animate-pulse rounded-full bg-[#FF5D0A] ring-2 ring-white"
                    />
                  )}
                </button>

                {/* Crisp hover tooltip with left arrow pointer in compact circular mode */}
                {!isExpanded && (
                  <span
                    role="tooltip"
                    className="pointer-events-none absolute left-full z-50 ml-3 translate-x-1 rounded-full border border-white/10 bg-[#0E0E0F] px-3 py-1.5 text-[11.5px] font-semibold text-white opacity-0 shadow-xl transition-all duration-150 before:absolute before:top-1/2 before:-left-1 before:h-2 before:w-2 before:-translate-y-1/2 before:rotate-45 before:border-b before:border-l before:border-white/10 before:bg-[#0E0E0F] before:content-[''] group-hover:translate-x-0 group-hover:opacity-100 whitespace-nowrap"
                  >
                    {label}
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
        className="liquid-glass-dock fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom,0px))] z-40 mx-auto flex max-w-[480px] transform-gpu items-center justify-around rounded-full border border-white/10 bg-[#0D0D0E]/95 px-2 py-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.34)] backdrop-blur-xl will-change-transform lg:hidden"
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
              aria-label={t(item.labelKey)}
              className={`relative flex min-h-[46px] min-w-[54px] flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full px-2 py-1 transition-colors active:scale-95 touch-manipulation ${
                isActive ? 'text-white' : 'text-white/60 hover:text-white'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="mobile-dock-active-pill"
                  transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                  className="liquid-glass-accent absolute inset-0 rounded-full bg-[#FF5D0A] shadow-[0_6px_18px_rgba(255,93,10,0.45)]"
                />
              )}

              <span className="relative z-10 flex items-center justify-center">
                {item.renderIcon()}
              </span>
              <span className="relative z-10 text-[10px] leading-none font-semibold tracking-tight">
                {t(item.shortLabelKey)}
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
