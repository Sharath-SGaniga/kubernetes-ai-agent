"use client";

import { useState } from "react";
import { insforge } from "@/lib/insforge";

export default function LoginPage() {
  const [loading, setLoading] = useState<"github" | "google" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const signIn = async (provider: "github" | "google") => {
    setLoading(provider);
    setError(null);
    try {
      await insforge.auth.signInWithOAuth({
        provider,
        redirectTo: `${window.location.origin}/`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Authentication failed";
      setError(msg);
      setLoading(null);
    }
  };

  return (
    <main className="min-h-screen dot-bg flex items-center justify-center px-4 relative overflow-hidden">
      {/* Background glow orbs */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-40 -left-40 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl" />
        <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-violet-600/10 rounded-full blur-3xl" />
      </div>

      <div className="relative w-full max-w-sm animate-fade-up">
        {/* Logo block */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-blue-500/10 border border-blue-500/20 mb-5">
            <KubeIcon className="w-9 h-9 text-blue-400" />
          </div>
          <h1 className="text-2xl font-semibold text-white tracking-tight">
            AI Kubernetes Agent
          </h1>
          <p className="text-slate-400 text-sm mt-2">
            Sign in to investigate your clusters
          </p>
        </div>

        {/* Card */}
        <div className="glass rounded-2xl p-6 space-y-3">
          <OAuthButton
            provider="github"
            loading={loading}
            onClick={() => signIn("github")}
          >
            <GithubIcon />
            Continue with GitHub
          </OAuthButton>

          <OAuthButton
            provider="google"
            loading={loading}
            onClick={() => signIn("google")}
          >
            <GoogleIcon />
            Continue with Google
          </OAuthButton>
        </div>

        {error && (
          <div className="mt-4 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/20 text-center">
            <p className="text-sm text-red-400">{error}</p>
          </div>
        )}

        <p className="text-center text-xs text-slate-600 mt-8">
          Kubernetes investigation powered by AI
        </p>
      </div>
    </main>
  );
}

function OAuthButton({
  provider,
  loading,
  onClick,
  children,
}: {
  provider: "github" | "google";
  loading: "github" | "google" | null;
  onClick: () => void;
  children: React.ReactNode;
}) {
  const isLoading = loading === provider;
  const isDisabled = loading !== null;

  return (
    <button
      onClick={onClick}
      disabled={isDisabled}
      className={`
        w-full flex items-center justify-center gap-3 py-3 px-5 rounded-xl
        text-sm font-medium transition-all duration-200
        border border-white/[0.08]
        ${isDisabled
          ? "opacity-50 cursor-not-allowed bg-white/[0.03]"
          : "bg-white/[0.04] hover:bg-white/[0.08] hover:border-white/[0.15] active:scale-[0.98]"
        }
      `}
    >
      {isLoading ? (
        <>
          <div className="w-4 h-4 rounded-full border-2 border-slate-500 border-t-white animate-spin-step" />
          <span className="text-slate-400">Redirecting…</span>
        </>
      ) : (
        <>{children}</>
      )}
    </button>
  );
}

function KubeIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <path
        d="M12 2L3 7v10l9 5 9-5V7L12 2z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M12 2v20M3 7l9 5 9-5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function GithubIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden>
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden>
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}
