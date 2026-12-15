// "Two-step sign-in" card of the profile page (design system pattern "bao-mat"). Turning it on: current password
// → QR code drawn by the server and the key in groups → the first 6-digit code → the 8 recovery codes, shown once
// in a dialog that only its button closes. Turning it off and making new recovery codes ask for the password too.
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Banner, Button, Card, CopyButton, Dialog, OtpInput, StatusBadge, useToast } from "../../tino-ui";
import { queryKeys, useApi } from "../../api/queries";
import { useText } from "../../i18n";
import type { TwoFactorSetupResponse } from "../../schema";
import { CurrentPasswordDialog } from "./current-password-dialog";
import { profileError } from "./profile-errors";

type Asking = "enable" | "disable" | "codes" | null;

export function TwoFactorCard({ enabled, codesLeft }: { enabled: boolean; codesLeft: number }) {
  const t = useText();
  const api = useApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState<Asking>(null);
  const [setup, setSetup] = useState<TwoFactorSetupResponse | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);

  const closeSetup = () => {
    setSetup(null);
    setCode("");
    setCodeError(null);
  };

  const refreshPage = () => queryClient.invalidateQueries({ queryKey: queryKeys.schema("profile") });

  const confirm = async (value: string) => {
    if (busy) return;
    if (value.length !== 6) {
      setCodeError(t.loginCodeMissing);
      return;
    }
    setBusy(true);
    setCodeError(null);
    try {
      const result = await api.twoFactorConfirm(value);
      setSetup(null);
      setCode("");
      setCodes(result.recovery_codes);
      toast({ tone: "ok", title: t.twoFactorEnabled });
      void refreshPage();
    } catch (err) {
      const shown = profileError(t, err);
      setCodeError(shown.fields.code ?? shown.form);
      setCode("");
    } finally {
      setBusy(false);
    }
  };

  const ask = {
    enable: {
      title: t.twoFactorEnable,
      text: t.twoFactorAskPassword,
      submitLabel: t.loginContinue,
      kind: "primary" as const,
      run: async (password: string) => {
        setSetup(await api.twoFactorSetup(password));
        setAsking(null);
      },
    },
    disable: {
      title: t.twoFactorDisable,
      text: t.twoFactorDisableText,
      submitLabel: t.twoFactorDisable,
      kind: "danger" as const,
      run: async (password: string) => {
        await api.twoFactorDisable(password);
        setAsking(null);
        toast({ tone: "ok", title: t.twoFactorDisabled });
        void refreshPage();
      },
    },
    codes: {
      title: t.twoFactorNewCodes,
      text: t.twoFactorNewCodesText,
      submitLabel: t.twoFactorNewCodes,
      kind: "primary" as const,
      run: async (password: string) => {
        const result = await api.newRecoveryCodes(password);
        setAsking(null);
        setCodes(result.recovery_codes);
      },
    },
  };
  const current = asking ? ask[asking] : null;

  return (
    <Card
      title={t.twoFactorTitle}
      actions={<StatusBadge tone={enabled ? "ok" : "off"}>{enabled ? t.twoFactorOn : t.twoFactorOff}</StatusBadge>}
    >
      <div className="flex h-full flex-col gap-4">
        <p className="max-w-[72ch] text-sm leading-relaxed text-ink-2">{t.twoFactorText}</p>
        <dl className="grid grid-cols-2 gap-3 rounded-tile bg-panel-2 px-4 py-3 text-[13px] max-sm:grid-cols-1">
          <div>
            <dt className="text-ink-3">{t.twoFactorApp}</dt>
            <dd className="mt-0.5 font-semibold text-ink">{enabled ? t.twoFactorAppLinked : t.twoFactorAppNotLinked}</dd>
          </div>
          <div>
            <dt className="text-ink-3">{t.twoFactorCodesLeft}</dt>
            <dd className="mt-0.5 font-semibold text-ink tabular-nums">{t.twoFactorCodesCount(enabled ? codesLeft : 0)}</dd>
          </div>
        </dl>
        {enabled && <p className="max-w-[72ch] text-[13px] leading-normal text-ink-3">{t.twoFactorLostPhone}</p>}
        <div className="mt-auto flex flex-wrap items-center gap-2.5 pt-1">
          {enabled ? (
            <>
              <Button kind="danger" onClick={() => setAsking("disable")}>
                {t.twoFactorDisable}
              </Button>
              <Button kind="secondary" onClick={() => setAsking("codes")}>
                {t.twoFactorNewCodes}
              </Button>
            </>
          ) : (
            <Button onClick={() => setAsking("enable")}>{t.twoFactorEnable}</Button>
          )}
        </div>
      </div>

      <CurrentPasswordDialog
        open={current !== null}
        title={current?.title ?? ""}
        text={current?.text ?? ""}
        submitLabel={current?.submitLabel ?? ""}
        kind={current?.kind}
        onSubmit={(password) => current?.run(password) ?? Promise.resolve()}
        onClose={() => setAsking(null)}
      />

      <Dialog
        open={setup !== null}
        onClose={closeSetup}
        title={t.twoFactorScanTitle}
        description={t.twoFactorScanText}
        closeOnBackdrop={false}
        footer={
          <>
            <Button kind="secondary" disabled={busy} onClick={closeSetup}>
              {t.formCancel}
            </Button>
            <Button disabled={busy} onClick={() => void confirm(code)}>
              {t.twoFactorConfirm}
            </Button>
          </>
        }
      >
        {setup && (
          <div className="flex flex-col gap-4">
            <img
              src={setup.qr_svg_data_url}
              alt={t.twoFactorQrAlt}
              width={192}
              height={192}
              className="mx-auto size-48 rounded-tile bg-white p-2"
            />
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] text-ink-3">{t.twoFactorSecretLabel}</span>
              <span className="flex items-center gap-2 rounded-tile bg-panel-2 px-3 py-2">
                <code className="min-w-0 flex-1 font-mono text-[13px] break-all text-ink">{setup.secret}</code>
                <CopyButton text={setup.secret.replace(/\s/g, "")} label={t.twoFactorSecretCopy} />
              </span>
            </div>
            {codeError && <Banner tone="bad" role="alert" title={codeError} />}
            <OtpInput
              value={code}
              invalid={codeError !== null}
              disabled={busy}
              label={t.loginCodeLabel}
              onChange={(next) => {
                setCodeError(null);
                setCode(next);
              }}
              onComplete={(completed) => void confirm(completed)}
            />
          </div>
        )}
      </Dialog>

      <Dialog
        open={codes !== null}
        onClose={() => setCodes(null)}
        title={t.recoveryTitle}
        description={t.recoveryText}
        closeOnBackdrop={false}
        footer={
          <>
            <CopyButton text={(codes ?? []).join("\n")} label={t.recoveryCopy} />
            <Button onClick={() => setCodes(null)}>{t.recoveryDone}</Button>
          </>
        }
      >
        <ul aria-label={t.recoveryListLabel} className="grid grid-cols-2 gap-2 rounded-tile bg-panel-2 p-3">
          {(codes ?? []).map((item) => (
            <li key={item} className="font-mono text-sm tracking-wide text-ink tabular-nums">
              {item}
            </li>
          ))}
        </ul>
      </Dialog>
    </Card>
  );
}
