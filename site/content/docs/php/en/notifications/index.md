---
title: Notifications
navTitle: Overview
sectionTitle: Notifications
description: Contrast instant Toast notifications (ActionOutcome) with the persistent database notification center (PanelNotification, TinoleafMigrations, Topbar bell and Drawer) in PHP.
order: 88
---

Tinoleaf separates two notification channels: **instant toasts (`ActionOutcome` → `Toast`)** for immediate feedback after saves, deletes, or actions, and the **persistent notification inbox (`databaseNotifications()` → bell + `Drawer`)** stored in `tinoleaf_notifications` per `(panel_id, recipient_id)`.

## Instant toasts vs persistent inbox {#comparison}

| Aspect | Instant toast (`ActionOutcome` → `Toast`) | Persistent inbox (`databaseNotifications()` → bell + `Drawer`) |
| --- | --- | --- |
| Availability | Always enabled on saves, deletes, and custom actions | Opt-in per panel via `->databaseNotifications()` |
| Storage | None; returned inline in `ActionResult.notification` | Stored in `tinoleaf_notifications` scoped by `(panel_id, recipient_id)` |
| UI | Bottom-right `Toast` (auto-dismisses in 5 s; `danger` stays until closed) | Top bar bell button with unread badge and right-hand `Drawer` |
| Survives reload | No | Yes, synced across reloads and devices |

For instant toasts from custom actions, return `ActionOutcome` with one of four statuses (`success`, `warning`, `danger`, `info`):

```php check="ActionOutcome"
return ActionOutcome::success('Order confirmed')
    ->withBody('Status updated to Shipping.');
```

:::preview toast

## Enable the notification center on `Panel` {#enable-panel}

By default a panel omits `Page.notifications` and the three `/_notifications` endpoints return `404`. Enable it on `Panel`:

```php file="app/Providers/AdminPanelProvider.php" check="Panel"
$panel
    ->databaseNotifications()
    ->notificationsPollSeconds(60); // Optional: 30..300s, polls only while tab is visible
```

> [!NOTE]
> Even without `notificationsPollSeconds()`, the unread badge refreshes whenever the user navigates, reloads `_schema`, opens the drawer, or marks items read.

## Create the table via migration {#migration}

Add a migration calling `TinoleafMigrations::createNotificationsTable()` and run `php artisan migrate`:

```php file="database/migrations/2026_12_17_000001_create_tinoleaf_notifications_table.php" check="TinoleafMigrations"
use Illuminate\Database\Migrations\Migration;
use Tinoleaf\Database\TinoleafMigrations;

return new class extends Migration
{
    public function up(): void
    {
        TinoleafMigrations::createNotificationsTable();
    }

    public function down(): void
    {
        TinoleafMigrations::dropNotificationsTable();
    }
};
```

```sh
php artisan migrate
```

## Send a persistent notification (`PanelNotification`) {#send}

Use `Tinoleaf\Notifications\PanelNotification` with `Tinoleaf\Schema\NotificationStatus` (`Success`, `Warning`, `Danger`, `Info`):

```php check="PanelNotification,NotificationStatus"
use Tinoleaf\Notifications\PanelNotification;
use Tinoleaf\Schema\NotificationStatus;

PanelNotification::make(NotificationStatus::Success, 'Order 10467 paid')
    ->body('Customer Bùi Bảo, ₫190,000')
    ->href('/admin/orders/10467/edit')
    ->send('admin', $user);
```

## Internal `href` safety rule {#href-rule}

To prevent open redirects, both `PanelNotification::send()` and the renderer accept only relative internal paths starting with a single `/` (such as `'/admin/orders/10467/edit'`). Values starting with `http://`, `https://`, `//`, `javascript:`, or containing `\` throw an exception on send.

## HTTP contract {#http-contract}

| Method & URI | Authorization & isolation | Query / body | Success | Errors |
| --- | --- | --- | --- | --- |
| `GET {path}/_notifications` | Panel (`access` + `loginGuard`), scoped to `(panel_id, user_id)` | `unread_only=true\|false` | `200 NotificationsListResponse` | `401`, `403`, `404`, `422` |
| `POST {path}/_notifications/{id}/read` | Panel + CSRF + `_me` + owner check | `{}` | `200 NotificationsUnreadCount` | `401`, `403`, `404` |
| `POST {path}/_notifications/read-all` | Panel + CSRF + `_me` | `{}` | `200 NotificationsUnreadCount` (`{"unread_count":0}`) | `401`, `403`, `404` |

:::cards
- actions/custom-actions | Custom actions | Return instant `ActionOutcome` toasts from action handlers.
- panels | Panels | Review all `Panel` methods and `timezone` configuration.
- reference/http-contract | Schema v1 and HTTP contract | CSRF, `_me` checks, and schema v1 JSON conventions.
:::
