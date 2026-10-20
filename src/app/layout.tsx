import { SerwistProvider } from "@serwist/next/react";
import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import type { ReactNode } from "react";
import { AppBootstrap } from "@/components/layout/AppBootstrap";
import { AppShell } from "@/components/layout/AppShell";
import { ThemeProvider } from "@/components/layout/ThemeProvider";
import { ToastProvider } from "@/components/ui/Toast";
import "@/styles/globals.css";

/**
 * §11: Inter for UI, JetBrains Mono with tabular figures for every number.
 * `next/font` self-hosts both, so the PWA needs no network at runtime.
 */
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  display: "swap",
});

// §2: bold geometric display font for big metrics, stat tiles and the timer.
const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  display: "swap",
});

export const metadata: Metadata = {
  applicationName: "PeakHealth",
  title: { default: "PeakHealth", template: "%s · PeakHealth" },
  description:
    "A local-first workout tracker for progressive overload: plan, log, review and analyze.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "PeakHealth",
  },
  formatDetection: { telephone: false },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Draw under the notch and rely on env(safe-area-inset-*) instead (§6).
  viewportFit: "cover",
  themeColor: "#070D1A",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // D-7: prerendered dark/indigo so a cold load never flashes a light frame.
    // ThemeProvider re-applies the stored preference before the first paint.
    <html
      lang="en"
      data-mode="dark"
      data-accent="indigo"
      className={`${inter.variable} ${jetbrainsMono.variable} ${spaceGrotesk.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-dvh bg-bg text-fg antialiased">
        <AppBootstrap>
          <ThemeProvider>
            <ToastProvider>
              <SerwistProvider
                swUrl="/sw.js"
                // There is no service worker in `next dev`; it is only built by
                // `serwist build` as part of `npm run build`.
                disable={process.env.NODE_ENV === "development"}
              >
                <AppShell>{children}</AppShell>
              </SerwistProvider>
            </ToastProvider>
          </ThemeProvider>
        </AppBootstrap>
      </body>
    </html>
  );
}

