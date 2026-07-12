"use client";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="antialiased">
        <div className="min-h-screen admin-bg flex items-center justify-center px-4">
          <div className="text-center max-w-sm">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-solstice-gold/20 border border-solstice-gold/40 mb-4">
              <span className="text-2xl">🚣</span>
            </div>
            <h1 className="text-white text-2xl font-bold mb-2">Something went wrong</h1>
            <p className="text-forest-300 text-sm mb-6">
              An unexpected error occurred. Please try again.
            </p>
            <button
              onClick={reset}
              className="px-5 py-2.5 bg-solstice-gold text-forest-950 font-bold rounded-lg hover:bg-solstice-gold-light transition-colors"
            >
              Try again
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
