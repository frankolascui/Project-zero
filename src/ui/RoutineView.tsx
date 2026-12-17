// Rutina: tu tabla de gym como apartado propio.
import type { Plan } from '../types';
import { Routine } from './Routine';

export function RoutineView({ plan, onPlan }: { plan: Plan; onPlan: (p: Plan) => void }) {
  return (
    <section className="page wide">
      <header className="page-head">
        <h1>Rutina</h1>
        <p className="muted">Tu rutina de gym. Edita cualquier celda; se guarda sola.</p>
      </header>
      <Routine plan={plan} onPlan={onPlan} />
    </section>
  );
}
