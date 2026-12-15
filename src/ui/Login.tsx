// Entrar con la misma cuenta que Excelsior (email + código) o usar SSS solo en este navegador.
import { useState } from 'react';
import { sendCode, verifyCode } from '../store/cloud';

export function Login({ onLocal }: { onLocal: () => void }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const send = async () => {
    setBusy(true); setError('');
    const err = await sendCode(email);
    setBusy(false);
    if (err) setError(err); else setStep('code');
  };
  const verify = async () => {
    setBusy(true); setError('');
    const err = await verifyCode(email, code);
    setBusy(false);
    if (err) setError(err); // si va bien, la app entra sola al detectar la sesión
  };

  return (
    <main className="login">
      <div className="login-box">
        <h1>Project Zero</h1>
        <p className="muted">Tu segundo cerebro: notas, diario y skill tree.</p>
        {step === 'email' ? (
          <form onSubmit={(e) => { e.preventDefault(); send(); }}>
            <input type="email" required autoComplete="email" value={email} placeholder="Tu email de Excelsior" onChange={(e) => setEmail(e.target.value)} />
            <button type="submit" className="primary" disabled={busy}>{busy ? 'Enviando…' : 'Enviarme el código'}</button>
          </form>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); verify(); }}>
            <p className="notice">Te he enviado un código a {email}.</p>
            <input inputMode="numeric" autoComplete="one-time-code" required autoFocus value={code} placeholder="Código del email"
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 10))} />
            <button type="submit" className="primary" disabled={busy || !code}>{busy ? 'Comprobando…' : 'Entrar'}</button>
            <button type="button" className="ghost" onClick={() => { setStep('email'); setCode(''); setError(''); }}>Cambiar email o pedir otro código</button>
          </form>
        )}
        {error && <p className="notice danger">{error}</p>}
        <button type="button" className="ghost" onClick={onLocal}>Usar sin cuenta (solo en este navegador)</button>
      </div>
    </main>
  );
}
