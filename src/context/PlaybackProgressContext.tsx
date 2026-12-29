import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { audioEngine } from '../utils/audioEngine';

export interface PlaybackProgressContextValue {
  currentTime: number;
  duration: number;
  isSeeking: boolean;
  setIsSeeking: (seeking: boolean) => void;
  seekTo: (seconds: number) => void;
  nudgeScratch: (deltaSec: number) => void;
}

const PlaybackProgressContext = createContext<PlaybackProgressContextValue | null>(null);

interface PlaybackProgressProviderProps {
  children: React.ReactNode;
  hasTrack?: boolean;
  fallbackDuration?: number;
}

export const PlaybackProgressProvider: React.FC<PlaybackProgressProviderProps> = ({
  children,
  hasTrack = true,
  fallbackDuration = 0,
}) => {
  const initialSnap = audioEngine.getSnapshot();
  const [currentTime, setCurrentTime] = useState<number>(initialSnap.currentTime || 0);
  const [duration, setDuration] = useState<number>(
    initialSnap.duration > 0 ? initialSnap.duration : fallbackDuration,
  );
  const [isSeeking, setIsSeeking] = useState<boolean>(false);

  useEffect(() => {
    const unsub = audioEngine.subscribe((snap) => {
      setCurrentTime((prev) => (prev === snap.currentTime ? prev : snap.currentTime));
      setDuration((prev) => (prev === snap.duration ? prev : snap.duration));
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!hasTrack) {
      setCurrentTime(0);
      setDuration(0);
      setIsSeeking(false);
    } else if (fallbackDuration > 0 && audioEngine.getSnapshot().duration <= 0) {
      setDuration(fallbackDuration);
    }
  }, [hasTrack, fallbackDuration]);

  const seekTo = useCallback(
    (seconds: number) => {
      if (!hasTrack) return;
      audioEngine.seek(seconds);
    },
    [hasTrack],
  );

  const nudgeScratch = useCallback(
    (deltaSec: number) => {
      if (!hasTrack) return;
      audioEngine.nudgeTime(deltaSec);
    },
    [hasTrack],
  );

  const value = useMemo<PlaybackProgressContextValue>(
    () => ({
      currentTime,
      duration,
      isSeeking,
      setIsSeeking,
      seekTo,
      nudgeScratch,
    }),
    [currentTime, duration, isSeeking, seekTo, nudgeScratch],
  );

  return (
    <PlaybackProgressContext.Provider value={value}>
      {children}
    </PlaybackProgressContext.Provider>
  );
};

export function usePlaybackProgress(): PlaybackProgressContextValue {
  const ctx = useContext(PlaybackProgressContext);
  if (!ctx) {
    throw new Error('usePlaybackProgress must be used inside a <PlaybackProgressProvider>');
  }
  return ctx;
}
