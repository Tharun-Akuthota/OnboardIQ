import Link from "next/link";

export function Brand() {
  return (
    <Link href="/" className="inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight">
      <span aria-hidden="true" className="grid size-8 place-items-center rounded-[10px] bg-teal-300 text-base font-bold text-slate-950">✓</span>
      OnboardIQ
    </Link>
  );
}
