import { redirect } from "next/navigation";

/** Alertas y recomendaciones viven juntas en /alertas; la liga vieja sigue sirviendo. */
export default function Page() {
  redirect("/alertas?plataforma=google");
}
