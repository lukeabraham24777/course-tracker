"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { useState } from "react";
import { RiHome3Line, RiSearch2Line, RiSettings2Line, RiFeedbackLine, RiCalendarScheduleLine, RiLogoutBoxRLine, RiMenuLine, RiCloseLine } from "react-icons/ri";
import Logo from "./logo";
import { cn } from "@/lib/utils";
import PollerStatus from "./poller-status";

const MENU = [
  { name: "Home", href: "/dashboard", icon: RiHome3Line, exact: true },
  { name: "Search", href: "/dashboard/search", icon: RiSearch2Line },
  { name: "Schedules", href: "/dashboard/schedules", icon: RiCalendarScheduleLine },
  { name: "Settings", href: "/dashboard/settings", icon: RiSettings2Line },
];
const OTHER = [{ name: "Feedback", href: "/dashboard/feedback", icon: RiFeedbackLine }];

export default function Sidebar() {
  const path = usePathname();
  const { data } = useSession();
  const [open, setOpen] = useState(false);

  const Item = ({ item }: { item: (typeof MENU)[number] }) => {
    const active = item.exact ? path === item.href : path.startsWith(item.href);
    return (
      <Link
        href={item.href}
        onClick={() => setOpen(false)}
        className={cn("flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-white/80 transition hover:bg-white/10 hover:text-white", active && "bg-white/15 text-white")}
      >
        <item.icon className="h-4 w-4" /> {item.name}
      </Link>
    );
  };

  return (
    <>
      <button onClick={() => setOpen(true)} className="fixed left-3 top-3 z-30 rounded-md border bg-white p-2 shadow md:hidden" aria-label="Open menu">
        <RiMenuLine />
      </button>
      {open && <div className="fixed inset-0 z-30 bg-black/40 md:hidden" onClick={() => setOpen(false)} />}
      <aside className={cn("fixed inset-y-0 left-0 z-40 flex w-60 flex-col bg-[#3b1f1f] transition-transform md:sticky md:top-0 md:h-screen md:translate-x-0", open ? "translate-x-0" : "-translate-x-full")}>
        <div className="relative flex h-32 items-center justify-center bg-[#492727]">
          <Link href="/"><Logo light /></Link>
          <button onClick={() => setOpen(false)} className="absolute right-2 top-2 p-1 text-white md:hidden" aria-label="Close menu"><RiCloseLine /></button>
        </div>
        <nav className="flex-1 space-y-6 overflow-y-auto p-3">
          <div>
            <p className="mb-1 px-3 text-xs font-semibold uppercase tracking-wider text-white/50">Menu</p>
            {MENU.map((m) => <Item key={m.href} item={m} />)}
          </div>
          <div>
            <p className="mb-1 px-3 text-xs font-semibold uppercase tracking-wider text-white/50">Other</p>
            {OTHER.map((m) => <Item key={m.href} item={m} />)}
          </div>
        </nav>
        <div className="border-t border-white/10 p-3">
          <PollerStatus />
          <div className="mt-3 flex items-center justify-between gap-2 px-1">
            <div className="min-w-0 text-xs text-white/80">
              <p className="truncate font-semibold text-white">{data?.user?.name}</p>
              <p className="truncate">{data?.user?.email}</p>
            </div>
            <button onClick={() => signOut({ callbackUrl: "/" })} title="Sign out" className="rounded p-2 text-white/70 hover:bg-white/10 hover:text-white">
              <RiLogoutBoxRLine />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
