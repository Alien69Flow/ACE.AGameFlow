import { useEffect, useState, useCallback, useRef } from 'react';
import { loadWebSession, webRefreshSession, clearWebSession, type WebSession } from '@/integrations/supabase/client';

export const useTelegram = () => {
  const [isReady, setIsReady] = useState(false);
  const [initData, setInitData] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [username, setUsername] = useState<string | null>(null);
  const [isTelegram, setIsTelegram] = useState(false);
  const [webSessionToken, setWebSessionToken] = useState<string | null>(null);
  const webRefreshRef = useRef<WebSession | null>(null);

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const tg = window.Telegram?.WebApp;
    const hasTelegramContext = !!(tg?.initData && tg.initData.length > 0);

    if (hasTelegramContext) {
      tg.ready();
      tg.expand();
      setIsTelegram(true);
      setInitData(tg.initData);

      const user = tg.initDataUnsafe?.user;
      if (user) {
        setUserId(user.id.toString());
        setUsername(user.username || user.first_name);
      }
      setIsReady(true);
    } else {
      setIsTelegram(false);
      setInitData(null);

      // Web session restored from local storage, refreshed via server
      const session = loadWebSession();
      webRefreshRef.current = session;
      if (session) {
        webRefreshSession(session.refreshToken)
          .then(fresh => {
            webRefreshRef.current = fresh;
            setWebSessionToken(fresh.accessToken);
            setUserId(fresh.email ?? 'player');
            setUsername(fresh.email?.split('@')[0] ?? 'player');
          })
          .catch(() => {
            clearWebSession();
            webRefreshRef.current = null;
          })
          .finally(() => setIsReady(true));
      } else {
        setIsReady(true);
      }

      // Safety timeout: force ready after 5s no matter what
      timeoutId = setTimeout(() => {
        setIsReady(true);
      }, 5000);

      return () => {
        if (timeoutId) clearTimeout(timeoutId);
      };
    }
  }, []);

  const hapticFeedback = useCallback((type: 'light' | 'medium' | 'heavy' = 'medium') => {
    const tg = window.Telegram?.WebApp;
    if (tg?.HapticFeedback) {
      tg.HapticFeedback.impactOccurred(type);
    }
  }, []);

  const openLink = useCallback((url: string) => {
    const tg = window.Telegram?.WebApp;
    if (tg) {
      tg.openLink(url);
    } else {
      window.open(url, '_blank');
    }
  }, []);

  const signOutWeb = useCallback(() => {
    clearWebSession();
    webRefreshRef.current = null;
    setWebSessionToken(null);
    setUserId(null);
    setUsername(null);
  }, []);

  return {
    isReady,
    initData,
    userId,
    username,
    hapticFeedback,
    openLink,
    isTelegram,
    webSessionToken,
    signOutWeb,
  };
};
