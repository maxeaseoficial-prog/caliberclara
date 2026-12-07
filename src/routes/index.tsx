// Cáliber Clara · raiz: vai direto para o Painel (modo teste, sem login).
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({ to: "/painel", replace: true });
  },
});
