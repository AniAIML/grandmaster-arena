import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ThemeProvider } from "@/context/ThemeContext";
import { AuthProvider } from "@/context/AuthContext";
import Navbar from "@/components/Navbar";

export const metadata: Metadata = {
  title: "GRANDMASTER ARENA — World-Class Royal Chess & AI Coach",
  description:
    "Play live rated multiplayer, private friend rooms, offline pass-and-play, Stockfish 16 computer levels, interactive beginner academy, tactical puzzles, Swiss/Knockout tournaments, and AWS Bedrock AI Grandmaster coaching.",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  themeColor: "#3b1d09",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className="antialiased selection:bg-amber-500/30 selection:text-amber-200">
        <ThemeProvider>
          <AuthProvider>
            <div className="min-h-[100dvh] flex flex-col">
              <Navbar />
              <main className="flex-1 w-full max-w-[1600px] mx-auto px-2.5 sm:px-5 py-2.5 sm:py-4 flex flex-col">
                {children}
              </main>
            </div>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
