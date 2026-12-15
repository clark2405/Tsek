import React from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import { App } from './App';
import { routerBasename, toUrlPath } from './lib/basePath';

const META: Record<string, { title: string; description: string }> = {
  '/': {
    title: 'Tsek — Exam Checker for Teachers',
    description:
      'Build an answer key, print an A4 answer sheet, photograph students’ papers, and get instant scores, DepEd MPS, and item analysis.',
  },
  '/login': {
    title: 'Sign in — Tsek',
    description: 'Sign in or create your free Tsek teacher account with Google or an email magic link.',
  },
  '/privacy': {
    title: 'Privacy Policy — Tsek',
    description:
      'Tsek Privacy Policy aligned with the Philippine Data Privacy Act of 2012 (Republic Act No. 10173).',
  },
  '/terms': {
    title: 'Terms of Use — Tsek',
    description: 'Classroom Terms of Use for Tsek.',
  },
  '/404': {
    title: 'Page not found — Tsek',
    description: 'The requested Tsek page could not be found.',
  },
};

export function renderRoute(
  url: string,
  basename: string = routerBasename
): { html: string; title: string; description: string } {
  const html = renderToString(
    <React.StrictMode>
      <StaticRouter basename={basename} location={toUrlPath(url, basename)}>
        <App />
      </StaticRouter>
    </React.StrictMode>
  );
  const meta = META[url] || META['/'];
  return { html, ...meta };
}
