import type { Metadata } from "next";
import { AppFlagsmithProvider } from "@/components/app-flagsmith-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "OnboardIQ",
  description: "Explore two onboarding experiences in Launchboard, a workspace for planning and coordinating product launches.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        <AppFlagsmithProvider>{children}</AppFlagsmithProvider>
      </body>
    </html>
  );
}
