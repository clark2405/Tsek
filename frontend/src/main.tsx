import '@fontsource-variable/bricolage-grotesque/wght.css';
import '@fontsource-variable/inter-tight/wght.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/700.css';
import '@fontsource/caveat/700.css';
import './styles/tokens.css';
import './styles/app.css';
import React from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { routerBasename, toAppPath } from './lib/basePath';

const rootEl = document.getElementById('root')!;
const currentPath = toAppPath(window.location.pathname);
const prerenderedPath = rootEl.dataset.prerenderedPath;

const tree = (
  <React.StrictMode>
    <BrowserRouter basename={routerBasename}>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);

if (prerenderedPath && prerenderedPath === currentPath && rootEl.hasChildNodes()) {
  hydrateRoot(rootEl, tree);
} else {
  rootEl.innerHTML = '';
  createRoot(rootEl).render(tree);
}
