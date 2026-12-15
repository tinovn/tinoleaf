---
title: Notifications
navTitle: Overview
sectionTitle: Notifications
description: Distinguish transient action toasts from the persistent notification center (Topbar bell and Drawer), with Panel setup, migration table creation, NewPanelNotification sending, and internal href rules in Go.
order: 88
---

Tinoleaf separates two notification channels so background events never interrupt active work: **transient notifications (`Notification` → `Toast`)** for immediate feedback after saves, deletes, or actions, and the **persistent notification center (`DatabaseNotifications` → Topbar bell + `Drawer`)** stored in the database per panel and per user.

## Transient toasts vs. persistent inbox {#toast-vs-inbox}

| Dimension | Transient notification (`Notification` → `Toast`) | Persistent inbox (`DatabaseNotifications` → bell + `Drawer`) |
| --- | --- | --- |
| Availability | Built into every panel for CRUD writes and custom actions | Opt-in per panel via `.DatabaseNotifications()` |
| Storage | Not persisted; returned inline in `ActionResult.notification` | Stored in `tinoleaf_notifications` scoped by `(panel_id, recipient_id)` |
| Presentation | Bottom-right `Toast` (auto-hides after 5 seconds; `danger` stays until dismissed) | `Topbar` bell button with unread count badge and right-hand `Drawer` |
| Survives reloads | No | Yes, synced across reloads and devices |
| Typical use | Immediate confirmation for the button the user just clicked | Asynchronous events such as paid orders, background jobs, or low-stock alerts |

For immediate feedback from a custom action, return an `ActionOutcome` using one of the four status helpers (`ActionSuccess`, `ActionWarning`, `ActionDanger`, `ActionInfo`):

```go check="ActionSuccess,WithBody"
return tinoleaf.ActionSuccess("Order confirmed").
	WithBody("The order moved to Shipping."), nil
```

:::preview toast

## Enable the notification center on `Panel` {#enable-on-panel}

Panels keep the notification center disabled by default: `Page.notifications` is omitted, no bell button renders on the `Topbar`, and all three `/_notifications` endpoints return `404`. Enable it on `*Panel[U]`:

| `*Panel[U]` method | Default | Purpose |
| --- | --- | --- |
| `tinoleaf.NewPanel[User]("admin").DatabaseNotifications()` | Disabled | Enables the persistent inbox for the panel, emits `Page.notifications` (`unread_count`) on every `_schema` response, and exposes the `/_notifications` endpoints |
| `.NotificationsPollSeconds(60)` | No polling | Optional browser refresh interval between `30` and `300` seconds; active only while `document.visibilityState === "visible"` |

> [!NOTE]
> Even without `.NotificationsPollSeconds(..)`, the unread badge refreshes on every navigation (`_schema`), whenever the user opens the drawer, and after every mark-read request, without running a background timer.

## Create the notifications table via migration {#create-table-migration}

When `.DatabaseNotifications()` is enabled, register a standard application migration that calls `tinoleaf.CreateNotificationsTable(ctx)`:

1. Add `{Name: "2026_12_17_000001_create_tinoleaf_notifications_table", Run: func(ctx context.Context) error { return tinoleaf.CreateNotificationsTable(ctx) }}` to your application's migration list.
2. Run `go run . migrate` just like any other application migration.

Panels that do not call `.DatabaseNotifications()` do not need this table or migration.

## Send notifications to the inbox {#send-notifications}

Construct a notification with `tinoleaf.NewPanelNotification` using one of the four `schema.NotificationStatus` constants (`schema.NotificationSuccess`, `schema.NotificationWarning`, `schema.NotificationDanger`, `schema.NotificationInfo`) and call `.Send(...)`:

- Full example: `tinoleaf.NewPanelNotification(schema.NotificationSuccess, "Order 10467 paid").Body("Customer Bui Bao, 190,000 VND").Href("/admin/orders/10467/edit").Send(ctx, "admin", user)`

| Part | Required | Description |
| --- | --- | --- |
| `tinoleaf.NewPanelNotification(status, title)` | Yes | Builds a notification with `schema.NotificationSuccess`, `NotificationWarning`, `NotificationDanger`, or `NotificationInfo` |
| `.Body("...")` | Optional | Secondary description shown below the title inside the drawer |
| `.Href("/admin/...")` | Optional | Internal path opened when the user clicks the notification item |
| `.Send(ctx, "admin", user)` | Yes | Persists the notification scoped to panel `"admin"` and `user`; returns an `error` if `href` fails validation |

## Internal path rules for `href` {#href-rules}

Both server and renderer enforce strict internal-only navigation to prevent open redirects:

- **Single leading slash only:** `href` must start with `/` (such as `"/admin/orders/10467/edit"`).
- **External and protocol-relative URLs rejected:** values starting with `"http://"`, `"https://"`, `"//"`, `"javascript:"`, or containing `\` cause `.Send(..)` to return an `error`.
- **Independent renderer guard:** clicking an item with a valid internal `href` (starting with `/` and not `//`) marks it read, closes the `Drawer`, and navigates within the SPA. Items without an `href` or with an invalid `href` only mark the notification read and skip navigation.

## `Topbar`, `Drawer`, and HTTP contract {#ui-and-http-contract}

The shared embedded React renderer draws the inbox using standard Tino Design System v2 components without unsolicited popups:

- **Topbar bell:** an `IconButton` labeled `"Notifications"` with the two-tone `bell` `DuoIcon`; the badge renders only when `unread_count > 0` and stays synced across list, single mark-read, and mark-all-read responses.
- **Inbox `Drawer`:** includes a `Segmented` filter (`All` / `Unread`), a small ghost `Mark all as read` button (enabled only while unread items remain), and `Escape` handling that closes the drawer and returns focus to the bell button.
- **All four states:** a 3-row `Skeleton` on initial load, `EmptyState` (`"No notifications yet"` / `"No unread notifications"`), `ErrorState` with a `Try again` button, and the item list with a `StatusDot` per `status`, a `bg-brand` dot and bold title for unread items (`text-ink-2` when read), and timestamps formatted in `panel.timezone`.
- **Visibility-aware polling:** when `poll_seconds` is configured, background polling runs only while `document.visibilityState === "visible"`, pauses when the tab is hidden, and resumes when it becomes visible again.

| Method & URI | Authorization & isolation | Query / body | Success | Errors |
| --- | --- | --- | --- | --- |
| `GET {path}/_notifications` | Panel (`Access` + `LoginGuard`), strictly scoped to `(panel_id, user_id)` | `unread_only=true\|false` | `200 NotificationsListResponse` | `401`, `403`, `404`, `422` |
| `POST {path}/_notifications/{id}/read` | Panel + CSRF + `_me` check + `(panel_id, user_id)` ownership | `{}` | `200 NotificationsUnreadCount` | `401`, `403`, `404` |
| `POST {path}/_notifications/read-all` | Panel + CSRF + `_me` check | `{}` | `200 NotificationsUnreadCount` (`{"unread_count":0}`) | `401`, `403`, `404` |

```json
{
  "unread_count": 1,
  "items": [
    {
      "id": "019b2a10-0001-7000-8000-000000000001",
      "status": "success",
      "title": "Order 10467 paid",
      "body": "Customer Bui Bao, 190,000 VND",
      "href": "/admin/orders/10467/edit",
      "read": false,
      "created_at": "2026-12-16T08:15:00+07:00"
    }
  ]
}
```

:::cards
- actions/custom-actions | Custom actions | Return transient `ActionOutcome` toasts after running an action.
- panels | Panels | Review all `NewPanel` configuration methods including `Timezone`.
- reference/http-contract | Schema v1 and HTTP contract | CSRF rules, `_me` session checks, and JSON conventions for schema v1.
:::
