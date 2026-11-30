"use client";
import { useState } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { RiGoogleFill } from "react-icons/ri";
import Logo from "./logo";

export default function AuthForm({ mode, google }: { mode: "login" | "register"; google: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "register") {
        const r = await fetch("/api/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
        if (!r.ok) throw new Error((await r.json()).message);
      }
      const res = await signIn("credentials", { email: form.email, password: form.password, redirect: false });
      if (!res || res.error) throw new Error("Incorrect email or password.");
      router.push("/dashboard");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-xl bg-white p-8 shadow-sm">
        <Link href="/"><Logo className="mb-6" /></Link>
        <h1 className="mb-1 text-2xl font-bold">{mode === "login" ? "Welcome back" : "Create your account"}</h1>
        <p className="mb-6 text-sm text-zinc-500">{mode === "login" ? "Sign in to manage your tracked courses." : "Seat alerts are emailed to this address."}</p>
        {google && (
          <>
            <button onClick={() => signIn("google", { callbackUrl: "/dashboard" })} className="btn-outline w-full">
              <RiGoogleFill /> Continue with Google
            </button>
            <div className="my-4 flex items-center gap-3 text-xs text-zinc-400"><div className="h-px flex-1 bg-zinc-200" />or<div className="h-px flex-1 bg-zinc-200" /></div>
          </>
        )}
        <form onSubmit={submit} className="space-y-3">
          {mode === "register" && (
            <div><label className="label" htmlFor="name">Name</label><input id="name" className="input" required value={form.name} onChange={set("name")} /></div>
          )}
          <div><label className="label" htmlFor="email">Email</label><input id="email" type="email" className="input" required value={form.email} onChange={set("email")} /></div>
          <div><label className="label" htmlFor="password">Password</label><input id="password" type="password" className="input" required minLength={mode === "register" ? 8 : 1} value={form.password} onChange={set("password")} /></div>
          <button disabled={busy} className="btn-primary w-full">{busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}</button>
        </form>
        <p className="mt-6 text-center text-sm text-zinc-500">
          {mode === "login" ? <>No account? <Link className="font-semibold text-[#500000]" href="/register">Sign up</Link></> : <>Already have one? <Link className="font-semibold text-[#500000]" href="/login">Sign in</Link></>}
        </p>
      </div>
    </main>
  );
}
