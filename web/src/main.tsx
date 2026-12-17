import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/tokens.css';
import { App } from './App';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

if (typeof window !== 'undefined' && 'serviceWorker' in navigator && window.location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/v2/sw.js', { scope: '/' }).catch(() => {});
  });
}
