import { createRoot } from 'react-dom/client';
import App from './App';
import './hc.css';

const okProtocol = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
if (okProtocol && 'serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { scope: './' })
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => {
        // la primera visita ya deja guardados los archivos para usar la app sin conexión
        const urls = performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.startsWith(location.origin));
        reg.active?.postMessage({ precache: urls });
      })
      .catch(() => {
        /* sin soporte: la app funciona igual en línea */
      });
  });
}

createRoot(document.getElementById('root')!).render(<App />);
