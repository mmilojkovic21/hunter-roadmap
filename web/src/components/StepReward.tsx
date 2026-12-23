import { Logo } from "./Logo";
import { useCountUp } from "./Fx";
import { tr } from "../lib/i18n";

/**
 * Znak uspeha u celoj aplikaciji: logo dvaput mahne krilima, a osvojen XP se odbroji. Čitač ekrana dobija odmah
 * konačan broj, ne odbrojavanje.
 */
export function StepReward({ xp }: { xp: number }) {
  const shown = useCountUp(xp, 0, 200);
  return (
    <div className="sys step-reward" role="status">
      <Logo size={64} />
      <span className="step-reward-xp" aria-hidden="true">+{shown} XP</span>
      <span className="sr-only">{tr(`Korak je završen, +${xp} XP`, `Step completed, +${xp} XP`)}</span>
    </div>
  );
}
