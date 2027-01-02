// Caminos: los principales; el mapa con todos los caminos se abre aparte.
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
      <Paths startArea={startArea} areas={areas} plan={plan} onPlan={onPlan} practices={practices} onPractice={onPractice} onDeletePath={onDeletePath} onOpenArea={onOpenArea} />
    </section>
  );
}
