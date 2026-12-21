---
title: Custom actions
navTitle: Custom actions
groupTitle: Custom actions
description: Declare row/page Action, list HeaderAction, and BulkAction builders with mandatory canRun checks and boot-time validation in PHP.
order: 60.4
---

Tinoleaf provides three fluent custom action builders in `Tinoleaf\Actions` sharing the `POST {path}/_action/{resource}/{action}` contract:

- **`Action::make($name, $label)`** — attached to table rows via `Table::action(...)` and/or edit/view page headers via `Resource::headerActions()`.
- **`HeaderAction::make($name, $label)`** — attached to list page headers via `Table::headerAction(...)` without targeting a single record.
- **`BulkAction::make($name, $label)`** — attached to the selected-rows toolbar via `Table::bulkAction(...)` (`1` to `100` record keys in `ids`).

In PHP, all three builders accept `->field(...)`, `->fields([...])`, and `->rules([...])` directly when the action needs modal inputs.

:::showcase action-custom

## Real-world `OrderResource` example {#shop-example}

The PHP Shop example declares three order actions (`confirm-order`, `cancel-order`, `mark-paid`) and shares single-record builders between table rows and edit page headers:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/OrderResource.php" check="Action,BulkAction,ActionContext,ActionOutcome,PanelNotification,NotificationStatus,Textarea,Toggle,Icon,Color"
use App\Models\Order;
use App\Models\User;
use App\Policies\OrderPolicy;
use Illuminate\Database\Eloquent\Collection;
use Tinoleaf\Actions\Action;
use Tinoleaf\Actions\ActionContext;
use Tinoleaf\Actions\ActionOutcome;
use Tinoleaf\Actions\BulkAction;
use Tinoleaf\Forms\Components\Textarea;
use Tinoleaf\Forms\Components\Toggle;
use Tinoleaf\Notifications\PanelNotification;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\NotificationStatus;

$confirmOrder = Action::make('confirm-order', 'Confirm & ship')
    ->icon(Icon::Check)
    ->color(Color::Success)
    ->confirm('Confirm this order?', 'The order will move to Shipping.')
    ->canRun(static fn (User $user, Order $order): bool =>
        app(OrderPolicy::class)->update($user, $order) && $order->status === 'new'
    )
    ->handle(static function (ActionContext $ctx, Order $order): ActionOutcome {
        $order->update(['status' => 'ship']);

        foreach (User::query()->where('is_admin', true)->get() as $admin) {
            PanelNotification::make(NotificationStatus::Success, "Order #{$order->code} moved to Shipping")
                ->href("/admin/orders/{$order->id}")
                ->send('admin', $admin);
        }

        return ActionOutcome::success("Confirmed order #{$order->code}");
    });

$cancelOrder = Action::make('cancel-order', 'Cancel order')
    ->icon(Icon::Warning)
    ->color(Color::Danger)
    ->confirm('Cancel order', 'Enter at least 10 characters explaining why this order is cancelled.')
    ->confirmLabel('Cancel order')
    ->field(Textarea::make('reason')->label('Reason')->required()->maxLength(500)->rows(3))
    ->field(Toggle::make('restock')->label('Restock inventory')->default(true))
    ->rules([
        'reason' => ['required', 'string', 'min:10', 'max:500'],
        'restock' => ['sometimes', 'boolean'],
    ])
    ->canRun(static fn (User $user, Order $order): bool =>
        app(OrderPolicy::class)->update($user, $order)
        && ! in_array($order->status, ['cancel', 'refund'], true)
    )
    ->handle(static function (ActionContext $ctx, Order $order, array $data): ActionOutcome {
        $order->update(['status' => 'cancel']);

        $outcome = ActionOutcome::warning("Cancelled order #{$order->code}");
        if (! empty($data['restock'])) {
            $outcome = $outcome->withBody('Inventory restock recorded for this order.');
        }

        return $outcome;
    });

$markPaid = BulkAction::make('mark-paid', 'Mark as paid')
    ->icon(Icon::Check)
    ->color(Color::Success)
    ->confirm('Mark as paid?', 'Pending and Shipping orders will be marked Paid.')
    ->canRun(static fn (User $user, Order $order): bool =>
        app(OrderPolicy::class)->update($user, $order)
        && in_array($order->status, ['new', 'ship'], true)
    )
    ->handle(static function (ActionContext $ctx, Collection $orders): ActionOutcome {
        foreach ($orders as $order) {
            $order->update(['status' => 'paid']);
        }

        return ActionOutcome::success('Marked ' . $orders->count() . ' orders as paid');
    });
```

## Registering on `Table` and `Resource` {#registration}

```php check="Table,action,headerAction,bulkAction"
public static function table(Table $table): Table
{
    return $table
        ->headerAction(self::recalculateStockAction())
        ->action(self::confirmOrderAction())
        ->action(self::cancelOrderAction())
        ->bulkAction(self::markPaidAction());
}

public static function headerActions(): array
{
    return [
        self::confirmOrderAction(),
        self::cancelOrderAction(),
    ];
}
```

## List header actions (`HeaderAction`) {#header-action}

Use `HeaderAction::make($name, $label)` for table-level operations that do not target a specific record. When `canRun` denies the current user, `GET _schema` omits the button from `table.header_actions`:

```php check="HeaderAction,Icon,Color,confirmTypeName,canRun,handle,ActionContext,ActionOutcome,success"
HeaderAction::make('recalculate-stock', 'Sync inventory')
    ->icon(Icon::Bolt)
    ->color(Color::Info)
    ->confirmTypeName(
        'Sync store inventory',
        'This recalculates stock across all orders.',
    )
    ->canRun(static fn (User $user): bool => (bool) $user->is_admin)
    ->handle(static fn (ActionContext $ctx, array $data): ActionOutcome => ActionOutcome::success('Inventory synced'));
```

## Mandatory `canRun` and boot-time checks {#boot-checks}

`Panel::check()` refuses to boot whenever a custom action violates any safety rule:

1. **Mandatory `canRun` and `handle` (or `url`):** there is no allow-by-default fallback; omitting `canRun` always fails startup. Executable actions require `handle`; link actions configured with `->url(..)` omit `handle` and cannot combine with `handle`, `field`, `rules`, or `confirm*`, while `->newTab()` requires `->url(..)`.
2. **Valid, unique, non-reserved slugs:** names must satisfy slug syntax and cannot collide with `bulk_delete`, `edit`, `delete`, `view`, `restore`, `force_delete`, `bulk_restore`, or `bulk_force_delete`.
3. **Shared row + edit header actions:** reusing a name across `Table::action` and `Resource::headerActions()` is allowed only when both definitions emit identical schemas.
4. **Dialog and relationship integrity:** `minReason` must be in `1..500`, and every relationship `Select` field in a dialog must target a model registered in the panel.

## What the server checks {#server-checks}

`POST {path}/_action/{resource}/{action}` checks in this order and stops at the first step that fails:

1. The action exists on the resource (`404` otherwise) and the user passes `Policy::viewAny` (`403`).
2. A single-record action needs a `key` inside `Resource::query($user)` (`404`). A bulk action needs 1 to 100 `ids` (`422`); one key outside `Resource::query($user)` refuses the whole batch with `404`.
3. `canRun` runs **before** any input is checked: a user without permission gets `403`, never `422`. In a bulk action, records refused by `canRun` are skipped and the notification says how many; when it refuses the whole batch, nothing runs and a warning is returned.
4. The reason is trimmed, at most 1,000 characters, and at least `minReason` characters for an action with `->confirmReason(..)`; then Laravel `Validator` validates `data` against `->rules([...])`. Relationship keys must be records the user may see in the target resource. A failure returns `422` on that field.
5. The handler runs in one `DB::transaction`. An exception rolls everything back. For a single-record action, when the record is no longer in `Resource::query($user)` afterwards (owner changed, record deleted), the transaction rolls back and returns `403`.

Each table row carries `_can.actions`, so buttons a user may not run are hidden automatically.

## Link actions (`url` and `newTab`) {#link-actions}

When an action only needs to navigate to a record-derived URL rather than calling `POST _action`, use `->url(fn (Model $record): ?string)` (return `''` or `null` to hide the button for that record) and optional `->newTab()` on `Action`. Link actions work on edit/view page headers (`Resource::headerActions()`) and table rows (`Table::action()`), and are intentionally outside `HeaderAction` and `BulkAction`.

Page-header link action (**"View category"**) on products in the PHP Shop example:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="Action,Icon,canRun,url"
Action::make('view-category', 'View category')
    ->icon(Icon::Tag)
    ->canRun(static fn (Authenticatable $user): bool => app(CategoryPolicy::class)->viewAny($user))
    ->url(static fn (Product $product): string => $product->category_id > 0 ? "/admin/categories/{$product->category_id}/edit" : '');
```

Row link action (**"View customer"**) opening in a new tab on the orders table (hidden for walk-in orders without `customer_id`):

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/OrderResource.php" check="Action,Icon,newTab,canRun,url"
Action::make('view-customer', 'View customer')
    ->icon(Icon::User)
    ->newTab()
    ->canRun(static fn (Authenticatable $user): bool => app(CustomerPolicy::class)->viewAny($user))
    ->url(static fn (Order $order): string => $order->customer_id !== null ? "/admin/customers/{$order->customer_id}" : '');
```

Server, security, and boot-check rules:

- **Interaction with `canRun`:** `canRun` remains mandatory and always runs **first**; the `url` callback is invoked **only after** `canRun` returns `true` (and never on trashed rows).
- **Schema and row data:** `Table.actions` emits `link: true` (and `new_tab: true` when set) with no `url`. Per row, `_can.actions[name]` is `true` only when `canRun` passes, the row is not trashed, and the URL is valid; `_action_urls[name]` is present if and only if `_can.actions[name]` is `true`. On edit/view `Page.actions`, link actions are emitted (with `url`) only when `canRun` passes and the URL is valid.
- **URL rule:** enforces the shared safe relative URL rule (starts with `/`, second character is not `/`, no `\`, no whitespace or control characters, at most `2048` characters). Unsafe URLs are treated as absent and log `warn` at most once per action per request.
- **`POST _action` rejected:** calling `POST {path}/_action/{resource}/{name}` for a link action always returns `404` as if the action did not exist, before reading the request body or checking resource permissions.
- **Boot checks:** fails startup if `->url(..)` is combined with `->handle(..)`, `->field(..)`, `->rules(..)`, or any `->confirm*(..)`, or if `->newTab()` is called without `->url(..)`.
- **Rendering:** renders a native `<a href>` (full page load bypassing the SPA router) with the action's color and icon; `->newTab()` adds `target="_blank" rel="noopener noreferrer"` and a screen-reader hint.

## Request context for audit logs {#request-context}

`Tinoleaf\RequestContext::current()` provides metadata for the panel request being handled: panel ID, signed-in user ID and roles, client IP address and source port, and request ID. It is available inside `Action::handle`, `Resource::createRecord`, `updateRecord`, `deleteRecord`, `beforeReorder`, and any service they call:

```php check="Action,ActionContext,ActionOutcome,canRun,handle,success"
Action::make('approve-payout', 'Approve payout')
    ->canRun([PayoutPolicy::class, 'update'])
    ->handle(static function (ActionContext $ctx, Payout $payout): ActionOutcome {
        $request = \Tinoleaf\RequestContext::current();
        if ($request !== null) {
            AuditLog::record('payout.approve', $request->userId, $request->ip, $request->port, $request->requestId);
        }

        $payout->update(['approved' => true]);

        return ActionOutcome::success('Payout approved');
    });
```

| Field | Value |
|---|---|
| `panelId` | The panel's ID, such as `admin`. |
| `userId` | String `getAuthIdentifier()` of the signed-in user, matching `GET _me`. |
| `userRoles` | What `Panel::userRoles` returns for the user; `''` when omitted. |
| `ip` | The client's IP reported by Laravel `$request->ip()` (respecting `TrustProxies`). |
| `port` | The client's source port (`?int`) from the connection or trusted-proxy `X-Forwarded-For`; never `X-Forwarded-Port`. |
| `requestId` | Correlation ID returned in `X-Request-Id` for joining log entries. |

- **Behind nginx:** to log source ports, have the proxy write the port with the address, for example `proxy_set_header X-Forwarded-For "$remote_addr:$remote_port";`.
- **Where it is set:** every signed-in request of a panel, after `access` and `loginGuard`; not on `_login`. Outside a panel request, `RequestContext::current()` returns `null`.
- **Authorization:** action handlers also get the user as `$ctx->user`, so the application can check its own rules (role, amount limits) and refuse before acting.

## Returning `ActionOutcome`: `withRedirect` and `fillForm` {#action-outcome}

Handlers return an `ActionOutcome` with one of four notification tones (`ActionOutcome::success`, `::warning`, `::danger`, `::info`), optional `->withBody(...)`, optional in-panel `->withRedirect($pageId)` (in-panel page IDs only, such as `'orders'` or `'products/42/edit'`), and optional `->fillForm($values)` to populate edit form fields:

```php check="ActionOutcome,success,withBody,withRedirect"
return ActionOutcome::success('Order confirmed')
    ->withBody('The order moved to Shipping.')
    ->withRedirect('orders');
```

### Populating edit forms without saving (`fillForm`) {#fill-form}

Call `->fillForm(['description' => ...])` from a single-record action (edit page header) to pre-fill form fields **without writing to the database**. The PHP Shop example uses this for **"Draft sample description"** (`draft-description`):

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="Action,ActionContext,ActionOutcome,Icon,canRun,handle,success,withBody,fillForm"
Action::make('draft-description', 'Draft sample description')
    ->icon(Icon::Doc)
    ->canRun([ProductPolicy::class, 'update'])
    ->handle(static function (ActionContext $ctx, Product $product): ActionOutcome {
        $categoryName = Category::query()->find($product->category_id)?->name ?: 'bakery';
        $draft = "{$product->name} in {$categoryName} — baked fresh daily from selected ingredients.";

        return ActionOutcome::success('Sample description filled')
            ->withBody('Review the text and click Save to apply.')
            ->fillForm(['description' => $draft]);
    });
```

Server filtering and UI rules for `fillForm`:

- **Server-side filtering:** the server keeps `fill_form` only for **single-record resource actions** (`Table::action` and `Resource::headerActions`), dropping any key that is not a declared field of `Resource::form`. For bulk actions (`BulkAction`) and list-header actions (`HeaderAction`), the server strips `fill_form` completely.
- **Edit-page behavior:** the renderer applies `fill_form` only when triggered from that record's edit page header, marks the form dirty (`SaveBar`), and offers a single-step **Undo** button (cleared when the user edits further or saves).
- **Drafting from scratch:** create pages do not apply `fillForm`; use a list `HeaderAction` to create a draft record and return `->withRedirect("products/{$draft->id}/edit")`.

:::cards
- actions/modals-and-forms | Confirmation dialogs and modal forms | Simple confirm, type-name, required reason, and dialog forms with `field` and `rules`.
- actions/bulk-delete-action | BulkDeleteAction | Built-in transactional bulk delete.
:::
