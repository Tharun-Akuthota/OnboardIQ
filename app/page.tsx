import Link from "next/link";
import { Brand } from "@/components/brand";

const launches = [
  { name: "Studio 2.0", category: "Product release", state: "In progress", progress: 67, color: "mint", initials: "S" },
  { name: "Mobile Beta", category: "Early access", state: "Planned", progress: 0, color: "lilac", initials: "M" },
  { name: "Partner Portal", category: "Partner launch", state: "Completed", progress: 100, color: "sand", initials: "P" },
];

export default function Home() {
  return (
    <main className="landing min-h-screen">
      <header className="site-header mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-6 lg:px-12">
        <Brand />
        <Link href="/onboarding" className="text-sm font-semibold text-teal-100 hover:text-white">Onboarding <span aria-hidden="true">↗</span></Link>
      </header>
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-6 py-16 sm:py-24 lg:grid-cols-[0.9fr_1fr] lg:px-12 lg:py-32">
        <div>
          <p className="eyebrow mb-5 text-teal-300">Onboarding experiments in a real workflow</p>
          <h1 className="max-w-xl text-5xl leading-[1.04] font-semibold tracking-[-0.065em] text-white sm:text-7xl">
            A better start for every launch.
          </h1>
          <p className="mt-6 max-w-lg text-lg leading-8 text-slate-300">
            OnboardIQ explores how onboarding affects activation in Launchboard, a workspace for planning releases, organizing tasks, and keeping your team on track.
          </p>
          <Link className="button button-primary mt-8" href="/onboarding">
            Start onboarding <span aria-hidden="true">→</span>
          </Link>
        </div>
        <figure aria-label="Launchboard workspace preview" className="product-preview overflow-hidden rounded-3xl border border-white/15 p-3">
          <div className="rounded-2xl bg-[#f6f8f7] p-5 text-slate-950 sm:p-7">
            <figcaption className="flex items-center gap-3 border-b border-slate-200 pb-5">
              <span className="launch-mark" aria-hidden="true">↗</span>
              <div><p className="font-semibold">Launchboard</p><p className="text-xs text-slate-600">Studio workspace</p></div>
            </figcaption>
            <p className="mt-5 text-xl font-semibold tracking-tight">Launch pipeline</p>
            <ul className="mt-4 space-y-2.5">
              {launches.map((launch) => (
                <li key={launch.name} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-3 sm:px-4">
                  <span aria-hidden="true" className={`avatar avatar-${launch.color} rounded-lg`}>{launch.initials}</span>
                  <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{launch.name}</p><p className="text-xs text-slate-600">{launch.category}</p></div>
                  <div className="w-20 shrink-0 text-right sm:w-28">
                    <p className="mb-1.5 text-xs font-medium text-slate-600">{launch.state}</p>
                    <progress className="meter" aria-label={`${launch.name} progress`} max={100} value={launch.progress} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </figure>
      </div>
    </main>
  );
}
