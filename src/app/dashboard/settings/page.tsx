"use client";
import { useEffect, useState } from "react";
import { signOut } from "next-auth/react";
import { toast } from "sonner";
import { RiMailOpenFill, RiDiscordFill, RiAddLine, RiCloseLine, RiSendPlaneFill, RiErrorWarningLine } from "react-icons/ri";
import { Spinner } from "@/components/ui";
import PollerStatus from "@/components/poller-status";
import { cn } from "@/lib/utils";

interface Notif { email: string | null; globalEnabled: boolean; emailEnabled: boolean; discordEnabled: boolean; sectionOpen: boolean; sectionClose: boolean; instructorChange: boolean }
interface Data {
  user: { name: string; email: string };
  notifications: Notif;
  profile: { username: string | null; class: string | null; major: string | null };
  webhooks: string[];
  smtpConfigured: boolean;
  recent: { id: number; crn: string; type: string; channel: string; success: boolean; error: string | null; latencyMs: number | null; createdAt: string }[];
}

const put = (body: unknown) => fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

function Toggle({ checked, onChange, label, desc, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; desc?: string; disabled?: boolean }) {
  return (
    <label className={cn("flex cursor-pointer items-start justify-between gap-4 py-3", disabled && "pointer-events-none opacity-50")}>
      <div><p className="text-sm font-semibold">{label}</p>{desc && <p className="text-xs text-zinc-500">{desc}</p>}</div>
      <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className={cn("relative h-6 w-11 shrink-0 rounded-full transition", checked ? "bg-[#500000]" : "bg-zinc-300")}>
        <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition", checked ? "left-[22px]" : "left-0.5")} />
      </button>
    </label>
  );
}

export default function Settings() {
  const [tab, setTab] = useState<"notifications" | "profile" | "account">("notifications");
  const [d, setD] = useState<Data | null>(null);
  const [email, setEmail] = useState("");
  const [hook, setHook] = useState("");
  const [testing, setTesting] = useState(false);

  const load = () => fetch("/api/settings").then((r) => r.json()).then((x: Data) => { setD(x); setEmail(x.notifications.email ?? x.user.email); });
  useEffect(() => { load(); }, []);
  if (!d) return <div className="flex justify-center py-10"><Spinner /></div>;

  const n = d.notifications;
  async function setN(patch: Partial<Notif>) {
    setD({ ...d!, notifications: { ...n, ...patch } });
    const r = await put({ notifications: patch });
    if (!r.ok) { toast.error((await r.json()).message); load(); }
  }
  async function saveWebhooks(list: string[]) {
    const r = await put({ webhooks: list });
    if (!r.ok) return toast.error((await r.json()).message);
    setD({ ...d!, webhooks: list });
    setHook("");
    toast.success("Webhooks updated.");
  }
  async function test() {
    setTesting(true);
    const r = await fetch("/api/settings/test", { method: "POST" });
    const x = await r.json();
    setTesting(false);
    if (!r.ok) return toast.error(x.message);
    toast.success(x.via === "smtp" ? `Test email sent to ${x.to}. Check your inbox (and spam).` : `SMTP isn't configured, so the email was saved to data/outbox on the server.`);
    load();
  }

  return (
    <div className="max-w-3xl">
      <h3 className="mb-4 text-xl font-bold">Settings</h3>
      <div className="mb-6 flex gap-1 border-b">
        {(["notifications", "profile", "account"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={cn("-mb-px border-b-2 px-4 py-2 text-sm font-semibold capitalize", tab === t ? "border-[#500000] text-[#500000]" : "border-transparent text-zinc-500")}>{t}</button>
        ))}
      </div>

      {tab === "notifications" && (
        <div className="space-y-6">
          {!d.smtpConfigured && (
            <div className="flex gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <RiErrorWarningLine className="mt-0.5 shrink-0" />
              <p>Outgoing email (SMTP) isn&apos;t configured on the server yet, so alerts are saved to <code>data/outbox/</code> instead of being sent. Set <code>SMTP_HOST</code>, <code>SMTP_USER</code> and <code>SMTP_PASS</code> in <code>.env</code> and restart.</p>
            </div>
          )}
          <PollerStatus dark={false} />
          <div className="divide-y">
            <Toggle label="Enable notifications" desc="Master switch for every alert." checked={n.globalEnabled} onChange={(v) => setN({ globalEnabled: v })} />
          </div>

          <div>
            <h4 className="mb-2 flex items-center gap-2 font-bold"><RiMailOpenFill /> Email</h4>
            <div className="divide-y">
              <Toggle disabled={!n.globalEnabled} label="Email notifications" checked={n.emailEnabled} onChange={(v) => setN({ emailEnabled: v })} />
            </div>
            <form className="mt-2 flex flex-wrap gap-2" onSubmit={async (e) => { e.preventDefault(); await setN({ email }); toast.success("Notification email saved."); }}>
              <input type="email" className="input max-w-sm" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@tamu.edu" />
              <button className="btn-outline">Save</button>
              <button type="button" className="btn-primary" onClick={test} disabled={testing}>{testing ? <Spinner className="text-white" /> : <RiSendPlaneFill />} Send test email</button>
            </form>
          </div>

          <div>
            <h4 className="mb-2 font-bold">Notify me when…</h4>
            <div className="divide-y">
              <Toggle disabled={!n.globalEnabled} label="A seat opens" desc="A tracked section goes from Closed to Open." checked={n.sectionOpen} onChange={(v) => setN({ sectionOpen: v })} />
              <Toggle disabled={!n.globalEnabled} label="A section closes" desc="A tracked section fills up again or is removed from Howdy." checked={n.sectionClose} onChange={(v) => setN({ sectionClose: v })} />
              <Toggle disabled={!n.globalEnabled} label="The instructor changes" checked={n.instructorChange} onChange={(v) => setN({ instructorChange: v })} />
            </div>
          </div>

          <div>
            <h4 className="mb-2 flex items-center gap-2 font-bold"><RiDiscordFill /> Discord webhooks <span className="text-xs font-normal text-zinc-500">(optional)</span></h4>
            <div className="divide-y"><Toggle disabled={!n.globalEnabled} label="Discord notifications" checked={n.discordEnabled} onChange={(v) => setN({ discordEnabled: v })} /></div>
            <div className="space-y-2">
              {d.webhooks.map((w) => (
                <div key={w} className="flex items-center gap-2 text-xs"><code className="flex-1 truncate rounded bg-zinc-100 px-2 py-1.5">{w}</code><button onClick={() => saveWebhooks(d.webhooks.filter((x) => x !== w))} aria-label="Remove webhook"><RiCloseLine /></button></div>
              ))}
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (hook) saveWebhooks([...d.webhooks, hook.trim()]); }}>
                <input className="input" placeholder="https://discord.com/api/webhooks/…" value={hook} onChange={(e) => setHook(e.target.value)} />
                <button className="btn-outline"><RiAddLine /> Add</button>
              </form>
            </div>
          </div>

          <div>
            <h4 className="mb-2 font-bold">Recent notifications</h4>
            {d.recent.length ? (
              <table className="w-full text-left text-xs">
                <thead className="text-zinc-500"><tr><th className="py-1">When</th><th>CRN</th><th>Event</th><th>Channel</th><th>Result</th></tr></thead>
                <tbody>
                  {d.recent.map((r) => (
                    <tr key={r.id} className="border-t">
                      <td className="py-1.5">{new Date(r.createdAt).toLocaleString()}</td><td>{r.crn}</td><td>{r.type}</td><td>{r.channel}</td>
                      <td className={r.success ? "text-green-700" : "text-red-600"}>{r.success ? `Sent${r.latencyMs !== null ? ` (${(r.latencyMs / 1000).toFixed(1)}s after detection)` : ""}` : r.error}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="text-xs text-zinc-500">None yet.</p>}
          </div>
        </div>
      )}

      {tab === "profile" && (
        <form
          className="max-w-md space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const r = await put({ profile: { name: f.get("name"), username: f.get("username") || null, class: f.get("class") || null, major: f.get("major") || null } });
            if (r.ok) toast.success("Profile saved."); else toast.error((await r.json()).message);
          }}
        >
          <div><label className="label">Name</label><input name="name" className="input" defaultValue={d.user.name} /></div>
          <div><label className="label">Username</label><input name="username" className="input" maxLength={20} defaultValue={d.profile.username ?? ""} /></div>
          <div><label className="label">Classification</label>
            <select name="class" className="input" defaultValue={d.profile.class ?? ""}>
              <option value="">Prefer not to say</option>{["Freshman", "Sophomore", "Junior", "Senior", "Graduate", "Other"].map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div><label className="label">Major</label><input name="major" className="input" defaultValue={d.profile.major ?? ""} /></div>
          <button className="btn-primary">Save profile</button>
        </form>
      )}

      {tab === "account" && (
        <div className="max-w-md space-y-4 text-sm">
          <p>Signed in as <b>{d.user.email}</b>.</p>
          <button className="btn-outline" onClick={() => signOut({ callbackUrl: "/" })}>Sign out</button>
          <div className="rounded-md border border-red-200 p-4">
            <p className="mb-2 font-semibold text-red-700">Delete account</p>
            <p className="mb-3 text-xs text-zinc-500">This permanently deletes your tracked sections, schedules and settings.</p>
            <button className="btn-danger" onClick={async () => { if (!confirm("Delete your account permanently?")) return; await fetch("/api/account", { method: "DELETE" }); signOut({ callbackUrl: "/" }); }}>Delete my account</button>
          </div>
        </div>
      )}
    </div>
  );
}
