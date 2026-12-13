// Screen flow: title -> account (WP04 mounts here) -> play.
import { lazy, Suspense, useEffect } from 'react';
import { useAppStore } from './stores/appStore';
import { TitleScreen } from './screens/TitleScreen';
import { AccountSlot } from './screens/AccountSlot';
import { LoadingScreen } from './ui/loading/LoadingScreen';
import { AUTOPLAY, SOLO } from './config';

const PlayScreen = lazy(() => import('./screens/PlayScreen'));

export function App() {
  const screen = useAppStore((s) => s.screen);

  useEffect(() => {
    if (AUTOPLAY) useAppStore.getState().setScreen(SOLO ? 'play' : 'account');
  }, []);

  if (screen === 'title') return <TitleScreen />;
  if (screen === 'account') return <AccountSlot />;
  // The loading screen sits beside the lazy chunk (not as its fallback) so it is
  // one element from the click until the world is ready (ui/loading).
  return (
    <>
      <Suspense fallback={null}>
        <PlayScreen />
      </Suspense>
      <LoadingScreen />
    </>
  );
}
