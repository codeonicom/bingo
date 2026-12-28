import '@fontsource/patrick-hand/latin-400.css';
import './styles.css';
import './room.css';
import './themes/themes.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { startLook } from './look';
import { reportVisit } from './report';
import { unlockSoundOnPress } from './sound';

startLook();
reportVisit();
unlockSoundOnPress();
// An invite's page arrives with the invite as its title (worker/preview.ts), for chat apps. A player's tab says Bingo.
document.title = 'Bingo';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
