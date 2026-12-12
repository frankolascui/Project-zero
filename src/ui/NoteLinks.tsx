// Contexto para los enlaces entre notas: qué notas hay, abrir una y crear una nueva desde «[[».
import { createContext, useContext } from 'react';
import type { Note } from '../types';

export interface NoteLinksApi {
  notes: Note[];
  open: (id: string) => void;
  /** Abre el grafo local de esta nota. */
  graph: (id: string) => void;
  /** Crea una nota vacía con ese título (sin abrirla) y devuelve su id. */
  create: (title: string, patch?: Partial<Note>) => string;
}

export const NoteLinksCtx = createContext<NoteLinksApi | null>(null);
export const useNoteLinks = () => useContext(NoteLinksCtx);
