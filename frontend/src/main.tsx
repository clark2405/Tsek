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
