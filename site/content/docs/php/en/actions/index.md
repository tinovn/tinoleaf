---
title: Actions
navTitle: Overview
sectionTitle: Actions
description: Attach built-in actions (editAction, deleteAction, bulkDeleteAction) and custom actions (Action, HeaderAction, BulkAction) with mandatory server-side authorization in PHP.
order: 60
---

Tinoleaf ships three built-in table actions (`->editAction()`, `->deleteAction()`, `->bulkDeleteAction()`) alongside fluent custom action builders (`Action`, `HeaderAction`, `BulkAction` in `Tinoleaf\Actions`) for table rows, list/edit page headers, and bulk selection toolbars. Every custom action must declare `->canRun(...)` and is re-verified on the server before any write runs.

| Registration | Placement | Authorization checked |
| --- | --- | --- |
| `Table::editAction()` | Each row | `Policy::update($user, $record)` |
| `Table::deleteAction()` | Each row (with confirmation dialog) | `Policy::delete($user, $record)` |
| `Table::bulkDeleteAction()` | Selected rows toolbar (with confirmation dialog) | `Policy::delete($user, $record)` per record |
| `Table::action(...)` / `Resource::headerActions()` | Row menu and/or edit page header | Mandatory `Action::canRun` |
| `Table::headerAction(...)` | List page header | Mandatory `HeaderAction::canRun` |
| `Table::bulkAction(...)` | Selected rows toolbar | Mandatory `BulkAction::canRun` per record |
| `Table::exportCsv(...)` | List page header and bulk selection toolbar | `Policy::viewAny` + mandatory `CsvExport::canExport` |
| `Table::importCsv(...)` | List page header (CSV import dialog) | `Policy::create` + mandatory `CsvImport::canImport` |

:::preview modal

## Action component library {#component-library}

:::gallery actions

## Per-row visibility and server re-verification {#per-row}

Every row returned by `GET {path}/_rows/{resource}` includes `_can: { view, update, delete, actions }`. When `Policy::update`, `Policy::delete`, or a custom row action's `canRun` denies a row, the renderer omits that entry on the row, and `PATCH`, `DELETE`, and `POST {path}/_action/{resource}/{action}` re-run the exact same check on the server (`403`) before input validation (`422`).

## Transactional bulk delete {#bulk-delete}

`POST {path}/_action/{resource}/bulk_delete` accepts `1` to `100` record keys (`ids`, deduplicated automatically):

1. **Scope gate (`404`):** Tinoleaf loads the batch through `Resource::query($user)`. If even one ID in `ids` is outside `query($user)` (or has a non-canonical key format), the entire batch returns `404` without deleting anything.
2. **Per-record `Policy::delete`:** records denied by `Policy::delete($user, $record)` are skipped; `ActionResult.notification` reports exact deleted vs skipped counts (`warning` tone when any were skipped, `success` when all were deleted).
3. **Database transaction:** all permitted deletes (`Resource::deleteRecord`) run inside a single `DB::transaction`. Any error partway (such as a `409` conflict or foreign-key violation) rolls back the entire batch:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/CategoryResource.php" check="Table,deleteAction,bulkDeleteAction"
use App\Models\Category;
use App\Models\Product;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Tinoleaf\Tables\Table;

public static function table(Table $table): Table
{
    return $table->deleteAction()->bulkDeleteAction();
}

public static function deleteRecord(Model $record, Authenticatable $user): void
{
    /** @var Category $record */
    $products = Product::query()->where('category_id', $record->id)->count();
    if ($products > 0) {
        throw new ConflictHttpException(
            "Category {$record->name} still has {$products} products: move them before deleting."
        );
    }

    $record->delete();
}
```

:::preview toast

:::cards
- actions/custom-actions | Custom actions | Declare `Action`, `HeaderAction`, and `BulkAction` with mandatory `canRun`.
- actions/modals-and-forms | Confirmation dialogs and modal forms | Confirm, type-name, required reason, and dialog forms with `field` and `rules`.
- actions/exports-and-imports | Exports and imports (CSV) | Configure `CsvExport` and `CsvImport` with UTF-8 BOM, formula safety, and transactional row errors.
- resources/authorization | Authorization | Configure Laravel Policies (`update`, `delete`) and `Resource::query($user)` scoping.
:::
