// Cliente do Supabase da Cáliber Clara. Endereço e chave pública vêm do ambiente (.env).
import { createClient } from "@supabase/supabase-js";

const url = (import.meta.env["VITE_SUPABASE_URL"] as string | undefined) ?? "http://localhost:54321";
const chavePublica =
  (import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined) ?? "chave-nao-configurada";

export const supabase = createClient(url, chavePublica, {
  auth: {
    storage: typeof window !== "undefined" ? window.localStorage : undefined,
    persistSession: true,
    autoRefreshToken: true,
  },
});
