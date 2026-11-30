import type { Metadata } from "next";
import "./globals.css";
import Providers from "./providers";

export const metadata: Metadata = {
  title: "Course Tracker | Texas A&M seat alerts",
  description: "Track courses at Texas A&M University and get emailed the moment a seat opens. Plan experimental schedules around the sections you want.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
