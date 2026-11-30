import Link from "next/link";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import Logo from "@/components/logo";
import { RiMailSendLine, RiCalendarScheduleLine, RiPulseLine, RiSearch2Line } from "react-icons/ri";

export default async function Home() {
  const session = await getServerSession(authOptions);
  const features = [
    { icon: RiPulseLine, title: "Live seat monitoring", body: "Every section in the term is re-checked against Howdy on a short interval, so status changes are caught within seconds." },
    { icon: RiMailSendLine, title: "Instant email alerts", body: "The moment a tracked section goes from Closed to Open, you get an email with a one-click link to register." },
    { icon: RiCalendarScheduleLine, title: "Experimental schedules", body: "Build what-if schedules around the sections you want, check them for conflicts, and generate every combination that fits." },
    { icon: RiSearch2Line, title: "Search everything", body: "Browse by term, subject and course, look up instructors, and track any section by CRN." },
  ];
  return (
    <main className="min-h-screen bg-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Logo />
        <nav className="flex items-center gap-3">
          {session ? (
            <Link href="/dashboard" className="btn-primary">Dashboard</Link>
          ) : (
            <>
              <Link href="/login" className="btn-ghost">Sign in</Link>
              <Link href="/register" className="btn-primary">Get started</Link>
            </>
          )}
        </nav>
      </header>
      <section className="relative overflow-hidden bg-[#500000] text-white">
        <div className="mx-auto max-w-6xl px-6 py-24">
          <p className="mb-3 text-sm font-semibold uppercase tracking-widest text-red-200">Texas A&amp;M University</p>
          <h1 className="max-w-3xl text-4xl font-black leading-tight md:text-6xl">Be the first to know when a seat opens.</h1>
          <p className="mt-6 max-w-2xl text-lg text-red-100">Track courses at Texas A&amp;M and get emailed the moment a spot opens up. Add your courses and forget about them.</p>
          <div className="mt-8 flex gap-3">
            <Link href={session ? "/dashboard" : "/register"} className="btn bg-white text-[#500000] hover:bg-red-50 px-6 py-3 text-base">Start tracking</Link>
            <Link href="/login" className="btn border border-white/40 px-6 py-3 text-base hover:bg-white/10">Sign in</Link>
          </div>
        </div>
      </section>
      <section className="mx-auto grid max-w-6xl gap-6 px-6 py-16 md:grid-cols-2">
        {features.map((f) => (
          <div key={f.title} className="card p-6">
            <f.icon className="mb-3 h-7 w-7 text-[#500000]" />
            <h3 className="text-lg font-bold">{f.title}</h3>
            <p className="mt-1 text-zinc-600">{f.body}</p>
          </div>
        ))}
      </section>
      <footer className="border-t py-8 text-center text-xs text-zinc-500">Not affiliated with Texas A&amp;M University. Seat data comes from the public Howdy class search.</footer>
    </main>
  );
}
