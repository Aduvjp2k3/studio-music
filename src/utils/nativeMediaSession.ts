import { Capacitor, registerPlugin } from '@capacitor/core';

export interface NativeMediaStatePayload {
  title: string;
  artist: string;
  album?: string;
  coverUrl?: string;
  durationSec: number;
  positionSec: number;
  isPlaying: boolean;
  playbackRate: number;
}

export interface NativeMediaActionEvent {
  action: 'play' | 'pause' | 'toggle' | 'next' | 'prev' | 'seek' | 'stop';
  positionSec?: number;
}

interface NativeMediaSessionPluginInterface {
  updateState(options: NativeMediaStatePayload): Promise<void>;
  stopService(): Promise<void>;
  setStatusBarTheme(options: { theme: 'light' | 'black' }): Promise<void>;
  addListener(
    eventName: 'mediaAction',
    listenerFunc: (event: NativeMediaActionEvent) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

const NativeMediaSession =
  registerPlugin<NativeMediaSessionPluginInterface>('NativeMediaSession');

function isNative(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function updateNativeMediaState(
  payload: NativeMediaStatePayload,
): Promise<void> {
  if (!isNative()) return;
  try {
    await NativeMediaSession.updateState(payload);
  } catch {
    // Graceful no-op if native plugin unavailable
  }
}

export async function stopNativeMediaService(): Promise<void> {
  if (!isNative()) return;
  try {
    await NativeMediaSession.stopService();
  } catch {
    // Graceful no-op
  }
}

export async function setNativeStatusBarTheme(theme: 'light' | 'black'): Promise<void> {
  if (!isNative()) return;
  try {
    await NativeMediaSession.setStatusBarTheme({ theme });
  } catch {
    // Graceful no-op
  }
}

export async function subscribeNativeMediaActions(
  handler: (event: NativeMediaActionEvent) => void,
): Promise<() => void> {
  if (!isNative()) return () => {};
  try {
    const handle = await NativeMediaSession.addListener('mediaAction', handler);
    return () => {
      void handle.remove();
    };
  } catch {
    return () => {};
  }
}
