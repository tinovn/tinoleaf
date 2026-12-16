// "Signed-in sessions" table of the profile page (design system pattern "bao-mat"), full width. The server never
// sends session ids, so there is no per-session sign-out: one button signs out every other session.
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button, DataTable, StatusBadge, Tag, useToast, type Column } from "../../tino-ui";
import { queryKeys, useApi } from "../../api/queries";
import { formatDateTime } from "../../format";
import { useLocale, useText } from "../../i18n";
import type { SessionItem } from "../../schema";
import { CurrentPasswordDialog } from "./current-password-dialog";

export function SessionsTable({ timezone }: { timezone: string }) {
  const t = useText();
  const locale = useLocale();
  const api = useApi();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const sessions = useQuery({ queryKey: queryKeys.sessions(), queryFn: ({ signal }) => api.sessions(signal) });
  const rows = sessions.data?.sessions ?? [];

  const columns: Column<SessionItem>[] = [
    {
      key: "device",
      header: t.sessionsDevice,
      grow: true,
      cell: (r) => (
        <span className="inline-flex flex-wrap items-center gap-2">
          <span>{r.device}</span>
          {r.current && <Tag>{t.sessionCurrentTag}</Tag>}
        </span>
      ),
    },
    {
      key: "ip",
      header: t.sessionsIp,
      width: "160px",
      mono: true,
      cell: (r) => <span className="text-[13px] text-ink-2">{r.ip ?? ""}</span>,
    },
    {
      key: "last_active_at",
      header: t.sessionsLastActive,
      width: "190px",
      cell: (r) => (
        <span className="text-[13px] text-ink-2 tabular-nums">{formatDateTime(r.last_active_at, locale, timezone)}</span>
      ),
    },
    {
      key: "status",
      header: t.sessionsStatus,
      width: "150px",
      cardLabel: false,
      cell: (r) => (
        <StatusBadge tone={r.current ? "ok" : "info"}>{r.current ? t.sessionCurrent : t.sessionActive}</StatusBadge>
      ),
    },
  ];

  return (
    <>
      <DataTable
        caption={t.sessionsCaption}
        title={t.sessionsTitle}
        sub={t.sessionsSub}
        actions={
          <Button kind="secondary" size="sm" onClick={() => setAsking(true)} disabled={rows.length <= 1}>
            {t.sessionsRevokeOthers}
          </Button>
        }
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        mode="client"
        mobile="cards"
        noun={t.sessionsNoun}
        loading={sessions.isPending}
        error={sessions.isError ? t.sessionsLoadFailed : undefined}
      />
      <CurrentPasswordDialog
        open={asking}
        title={t.sessionsRevokeOthers}
        text={t.sessionsRevokeText}
        submitLabel={t.sessionsRevokeOthers}
        kind="danger"
        onSubmit={async (password) => {
          await api.revokeOtherSessions(password);
          setAsking(false);
          toast({ tone: "ok", title: t.sessionsRevoked });
          await sessions.refetch();
        }}
        onClose={() => setAsking(false)}
      />
    </>
  );
}
