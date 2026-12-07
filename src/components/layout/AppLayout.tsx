// Cáliber Clara · moldura do app (modo teste, sem login): barra lateral de ícones + conteúdo.
import { useState } from "react";
import { Outlet } from "@tanstack/react-router";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Toaster } from "@/components/ui/sonner";
import { Marca } from "@/components/ui-kit/Marca";
import { BarraLateral } from "./BarraLateral";

export default function AppLayout() {
  const [menuAberto, setMenuAberto] = useState(false);
  return (
    <div className="flex h-screen w-full text-foreground">
      <BarraLateral className="hidden md:flex" />
      <Sheet open={menuAberto} onOpenChange={setMenuAberto}>
        <SheetContent side="left" className="w-[68px] p-0">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <BarraLateral aoNavegar={() => setMenuAberto(false)} className="w-full border-r-0" />
        </SheetContent>
      </Sheet>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-sidebar px-3 md:hidden">
          <Button variant="ghost" size="icon" aria-label="Abrir menu" onClick={() => setMenuAberto(true)}>
            <Menu className="h-5 w-5" />
          </Button>
          <Marca tamanho={22} />
          <span className="text-sm font-semibold">Cáliber Clara</span>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
      <Toaster />
    </div>
  );
}
