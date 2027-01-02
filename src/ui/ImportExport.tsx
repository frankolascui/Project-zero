// Migrar desde Obsidian y sacar tus datos cuando quieras (Markdown o copia completa en JSON).
import { useState } from 'react';
import { zipSync, strToU8 } from 'fflate';
import type { Data, Note } from '../types';
import { importVault, isNoteFile, onlyNew, type VaultFile } from '../lib/obsidian';
import { inTrash, placeOf } from '../lib/folders';
import { fileName, noteToMarkdown } from '../lib/markdown';
import { download } from './download';
import { ReportCard } from './ReportCard';
import { FolderCard, type FolderProps } from './FolderCard';

interface Props {
  data: Data;
  folder: FolderProps;
  onImport: (notes: Note[]) => Promise<void>;
  onRestore: (data: Data) => Promise<void>;
  /** Convierte los [[Título]] que quedaron como texto. Devuelve cuántas notas cambiaron. */
  onConvertLinks: () => Promise<number>;
  /** Importa caminos de un JSON. Devuelve qué se añadió y qué se saltó. */
  onImportPaths: (text: string) => { added: string[]; skipped: string[]; ranked?: string[]; warnings?: string[] };
}

export function ImportExport({ data, folder, onImport, onRestore, onConvertLinks, onImportPaths }: Props) {
  const [pathMsg, setPathMsg] = useState('');
  const [preview, setPreview] = useState<Note[] | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const pick = async (list: FileList | null) => {
    if (!list) return;
    const files: VaultFile[] = [];
    for (const f of Array.from(list)) {
      const path = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
      if (isNoteFile(path)) files.push({ path, text: await f.text(), lastModified: f.lastModified });
    }
    const all = importVault(files);
    const notes = onlyNew(data.notes, all);
    setPreview(notes);
    const skipped = all.length - notes.length;
    setMsg(!all.length ? 'No he encontrado archivos .md en esa carpeta.' : skipped ? `${skipped} ya estaban importadas y se saltan.` : '');
  };

  const doImport = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      await onImport(preview);
      setMsg(`Importadas ${preview.length} notas.`);
      setPreview(null);
    } catch (e) {
      setMsg(`Error al importar: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const exportZip = () => {
    const files: Record<string, Uint8Array> = {}, used = new Set<string>(); // en Windows «Idea.md» e «idea.md» son el mismo archivo
    for (const n of data.notes) {
      if (inTrash(n)) continue;
      const dir = placeOf(n) ? `${placeOf(n)}/` : '';
      let path = `${dir}${fileName(n)}`;
      for (let i = 2; used.has(path.toLowerCase()); i++) path = `${dir}${fileName(n).replace(/\.md$/, ` ${i}.md`)}`;
      used.add(path.toLowerCase());
      files[path] = strToU8(noteToMarkdown(n, data.notes));
    }
    download(`sss-notas-${new Date().toISOString().slice(0, 10)}.zip`, zipSync(files) as BlobPart, 'application/zip');
  };

  const restore = async (f: File | undefined) => {
    if (!f) return;
    try {
      const parsed = JSON.parse(await f.text()) as Data;
      if (!Array.isArray(parsed.notes) || !Array.isArray(parsed.areas)) throw new Error('no es una copia de SSS');
      if (!window.confirm(`Se añadirán o actualizarán ${parsed.notes.length} notas y se sustituirá el skill tree. ¿Seguir?`)) return;
      setBusy(true);
      await onRestore(parsed);
      setMsg('Copia restaurada.');
    } catch (e) {
      setMsg(`No se pudo restaurar: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const kinds = preview ? { diario: preview.filter((n) => n.kind === 'diario').length, nota: preview.filter((n) => n.kind === 'nota').length } : null;

  return (
    <section className="page">
      <header className="page-head">
        <h1>Ajustes</h1>
      </header>

      <FolderCard {...folder} />

      <ReportCard plan={data.plan} full />

      <details className="card setting">
        <summary><h2>Traer notas de Obsidian</h2></summary>
        <p className="muted">{folder.name ? 'Ya usas una carpeta: esto copia otro vault dentro de ella. ' : 'Para trabajar sobre tu vault sin copiarlo, usa «Carpeta de notas». '}Se leen los .md (sin .obsidian ni la papelera). Las notas con nombre de fecha (2026-12-09.md) entran como diario. Los [[enlaces]] se convierten en enlaces entre notas cuando la nota existe.</p>
        <input type="file" multiple {...{ webkitdirectory: '', directory: '' }} onChange={(e) => pick(e.target.files)} />
        {preview && kinds && preview.length > 0 && (
          <div className="preview">
            <p><strong>{preview.length}</strong> notas encontradas: {kinds.nota} notas y {kinds.diario} entradas de diario.</p>
            <ul className="muted small">{preview.slice(0, 8).map((n) => <li key={n.id}>{n.folder ? `${n.folder}/` : ''}{n.title}</li>)}{preview.length > 8 && <li>…</li>}</ul>
            <button type="button" className="primary" disabled={busy} onClick={doImport}>{busy ? 'Importando…' : `Importar ${preview.length} notas`}</button>
          </div>
        )}
        <div className="row">
          <button type="button" className="secondary small" disabled={busy} onClick={async () => {
            setBusy(true);
            try { const n = await onConvertLinks(); setMsg(n ? `Enlaces convertidos en ${n} notas.` : 'No hay [[enlaces]] pendientes de convertir.'); }
            catch (e) { setMsg(`Error: ${(e as Error).message}`); } finally { setBusy(false); }
          }}>Convertir [[enlaces]] de notas ya importadas</button>
        </div>
      </details>

      <details className="card setting">
        <summary><h2>Importar caminos</h2></summary>
        <p className="muted small">Un archivo .json con varios caminos de una vez. Los que ya tienes con el mismo nombre se saltan. También vale el straight-seven.json de tu mentor, con tus rangos.</p>
        <input type="file" accept=".json,application/json" aria-label="Archivo de caminos" onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            try {
              const r = onImportPaths(await f.text());
              setPathMsg(`${r.ranked?.length ? `Rangos puestos: ${r.ranked.length}. ` : ''}${r.added.length ? `Añadidos ${r.added.length}: ${r.added.join(', ')}.` : 'No se añadió ninguno.'}${r.skipped.length ? ` Saltados: ${r.skipped.join(', ')}.` : ''}${r.warnings?.length ? ` Avisos: ${r.warnings.join(' ')}` : ''}`);
            } catch (err) { setPathMsg((err as Error).message); }
          }} />
        {pathMsg && <p className="status">{pathMsg}</p>}
      </details>

      <details className="card setting">
        <summary><h2>Exportar mis datos</h2></summary>
        <div className="row">
          <button type="button" onClick={exportZip} disabled={!data.notes.length}>Todas las notas en Markdown (.zip)</button>
          <button type="button" onClick={() => download(`sss-copia-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2), 'application/json')}>Copia completa (.json)</button>
        </div>
      </details>

      <details className="card setting">
        <summary><h2>Restaurar una copia</h2></summary>
        <input type="file" accept="application/json,.json" onChange={(e) => restore(e.target.files?.[0])} />
      </details>
      {msg && <p className="notice">{msg}</p>}
    </section>
  );
}
