import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Component, StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./theme.css";

const queryClient = new QueryClient();

/* Penangkap error render (ditambahkan di v1.1.1): bila suatu saat ada error
   saat me-render, yang tampil adalah pesan yang jelas + tombol muat ulang,
   BUKAN layar putih kosong — supaya penyebabnya gampang dilaporkan. */
class ErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error("PesenAja render error:", error);
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: "4rem 1.5rem", textAlign: "center", fontFamily: "system-ui, sans-serif" }}>
          <p style={{ fontSize: "2.5rem" }} aria-hidden>
            ⚠️
          </p>
          <h1 style={{ fontSize: "1.25rem", fontWeight: 800 }}>Terjadi kesalahan saat menampilkan PesenAja</h1>
          <p style={{ marginTop: "0.5rem", color: "#57534e", fontSize: "0.875rem" }}>
            {this.state.error.message}
          </p>
          <button
            onClick={() => window.location.reload()}
            style={{
              marginTop: "1rem",
              borderRadius: "0.75rem",
              background: "#166534",
              color: "#fff",
              padding: "0.5rem 1rem",
              fontWeight: 700,
            }}
          >
            Muat Ulang Halaman
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("missing #root element");

createRoot(rootEl).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </QueryClientProvider>
  </StrictMode>,
);
