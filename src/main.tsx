import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/figtree';
import '@fontsource-variable/jetbrains-mono';
// ODS: tokens first, then the FamodFarmer theme, then components, then the product's own CSS.
import './styles/ods/ods-tokens.css';
import './styles/famodfarmer-theme.css';
import './styles/ods/ods.css';
import './styles/app.css';
import { App } from './App.tsx';
import { Splash } from './components/Splash.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <Splash />
  </StrictMode>
);
