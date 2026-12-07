// Cáliber Clara · layout das telas internas. Modo teste: sem login e sem banco.
import { createFileRoute } from "@tanstack/react-router";
import AppLayout from "@/components/layout/AppLayout";

export const Route = createFileRoute("/_app")({
  component: AppLayout,
});
