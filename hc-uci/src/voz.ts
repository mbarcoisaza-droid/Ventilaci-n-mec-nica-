/** Reconocimiento de voz del navegador. Usa el modelo del equipo si está instalado. */
import { useCallback, useEffect, useRef, useState } from 'react';

interface Rec extends EventTarget {
  lang: string; continuous: boolean; interimResults: boolean; processLocally?: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
}
interface RecClass { new (): Rec; available?: (o: object) => Promise<string>; install?: (o: object) => Promise<boolean> }
const SR = (): RecClass | undefined => (window as never as Record<string, RecClass>).SpeechRecognition ?? (window as never as Record<string, RecClass>).webkitSpeechRecognition;
export const voiceSupported = () => !!SR();

const LOCAL = { langs: ['es-ES'], processLocally: true };
/** available | downloadable | downloading | unavailable */
export async function localVoice(): Promise<string> {
  try { return (await SR()?.available?.(LOCAL)) ?? 'unavailable'; } catch { return 'unavailable'; }
}
export async function installLocalVoice(): Promise<boolean> {
  try { return (await SR()?.install?.(LOCAL)) ?? false; } catch { return false; }
}

const ERR: Record<string, string> = {
  'not-allowed': 'El navegador no tiene permiso para usar el micrófono. Actívelo en el candado de la barra de direcciones.',
  'service-not-allowed': 'Este navegador no permite el dictado. Use el micrófono del teclado.',
  'audio-capture': 'No se encontró un micrófono.',
  network: 'El dictado del navegador necesita internet. Sin conexión, escriba o use el micrófono del teclado.',
  'language-not-supported': 'Este navegador no reconoce español. Use el micrófono del teclado.',
};

export function useVoice(onFinal: (s: string) => void) {
  const [on, setOn] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  const want = useRef(false);
  const rec = useRef<Rec | null>(null);
  const cb = useRef(onFinal);
  cb.current = onFinal;

  const stop = useCallback(() => { want.current = false; setOn(false); rec.current?.stop(); }, []);
  const start = useCallback(async () => {
    const C = SR();
    if (!C || want.current) return;
    setError('');
    want.current = true;
    setOn(true);
    const local = (await localVoice()) === 'available';
    const android = /Android/i.test(navigator.userAgent);
    const begin = () => {
      if (!want.current) return;
      const r = new C();
      rec.current = r;
      r.lang = local ? 'es-ES' : 'es-CO';
      if (local) r.processLocally = true;
      // en Android el modo continuo repite las frases: se escucha una y se reinicia
      r.continuous = !android;
      r.interimResults = true;
      const t0 = Date.now();
      r.onresult = (e) => {
        window.dispatchEvent(new Event('hc-activity'));
        let tmp = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const s = e.results[i][0].transcript;
          if (e.results[i].isFinal) { if (s.trim()) cb.current(s.trim()); } else tmp += s;
        }
        setInterim(tmp);
      };
      r.onerror = (e) => { if (e.error === 'no-speech' || e.error === 'aborted') return; want.current = false; setOn(false); setError(ERR[e.error] ?? `El dictado se detuvo (${e.error}).`); };
      r.onend = () => {
        setInterim('');
        if (rec.current !== r) return;
        rec.current = null;
        // como archivo suelto el navegador vuelve a pedir permiso en cada reinicio: mejor detenerse
        if (want.current && location.protocol !== 'file:') setTimeout(begin, Date.now() - t0 < 1000 ? 800 : 150);
        else { want.current = false; setOn(false); }
      };
      try { r.start(); } catch { want.current = false; setOn(false); setError('No se pudo iniciar el micrófono.'); }
    };
    begin();
  }, []);
  useEffect(() => () => { want.current = false; rec.current?.abort(); }, []);
  return { on, interim, error, start, stop };
}
