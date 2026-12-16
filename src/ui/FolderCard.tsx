// Carpeta de notas: Project Zero como un Obsidian sobre una carpeta de tu PC.
import { useState } from 'react';
import { pickVault, type VaultDir } from '../lib/vault';

export interface FolderProps {
  supported: boolean;
  /** Nombre de la carpeta conectada; null = sin carpeta. */
  name: string | null;
  /** Hay cuenta (la copia en la nube solo tiene sentido con cuenta). */
  cloud: boolean;
  mirror: boolean;
  onConnect: (dir: VaultDir) => Promise<number>;
  onDisconnect: () => void;
  onMirror: (on: boolean) => Promise<void>;
}

export function FolderCard({ supported, name, cloud, mirror, onConnect, onDisconnect, onMirror }: FolderProps) {
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const where = cloud ? 'la nube' : 'este navegador';

  if (!supported) return (
    <div className="card">
      <h2>Carpeta de notas</h2>
      <p className="muted">La carpeta solo funciona en Chrome o Edge de PC. Aquí tus notas se guardan en {where}.</p>
    </div>
  );

  const connect = async () => {
    const dir = await pickVault();
    if (!dir) return;
    setBusy(true); setMsg('');
    try {
      const n = await onConnect(dir);
      setMsg(n ? `Listo: ${n} notas escritas en «${dir.name}». ${cloud ? 'La nube conserva su copia.' : ''}` : `Listo: usas «${dir.name}».`);
    } catch (e) { setMsg(`No se pudo usar la carpeta: ${(e as Error).message}`); }
    finally { setBusy(false); }
  };

  return (
    <div className="card">
      <h2>Carpeta de notas</h2>
      {name ? (
        <>
          <p>Tus notas son archivos .md en <strong>{name}</strong>. Puedes abrir la misma carpeta con Obsidian.</p>
          <p className="muted small">Caminos, plan y práctica del día siguen en {where}. Borrar una nota la mueve a «.papelera».</p>
          {cloud && (
            <label className="check">
              <input type="checkbox" checked={mirror} disabled={busy} onChange={async (e) => { setBusy(true); await onMirror(e.target.checked); }} />
              Copia de las notas en la nube (para leerlas en el móvil)
            </label>
          )}
          <div className="row">
            <button type="button" className="secondary" disabled={busy} onClick={connect}>Cambiar de carpeta</button>
            <button type="button" className="ghost danger" disabled={busy} onClick={() => {
              if (window.confirm(`Las notas se quedan en «${name}». Project Zero volverá a usar las de ${where}, que no tienen los cambios hechos en la carpeta. ¿Desconectar?`)) onDisconnect();
            }}>Desconectar</button>
          </div>
        </>
      ) : (
        <>
          <p>Guarda tus notas como archivos .md en una carpeta de tu PC, como Obsidian. Sin nube si no quieres.</p>
          <p className="muted small">Puedes elegir tu vault de Obsidian. Tus notas de {where} se escriben en ella sin pisar las que ya tiene.</p>
          <div className="row"><button type="button" className="primary" disabled={busy} onClick={connect}>{busy ? 'Escribiendo notas…' : 'Elegir carpeta'}</button></div>
        </>
      )}
      {msg && <p className="status">{msg}</p>}
    </div>
  );
}

/** Al abrir el navegador, el permiso de la carpeta caduca: hace falta un clic para volver a darlo. */
export function FolderGate({ name, onOpen, onSkip }: { name: string; onOpen: () => void; onSkip: () => void }) {
  return (
    <main className="login">
      <div className="login-box">
        <h1>Project Zero</h1>
        <p className="muted">Tus notas están en la carpeta «{name}». El navegador pide permiso cada vez que se abre.</p>
        <button type="button" className="primary" autoFocus onClick={onOpen}>Abrir «{name}»</button>
        <button type="button" className="ghost" onClick={() => {
          if (window.confirm('Se desconecta la carpeta en este navegador. Tus archivos no se tocan. ¿Seguir?')) onSkip();
        }}>Desconectar carpeta</button>
      </div>
    </main>
  );
}
