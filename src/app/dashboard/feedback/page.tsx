"use client";
import { useState } from "react";
import { toast } from "sonner";

export default function Feedback() {
  const [busy, setBusy] = useState(false);
  return (
    <div className="max-w-lg">
      <h3 className="mb-1 text-xl font-bold">Feedback</h3>
      <p className="mb-6 text-sm text-zinc-500">Found a bug or want a feature? Let us know.</p>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form);
          setBusy(true);
          const r = await fetch("/api/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(f)) });
          setBusy(false);
          if (r.ok) { toast.success("Thanks for the feedback!"); form.reset(); } else toast.error((await r.json()).message);
        }}
      >
        <div><label className="label">Title</label><input name="title" className="input" maxLength={100} required /></div>
        <div><label className="label">Priority</label><select name="priority" className="input" defaultValue="Medium"><option>Low</option><option>Medium</option><option>High</option></select></div>
        <div><label className="label">Details</label><textarea name="body" className="input min-h-32" maxLength={2000} required /></div>
        <button className="btn-primary" disabled={busy}>Submit</button>
      </form>
    </div>
  );
}
