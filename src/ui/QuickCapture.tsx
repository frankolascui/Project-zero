// Ctrl+I: apunta una idea desde cualquier pantalla. Se guarda en la carpeta «Bandeja».
import { useState } from 'react';
import { useBackClose } from '../lib/back';

export function QuickCapture({ onSave, onClose }: { onSave: (text: string) => void; onClose: () => void }) {
  const [text, setText] = useState('');
  useBackClose(true, onClose);
  return (
    <div className="capture-overlay" role="dialog" aria-modal="true" aria-label="Capturar idea" onClick={onClose}>
      <form className="capture-box" onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => { e.preventDefault(); if (text.trim()) onSave(text.trim()); onClose(); }}>
        <input className="capture" autoFocus value={text} placeholder="Idea… (Enter guarda, Esc cierra)"
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }} />
        <span className="muted small">Se guarda en Bandeja</span>
      </form>
    </div>
  );
}
