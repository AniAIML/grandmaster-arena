import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/context/ThemeContext";
import { AuthProvider } from "@/context/AuthContext";
import Navbar from "@/components/Navbar";

export const metadata: Metadata = {
  title: "GRANDMASTER ARENA — Royal Chess Platform & AI Coach",
  description:
    "Play live rated multiplayer, private friend rooms, offline pass-and-play, Stockfish 16 computer levels, tactical puzzles, Swiss/Knockout tournaments, and AI-powered Grandmaster coaching.",
  manifest: "/manifest.json",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className="antialiased selection:bg-amber-500/30 selection:text-amber-200">
        <ThemeProvider>
          <AuthProvider>
            <div className="min-h-screen flex flex-col">
              <Navbar />
              <main className="flex-1 w-full max-w-[1600px] mx-auto px-3 sm:px-6 py-4">{children}</main>
              <footer className="border-t border-amber-500/15 py-5 text-center text-xs text-slate-500">
                GRANDMASTER ARENA · Server-Authoritative Chess · Stockfish 16 NNUE · Glicko-2 Ratings · AI Coach
              </footer>
            </div>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
