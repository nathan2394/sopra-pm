import { useState } from "react";
import { useNavigate, useLocation, Navigate, Link } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@phosphor-icons/react";
import NexoraLogo from "@/components/NexoraLogo";
import {
  clearExternalToken,
  externalLogin,
  getExternalToken,
} from "@/lib/externalApi";

export default function Login() {
  const { login, isAuthenticated, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (getExternalToken()) return <Navigate to="/portal" replace />;

  if (!authLoading && isAuthenticated) {
    const to = location.state?.from?.pathname || "/";
    return <Navigate to={to} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!email || !password) {
      setError("Enter your email and password.");
      return;
    }
    setSubmitting(true);
    try {
      try {
        await login(email.trim(), password);
        clearExternalToken();
        toast.success("Welcome back");
        navigate(location.state?.from?.pathname || "/", { replace: true });
      } catch (err) {
        if (err?.response?.status !== 401) throw err;
        // Bukan akun internal: coba sebagai user eksternal.
        await externalLogin(email.trim(), password);
        toast.success("Welcome back");
        navigate("/portal", { replace: true });
      }
    } catch (err) {
      const msg =
        err?.response?.status === 401
          ? "Invalid email or password."
          : "Login failed. Please try again.";
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      <section className="relative flex min-h-56 items-center overflow-hidden bg-gradient-to-br from-blue-700 via-blue-600 to-blue-800 px-7 py-10 text-white lg:min-h-screen lg:w-1/2 lg:px-16">
        <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full border border-white/15" />
        <div className="absolute -bottom-28 -left-16 h-80 w-80 rounded-full bg-white/5" />
        <div className="relative z-10 max-w-lg">
          <NexoraLogo inverse />
          <h1 className="mt-8 hidden text-4xl font-bold leading-tight tracking-tight lg:block">
            One clear view of delivery, ownership, and progress.
          </h1>
          <p className="mt-4 hidden max-w-md text-sm leading-6 text-blue-100 lg:block">
            Plan every sprint, coordinate daily work, and keep management
            reporting connected to the work underneath it.
          </p>
          <div className="mt-8 hidden grid-cols-3 gap-3 lg:grid">
            {["Plan", "Deliver", "Report"].map((item) => (
              <div
                key={item}
                className="rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-sm font-medium backdrop-blur-sm"
              >
                {item}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="flex flex-1 items-center justify-center px-4 py-10 lg:py-16">
        <div className="w-full max-w-sm">
          <div className="mb-6">
            <div className="text-2xl font-bold tracking-tight text-slate-900">
              Sign in
            </div>
            <p className="mt-1 text-sm text-slate-500">
              Use your Nexora Devops account to continue.
            </p>
          </div>
          <form
            onSubmit={handleSubmit}
            className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
            data-testid="login-form"
          >
            <div className="space-y-1.5">
              <Label
                htmlFor="email"
                className="text-xs font-mono uppercase tracking-widest text-slate-500"
              >
                Email
              </Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@sopra.com"
                className="rounded-lg"
                data-testid="login-email"
              />
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="password"
                className="text-xs font-mono uppercase tracking-widest text-slate-500"
              >
                Password
              </Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="rounded-lg"
                data-testid="login-password"
              />
            </div>

            {error && (
              <div
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600"
                data-testid="login-error"
              >
                {error}
              </div>
            )}

            <Button
              type="submit"
              disabled={submitting}
              className="h-11 w-full rounded-lg bg-blue-600 hover:bg-blue-700"
              data-testid="login-submit"
            >
              {submitting ? (
                <>
                  <Spinner size={16} className="animate-spin mr-2" />
                  Signing in…
                </>
              ) : (
                "Sign in"
              )}
            </Button>
          </form>

          {/* <p className="mt-6 text-center text-xs text-slate-500">
            Pelapor eksternal?{" "}
            <Link to="/register" className="text-blue-600 hover:underline">
              Daftar di sini
            </Link>
          </p> */}

          <p className="mt-2 text-center text-xs text-slate-400">
            Accounts are provisioned by an admin. Contact your PM lead if you
            don't have credentials.
          </p>
        </div>
      </section>
    </div>
  );
}
