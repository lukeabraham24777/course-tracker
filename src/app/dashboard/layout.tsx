import { redirect } from "next/navigation";
import { getUserId } from "@/lib/auth";
import Sidebar from "@/components/sidebar";
import { DashboardProvider } from "@/components/dashboard-context";

export default async function Layout({ children }: { children: React.ReactNode }) {
  if (!(await getUserId())) redirect("/login");
  return (
    <DashboardProvider>
      <div className="flex min-h-screen w-full">
        <Sidebar />
        <main className="flex min-w-0 flex-1 flex-col bg-zinc-100 p-3 pt-14 md:p-6">
          <div className="h-full w-full rounded-lg bg-white p-5 shadow-sm md:p-8">{children}</div>
        </main>
      </div>
    </DashboardProvider>
  );
}
