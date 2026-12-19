import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MailPilot — Local Multi-Account Outreach Automation",
  description:
    "Send personalized partnership & marketing emails with CC/BCC, Gmail & GoDaddy cPanel SMTP rotation, and built-in pacing.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
