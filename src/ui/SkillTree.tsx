// Caminos: «Ahora» arriba y debajo el árbol grande con todos los caminos, en zonas de color por ámbito.
import type { Area, Note, Plan, Practice } from '../types';
import { Paths } from './Paths';

interface Props {
  practices: Practice[];
  onPractice: (stepId: string, day: string) => void;
  onDeletePath: (goalId: string) => void;
  areas: Area[];
  notes: Note[];
  plan: Plan;
  onPlan: (p: Plan) => void;
  onOpenArea: (id: string) => void;
  startArea: string | null;
}

export function SkillTree({ areas, plan, practices, onPractice, onDeletePath, onPlan, onOpenArea, startArea }: Props) {
  return (
    <section className="page huge">
      <header className="page-head">
        <h1>Caminos</h1>
        <p className="muted">Cada habilidad se abre paso a paso. Pulsa un nodo para ver su explicación.</p>
      </header>
      <Paths startArea={startArea} areas={areas} plan={plan} onPlan={onPlan} practices={practices} onPractice={onPractice} onDeletePath={onDeletePath} onOpenArea={onOpenArea} />
    </section>
  );
}
