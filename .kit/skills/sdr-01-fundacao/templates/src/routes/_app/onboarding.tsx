// SDR Kit · /onboarding continua existindo, mas o assistente agora é um modal de cristal por cima
// do Painel: esta rota só redireciona para /painel?configurar=1, e o AppLayout abre o assistente.
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/onboarding")({
  head: () => ({ meta: [{ title: "Configuração inicial · SDR Kit" }] }),
  beforeLoad: () => {
    throw redirect({ to: "/painel", search: { configurar: 1 }, replace: true });
  },
  component: () => null,
});
