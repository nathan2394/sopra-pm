import { useState } from "react";
import { useNavigate, useLocation, Navigate } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Eye, EyeSlash, SignIn, Spinner } from "@phosphor-icons/react";
import NexoraLogo, { APP_VERSION } from "@/components/NexoraLogo";
import loginBg from "@/assets/login-bg.jpg";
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
  const [showPassword, setShowPassword] = useState(false);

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
    <div className="flex min-h-screen bg-white">
      {/* Kiri: foto dengan lapisan biru. Disembunyikan di HP. */}
      <section
        className="relative hidden w-1/2 overflow-hidden bg-cover bg-center lg:block"
        style={{ backgroundImage: `url(${loginBg})` }}
      >
        <div className="absolute inset-0 bg-blue-600/80" />
        <div className="relative z-10 flex h-full flex-col justify-center px-14 text-white">
          <h1 className="max-w-lg text-4xl font-bold leading-tight tracking-tight">
            One clear view of delivery, ownership, and progress.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/90">
            Plan every sprint, coordinate daily work, and keep management
            reporting connected to the work underneath it.
          </p>
        </div>
        <p className="absolute bottom-6 left-14 z-10 text-sm text-white/90">
          Powered by SOPRA · Copyright {new Date().getFullYear()}
        </p>
      </section>

      {/* Kanan: form */}
      <section className="flex flex-1 items-center justify-center px-6 py-10">
        <div className="w-full max-w-md">
          <NexoraLogo version={false} className="flex flex-col items-center" />
          <h2 className="mt-10 text-center text-2xl font-bold text-slate-900">
            Sign in to Nexora Devops
          </h2>
          <p className="mt-2 text-center text-sm text-slate-500">
            Sign in to access your data
          </p>

          <form
            onSubmit={handleSubmit}
            className="mt-10 space-y-5"
            data-testid="login-form"
          >
            <div className="space-y-2">
              <Label htmlFor="email" className="font-semibold text-slate-900">
                Email
              </Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your email"
                className="h-11 rounded-md bg-slate-50"
                data-testid="login-email"
              />
            </div>

            <div className="space-y-2">
              <Label
                htmlFor="password"
                className="font-semibold text-slate-900"
              >
                Password
              </Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="h-11 rounded-md bg-slate-50 pr-11"
                  data-testid="login-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-500 hover:text-slate-700"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeSlash size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {error && (
              <div
                className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600"
                data-testid="login-error"
              >
                {error}
              </div>
            )}

            <Button
              type="submit"
              disabled={submitting}
              className="h-11 w-full rounded-md bg-blue-600 hover:bg-blue-700"
              data-testid="login-submit"
            >
              {submitting ? (
                <>
                  <Spinner size={16} className="mr-2 animate-spin" />
                  Signing in…
                </>
              ) : (
                <>
                  <SignIn size={16} className="mr-2" />
                  Login
                </>
              )}
            </Button>
          </form>

          <p className="mt-8 text-center text-sm text-slate-500">
            Version {APP_VERSION}
          </p>
        </div>
      </section>
    </div>
  );
}
