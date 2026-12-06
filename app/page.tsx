import Link from "next/link";

// C01: neutral public home page (PRD §6.2). Reveals no app name, trip data or admin paths beyond /login.
export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center">
      <p className="text-lg">This is a private site.</p>
      <Link href="/login" className="text-sm underline opacity-60 hover:opacity-100">
        Planner sign-in
      </Link>
    </main>
  );
}
