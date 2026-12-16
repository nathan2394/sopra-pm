import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner, CheckCircle } from "@phosphor-icons/react";
import NexoraLogo from "@/components/NexoraLogo";
import { registerExternal } from "@/lib/api";
import { TELEGRAM_BOT_URL } from "@/lib/constants";

const labelCls = "text-xs font-mono uppercase tracking-widest text-slate-500";

export default function ExternalRegister() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!name.trim() || !email.trim() || !password) {
      setError("Nama, email, dan password wajib diisi.");
      return;
    }
    if (password.length < 8 || password.length > 72) {
      setError("Password minimal 8 dan maksimal 72 karakter.");
      return;
    }
    if (password !== confirm) {
      setError("Konfirmasi password tidak sama.");
      return;
    }
    setSubmitting(true);
    try {
      await registerExternal({
        name: name.trim(),
        email: email.trim(),
        password,
      });
      setDone(true);
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setError(
        typeof detail === "string" ? detail : "Pendaftaran gagal. Coba lagi.",
      );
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
            Laporkan temuan, pantau penanganannya.
          </h1>
          <p className="mt-4 hidden max-w-md text-sm leading-6 text-blue-100 lg:block">
            Daftar sebagai pelapor eksternal untuk melihat status temuan dan
            menerima kabar lewat Telegram.
          </p>
        </div>
      </section>

      <section className="flex flex-1 items-center justify-center px-4 py-10 lg:py-16">
        <div className="w-full max-w-sm">
          {done ? (
            <div
              className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
              data-testid="register-done"
            >
              <CheckCircle size={36} weight="fill" className="text-green-600" />
              <div className="text-xl font-bold text-slate-900">
                Akun berhasil dibuat
              </div>
              <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-600">
                <li>
                  Buka bot Telegram, lalu kirim email{" "}
                  <b className="break-all text-slate-900">{email.trim()}</b>{" "}
                  untuk menautkan akun.
                </li>
                <li>
                  Tunggu Super Admin atau PM memilihkan proyek yang bisa Anda
                  akses.
                </li>
              </ol>
              <a
                href={TELEGRAM_BOT_URL}
                target="_blank"
                rel="noreferrer"
                className="block rounded-lg bg-blue-600 px-4 py-2.5 text-center text-sm font-medium text-white hover:bg-blue-700"
                data-testid="register-open-bot"
              > 
                Buka bot Telegram
              </a>
              <Link
                to="/login"
                className="block text-center text-sm text-blue-600 hover:underline"
              >
                Masuk ke web
              </Link>
            </div>
          ) : (
            <>
              <div className="mb-6">
                <div className="text-2xl font-bold tracking-tight text-slate-900">
                  Daftar akun eksternal
                </div>
                <p className="mt-1 text-sm text-slate-500">
                  Untuk pelapor di luar tim internal.
                </p>
              </div>
              <form
                onSubmit={handleSubmit}
                className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
                data-testid="register-form"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="name" className={labelCls}>
                    Nama
                  </Label>
                  <Input
                    id="name"
                    autoComplete="name"
                    autoFocus
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="rounded-lg"
                    data-testid="register-name"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="email" className={labelCls}>
                    Email
                  </Label>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="rounded-lg"
                    data-testid="register-email"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="password" className={labelCls}>
                    Password
                  </Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimal 8 karakter"
                    className="rounded-lg"
                    data-testid="register-password"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="confirm" className={labelCls}>
                    Konfirmasi password
                  </Label>
                  <Input
                    id="confirm"
                    type="password"
                    autoComplete="new-password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    className="rounded-lg"
                    data-testid="register-confirm"
                  />
                </div>

                {error && (
                  <div
                    className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600"
                    data-testid="register-error"
                  >
                    {error}
                  </div>
                )}

                <Button
                  type="submit"
                  disabled={submitting}
                  className="h-11 w-full rounded-lg bg-blue-600 hover:bg-blue-700"
                  data-testid="register-submit"
                >
                  {submitting ? (
                    <>
                      <Spinner size={16} className="animate-spin mr-2" />
                      Mendaftar…
                    </>
                  ) : (
                    "Daftar"
                  )}
                </Button>
              </form>

              <p className="mt-6 text-center text-xs text-slate-400">
                Sudah punya akun?{" "}
                <Link to="/login" className="text-blue-600 hover:underline">
                  Masuk
                </Link>
              </p>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
