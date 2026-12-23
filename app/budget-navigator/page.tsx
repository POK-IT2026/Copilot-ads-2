import BudgetBoard from "@/components/suite/BudgetBoard";
import PageHero from "@/components/suite/PageHero";
import RecalculateButton from "@/components/suite/RecalculateButton";
import { getAlertGroups } from "@/lib/alerts";
import { getBudgetView } from "@/lib/budgetNavigator/view";
import { fmtTime, monthName } from "@/lib/period";

export const dynamic = "force-dynamic";

export default async function BudgetPage() {
  // Va primero: al recalcular también se renuevan los avisos de presupuesto.
  const view = await getBudgetView();
  const moves = getAlertGroups("pending").filter((g) => g.actions.some((a) => a.action !== "pause"));
  return (
    <>
      <PageHero
        title="Presupuesto"
        subtitle={`${monthName(view.month)} · cuánto va, cómo cierra el mes y qué conviene mover`}
        actions={<RecalculateButton at={fmtTime(view.computedAt)} />}
      />
      <BudgetBoard view={view} moves={moves.slice(0, 3)} moveTotal={moves.length} />
    </>
  );
}
