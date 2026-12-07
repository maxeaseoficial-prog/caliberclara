// SDR Kit · barra lateral em vidro (244px): marca, nome da loja, itens agrupados por eyebrow
// (Operação, Loja, Automação) e, no rodapé, Configurações, o avatar de quem está logado e Sair.
// A etapa 7 (Equipe) acrescenta "/equipe" ao tipo RotaDoMenu e o item
// { rotulo: "Equipe", rota: "/equipe", icone: Users } no grupo Automacao, depois de Regua.
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Kanban,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Package,
  Repeat,
  Settings,
  ShoppingBag,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { iniciais } from "@/lib/plataforma";
import { cn } from "@/lib/utils";
import { Marca } from "@/components/ui-kit/Marca";
import { Pill } from "@/components/ui-kit/Pill";

/** Caminhos das rotas em `src/routes/_app/*.tsx`. Só aceita rota que existe: erro de tipo se faltar a etapa. */
type RotaDoMenu =
  | "/painel"
  | "/conversas"
  | "/crm"
  | "/catalogo"
  | "/pedidos"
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
      { rotulo: "CRM", rota: "/crm", icone: Kanban },
    ],
  },
  {
    eyebrow: "Loja",
    itens: [
      { rotulo: "Catálogo", rota: "/catalogo", icone: Package },
      { rotulo: "Pedidos", rota: "/pedidos", icone: ShoppingBag },
    ],
  },
  {
    eyebrow: "Automação",
    itens: [{ rotulo: "Régua", rota: "/regua", icone: Repeat }],
  },
];

/** Lista plana (compatível com quem já lia ITENS_MENU). */
export const ITENS_MENU: ItemMenu[] = GRUPOS_MENU.flatMap((g) => g.itens);

export const ITEM_CONFIGURACOES: ItemMenu = {
  rotulo: "Configurações",
  rota: "/configuracoes",
  icone: Settings,
};

const CLASSE_ITEM =
  "group relative flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-[background-color,color] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60";

interface Props {
  nomeLoja: string;
  /** false enquanto o onboarding de primeiro cadastro não foi concluído. */
  onboardingConcluido?: boolean;
  /** E-mail de quem está logado (vira as iniciais do avatar). */
  emailUsuario?: string | null | undefined;
  /** Chamado ao clicar num item (fecha o menu no celular). */
  aoNavegar?: () => void;
  className?: string;
}

function ItemLink({ item, aoNavegar }: { item: ItemMenu; aoNavegar?: (() => void) | undefined }) {
  return (
    <Link
      to={item.rota}
      onClick={aoNavegar}
      className={CLASSE_ITEM}
      activeProps={{ className: "bg-primary/10 font-medium text-foreground" }}
      inactiveProps={{ className: "text-muted-foreground hover:bg-accent hover:text-foreground" }}
    >
      {/* Filete esmeralda com brilho no item ativo */}
      <span
        aria-hidden
        className="absolute bottom-1.5 left-0 top-1.5 w-[3px] rounded-r-full bg-primary opacity-0 shadow-filete transition-opacity duration-150 group-data-[status=active]:opacity-100"
      />
      <item.icone
        className="h-4 w-4 shrink-0 transition-colors group-data-[status=active]:text-primary"
        aria-hidden
      />
      <span className="truncate">{item.rotulo}</span>
    </Link>
  );
}

/** Nome legível a partir do e-mail: "ana.souza@x.com" → "Ana Souza". */
function nomeDoEmail(email: string | null | undefined): string {
  const usuario = (email ?? "").split("@")[0] ?? "";
  if (!usuario) return "Você";
  return usuario
    .split(/[._-]+/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}

export function BarraLateral({
  nomeLoja,
  onboardingConcluido = true,
  emailUsuario,
  aoNavegar,
  className,
}: Props) {
  const navigate = useNavigate();
  const nomeUsuario = nomeDoEmail(emailUsuario);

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
        "flex h-full w-[244px] shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground shadow-realce backdrop-blur-xl",
        className,
      )}
    >
      <div className="px-5 pb-4 pt-5">
        <div className="flex items-center gap-2.5">
          <Marca tamanho={28} titulo="SDR Kit" />
          <span className="font-display text-base font-bold leading-none tracking-tight">
            SDR Kit
          </span>
        </div>
        <p className="mt-2 truncate text-xs text-muted-foreground" title={nomeLoja}>
          {nomeLoja}
        </p>
        {!onboardingConcluido && (
          <div className="mt-2">
            <Pill tom="morno" tamanho="sm" ponto>
              Configuração pendente
            </Pill>
          </div>
        )}
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pt-1" aria-label="Menu principal">
        {GRUPOS_MENU.map((grupo) => (
          <div key={grupo.eyebrow}>
            <p className="eyebrow px-3 pb-1.5">{grupo.eyebrow}</p>
            <ul className="space-y-0.5">
              {grupo.itens.map((item) => (
                <li key={item.rota}>
                  <ItemLink item={item} aoNavegar={aoNavegar} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="space-y-2 border-t border-sidebar-border p-3">
        <ItemLink item={ITEM_CONFIGURACOES} aoNavegar={aoNavegar} />
        <div className="flex items-center gap-3 rounded-md px-3 py-2">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/12 font-display text-[11px] font-semibold text-primary ring-1 ring-inset ring-primary/25"
            aria-hidden
          >
            {iniciais(nomeUsuario)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium leading-tight">{nomeUsuario}</p>
            <p className="truncate text-[11px] text-muted-foreground" title={emailUsuario ?? ""}>
              {emailUsuario ?? "Sessão ativa"}
            </p>
          </div>
          <button
            type="button"
            onClick={sair}
            aria-label="Sair"
            title="Sair"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            <LogOut className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>
    </aside>
  );
}
