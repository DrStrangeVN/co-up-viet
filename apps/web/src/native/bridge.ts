export type HapticKind = 'light' | 'medium' | 'heavy' | 'success' | 'warning';

interface WebkitBridge {
  messageHandlers?: {
    coUpNative?: {
      postMessage: (msg: Record<string, unknown>) => void;
    };
  };
}

interface AndroidBridge {
  haptic?: (kind: string) => void;
  share?: (title: string, text: string) => void;
  getPlatform?: () => string;
}

declare global {
  interface Window {
    webkit?: WebkitBridge;
    CoUpAndroid?: AndroidBridge;
    __coUpCommand?: (cmd: string) => void;
    __coUpBack?: () => boolean;
  }
}

export function detectNativePlatform(): 'apple' | 'android' | 'web' {
  if (typeof window === 'undefined') return 'web';
  if (window.webkit?.messageHandlers?.coUpNative) return 'apple';
  if (window.CoUpAndroid) return 'android';
  return 'web';
}

export function triggerHaptic(kind: HapticKind): void {
  try {
    if (window.webkit?.messageHandlers?.coUpNative) {
      window.webkit.messageHandlers.coUpNative.postMessage({ action: 'haptic', kind });
      return;
    }
    if (window.CoUpAndroid?.haptic) {
      window.CoUpAndroid.haptic(kind);
      return;
    }
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      const ms = kind === 'heavy' || kind === 'warning' ? 28 : kind === 'medium' ? 16 : 9;
      navigator.vibrate(ms);
    }
  } catch {
    // Ignore haptic errors
  }
}

export async function nativeShare(title: string, text: string): Promise<boolean> {
  try {
    if (window.webkit?.messageHandlers?.coUpNative) {
      window.webkit.messageHandlers.coUpNative.postMessage({ action: 'share', title, text });
      return true;
    }
    if (window.CoUpAndroid?.share) {
      window.CoUpAndroid.share(title, text);
      return true;
    }
    if (typeof navigator !== 'undefined' && navigator.share) {
      await navigator.share({ title, text });
      return true;
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}
