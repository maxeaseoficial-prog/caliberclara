// Cáliber Clara · barra lateral só com ícones (68px): marca, nome da loja, itens agrupados por eyebrow
// (Operação, Loja, Automação) e, no rodapé, Configurações, o avatar de quem está logado e Sair.
// A etapa 7 (Equipe) acrescenta "/equipe" ao tipo RotaDoMenu e o item
// { rotulo: "Equipe", rota: "/equipe", icone: Users } no grupo Automacao, depois de Regua.
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Kanban,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Repeat,
  Settings,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { Marca } from "@/components/ui-kit/Marca";

/** Caminhos das rotas em `src/routes/_app/*.tsx`. Só aceita rota que existe: erro de tipo se faltar a etapa. */
type RotaDoMenu =
  | "/painel"
  | "/conversas"
  | "/crm"
  | "/regua"
  | "/configuracoes";

interface ItemMenu {
  rotulo: string;
  rota: RotaDoMenu;
  icone: LucideIcon;
}

interface GrupoMenu {
  eyebrow: string;
  itens: ItemMenu[];
}

export const GRUPOS_MENU: GrupoMenu[] = [
  {
    eyebrow: "Operação",
    itens: [
      { rotulo: "Painel", rota: "/painel", icone: LayoutDashboard },
      { rotulo: "Conversas", rota: "/conversas", icone: MessageSquare },
      { rotulo: "Leads", rota: "/crm", icone: Kanban },
      { rotulo: "Régua", rota: "/regua", icone: Repeat },
    ],
  },
];

export const ITENS_MENU: ItemMenu[] = GRUPOS_MENU.flatMap((g) => g.itens);

export const ITEM_CONFIGURACOES: ItemMenu = {
  rotulo: "Configurações",
  rota: "/configuracoes",
  icone: Settings,
};

interface Props {
  nomeLoja: string;
  onboardingConcluido?: boolean;
  emailUsuario?: string | null | undefined;
  aoNavegar?: () => void;
  className?: string;
}

function ItemLink({ item, aoNavegar }: { item: ItemMenu; aoNavegar?: (() => void) | undefined }) {
  return (
    <Link
      to={item.rota}
      onClick={aoNavegar}
      title={item.rotulo}
      aria-label={item.rotulo}
      className="group relative flex h-11 w-11 items-center justify-center rounded-lg transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      activeProps={{ className: "bg-ouro/25 text-foreground" }}
      inactiveProps={{ className: "text-muted-foreground hover:bg-accent hover:text-foreground" }}
    >
      <span
        aria-hidden
        className="absolute -left-[13px] bottom-2 top-2 w-[3px] rounded-r-full bg-ouro opacity-0 transition-opacity group-data-[status=active]:opacity-100"
      />
      <item.icone className="h-5 w-5" aria-hidden />
    </Link>
  );
}

export function BarraLateral({ emailUsuario, aoNavegar, className }: Props) {
  const navigate = useNavigate();

  async function sair() {
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast.error("Não foi possível sair. Tente de novo.");
      return;
    }
    void navigate({ to: "/auth", replace: true });
  }

  return (
    <aside
      className={cn(
        "flex h-full w-[68px] shrink-0 flex-col items-center border-r border-sidebar-border bg-sidebar py-4",
        className,
      )}
    >
      <div className="mb-5">
        <Marca tamanho={32} titulo="Cáliber Clara" />
      </div>

      <nav className="flex flex-1 flex-col items-center gap-1.5" aria-label="Menu principal">
        {ITENS_MENU.map((item) => (
          <ItemLink key={item.rota} item={item} aoNavegar={aoNavegar} />
        ))}
      </nav>

      <div className="flex flex-col items-center gap-1.5">
        <ItemLink item={ITEM_CONFIGURACOES} aoNavegar={aoNavegar} />
        <button
          type="button"
          onClick={sair}
          aria-label="Sair"
          title={emailUsuario ? `Sair (${emailUsuario})` : "Sair"}
          className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <LogOut className="h-5 w-5" aria-hidden />
        </button>
      </div>
    </aside>
  );
}
