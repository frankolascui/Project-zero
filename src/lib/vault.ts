// Carpeta del vault de Obsidian: el navegador (Chrome/Edge de PC) deja escribir en una carpeta que eliges una vez.
// El permiso caduca al cerrar el navegador: entonces hace falta un clic («Guardar en el vault»). Sin soporte, solo descarga.
type Dir = FileSystemDirectoryHandle & {
  queryPermission?: (o: { mode: 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (o: { mode: 'readwrite' }) => Promise<PermissionState>;
};

export const vaultSupported = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window;

const DB = 'sss-vault', STORE = 'kv', KEY = 'dir';
const open = () => new Promise<IDBDatabase>((res, rej) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE);
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
const idb = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => {
  const db = await open();
  return new Promise<T>((res, rej) => { const q = f(db.transaction(STORE, mode).objectStore(STORE)); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
};

export type VaultDir = Dir;
export async function savedVault(): Promise<Dir | null> {
  try { return ((await idb('readonly', (s) => s.get(KEY))) as Dir | undefined) ?? null; } catch { return null; }
}
export async function pickVault(): Promise<Dir | null> {
  try {
    const dir = await (window as unknown as { showDirectoryPicker: (o: object) => Promise<Dir> }).showDirectoryPicker({ mode: 'readwrite', id: 'sss-vault' });
    await idb('readwrite', (s) => s.put(dir, KEY));
    return dir;
  } catch { return null; } // cancelado
}
export async function forgetVault() { try { await idb('readwrite', (s) => s.delete(KEY)); } catch { /* nada */ } }

/** ¿Se puede escribir ya, sin preguntar? */
export async function vaultReady(dir: Dir): Promise<boolean> {
  try { return (await dir.queryPermission?.({ mode: 'readwrite' })) === 'granted'; } catch { return false; }
}

/**
 * Escribe `Informes SSS/<nombre>` en el vault. `ask` pide permiso (solo desde un clic). Devuelve false si no pudo.
 * `was`: la versión anterior que escribió la app. Si el archivo ya no es esa, lo has editado tú: se copia antes a `.papelera`.
 */
export async function writeToVault(dir: Dir, name: string, text: string, ask: boolean, was?: string): Promise<boolean> {
  try {
    let perm = await dir.queryPermission?.({ mode: 'readwrite' });
    if (perm !== 'granted' && ask) perm = await dir.requestPermission?.({ mode: 'readwrite' });
    if (perm !== 'granted') return false;
    const sub = await dir.getDirectoryHandle('Informes SSS', { create: true });
    const file = await sub.getFileHandle(name, { create: true });
    const old = await (await file.getFile()).text();
    if (old === text) return true;
    if (old && old !== was) {
      const trash = await (await dir.getDirectoryHandle('.papelera', { create: true })).getDirectoryHandle('Informes SSS', { create: true });
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      const copy = await (await trash.getFileHandle(`${name.replace(/\.md$/, '')} ${stamp}.md`, { create: true })).createWritable();
      await copy.write(old);
      await copy.close();
    }
    const w = await file.createWritable();
    await w.write(text);
    await w.close();
    return true;
  } catch { return false; }
}

/** Pide permiso de escritura (solo desde un clic). */
export async function askVault(dir: Dir): Promise<boolean> {
  try {
    if ((await dir.queryPermission?.({ mode: 'readwrite' })) === 'granted') return true;
    return (await dir.requestPermission?.({ mode: 'readwrite' })) === 'granted';
  } catch { return false; }
}
