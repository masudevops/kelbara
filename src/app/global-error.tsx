"use client";

/// Last-resort boundary for errors in the root layout itself. Renders its
/// own document, so it can't rely on globals.css or the theme script —
/// inline styles only, following the OS color scheme.
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
          colorScheme: "light dark",
        }}
      >
        <title>Something went wrong · Kelbara</title>
        <div style={{ maxWidth: 420, padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 18, fontWeight: 600, margin: 0 }}>Something went wrong</h1>
          <p style={{ fontSize: 14, opacity: 0.75, margin: "8px 0 20px" }}>
            Kelbara hit an unexpected error. Try again in a moment.
          </p>
          <button
            onClick={() => retry()}
            style={{
              background: "#1D5C8A",
              color: "white",
              border: 0,
              borderRadius: 6,
              padding: "8px 14px",
              fontSize: 14,
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
