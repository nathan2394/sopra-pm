import { useState } from "react";
import { toast } from "sonner";
import { registerExternal } from "@/lib/api";
import { TELEGRAM_BOT_URL } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const EMPTY = { name: "", email: "", password: "" };
const FIELDS = [
  ["name", "Name", { maxLength: 120, autoComplete: "off" }],
  ["email", "Email", { type: "email", maxLength: 200, autoComplete: "off" }],
  [
    "password",
    "Password (min. 8 characters)",
    { type: "password", minLength: 8, autoComplete: "new-password" },
  ],
];

/** Admin membuat akun pelapor eksternal lewat endpoint register yang sudah ada. */
export default function AddReporterDialog({ open, onOpenChange, onCreated }) {
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(null);

  const close = () => {
    setForm(EMPTY);
    setCreated(null);
    onOpenChange(false);
  };

  // Menutup layar sukses dengan cara apa pun tetap memuat ulang daftar.
  const finish = async (chooseProjects) => {
    const user = created;
    close();
    await onCreated(user, chooseProjects);
  };

  const copyInvite = async () => {
    // Password sengaja tidak ikut disalin.
    const text = `Open ${TELEGRAM_BOT_URL} and send your email (${created.email}) to link your account.`;
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Invite copied");
    } catch {
      toast.error("Couldn't copy. Copy the link manually.");
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      // Token di balasan milik akun baru, sengaja tidak dipakai.
      const { user } = await registerExternal(form);
      toast.success(`${user.name} added`);
      setForm(EMPTY);
      setCreated(user);
    } catch (e) {
      const detail = e?.response?.data?.detail;
      toast.error(
        typeof detail === "string" ? detail : "Couldn't create the account.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) =>
        !next && !busy && (created ? finish(false) : close())
      }
    >
      <DialogContent className="sm:max-w-md">
        {created ? (
          <>
            <DialogHeader>
              <DialogTitle>Account created</DialogTitle>
              <DialogDescription>
                Ask {created.name} to open the bot and send{" "}
                <b className="break-all text-slate-900">{created.email}</b>.
              </DialogDescription>
            </DialogHeader>
            <a
              href={TELEGRAM_BOT_URL}
              target="_blank"
              rel="noreferrer"
              className="break-all rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-blue-700 hover:underline"
            >
              {TELEGRAM_BOT_URL}
            </a>
            <DialogFooter>
              <Button variant="outline" onClick={copyInvite}>
                Copy invite
              </Button>
              <Button onClick={() => finish(true)}>Choose projects</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Add external reporter</DialogTitle>
              <DialogDescription>
                The email is what they send to the Telegram bot. Choose their
                projects after saving.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={submit} className="space-y-3">
              {FIELDS.map(([key, label, props]) => (
                <div key={key} className="space-y-1.5">
                  <Label htmlFor={`reporter-${key}`}>{label}</Label>
                  <Input
                    id={`reporter-${key}`}
                    required
                    value={form[key]}
                    onChange={(e) =>
                      setForm((current) => ({ ...current, [key]: e.target.value }))
                    }
                    {...props}
                  />
                </div>
              ))}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={close}
                  disabled={busy}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy ? "Saving…" : "Create account"}
                </Button>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
