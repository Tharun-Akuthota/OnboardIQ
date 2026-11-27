import type { ReactNode } from "react";
import { Brand } from "@/components/brand";

export function Workspace({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-6 py-5">
          <Brand />
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-10 sm:py-16">{children}</main>
    </>
  );
}

