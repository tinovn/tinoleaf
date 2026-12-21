<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Symfony\Component\HttpFoundation\Response;
use Throwable;
use Tinoleaf\Check\ResourceInspector;
use Tinoleaf\Contracts\UploadStorageContract;
use Tinoleaf\Database\RecordScope;
use Tinoleaf\Database\RecordWriter;
use Tinoleaf\Forms\Components\FileUpload;
use Tinoleaf\Forms\Form;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Panel;
use Tinoleaf\Schema\ActionResult;
use Tinoleaf\Schema\BuiltinBulkAction;
use Tinoleaf\Schema\BuiltinRowAction;
use Tinoleaf\Schema\BulkActionType;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\Notification;
use Tinoleaf\Schema\NotificationStatus;
use Tinoleaf\Schema\RowActionType;
use Tinoleaf\Support\I18n;
use Tinoleaf\Support\ValidationText;
use Tinoleaf\Tables\Table;

/**
 * Answers `bulk_delete` and the four built-in soft-delete trash operations (`restore`, `bulk_restore`,
 * `force_delete`, `bulk_force_delete`), translating foreign-key constraint refusals into `409 Conflict`.
 */
final class TrashController
{
    public const int MAX_BATCH_IDS = 100;

    /**
     * `POST {path}/_action/{resource}/bulk_delete`
     */
    public function bulkDelete(Request $request, string $resource): Response
    {
        [$panel, $user, $resourceClass] = self::resolveTarget($request, $resource);
        if ($panel instanceof Response) {
            return $panel;
        }

        if (! $resourceClass::canViewAny($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $locale = $panel->getLocale();
        $ids = self::parseBulkIds($request);
        if ($ids === null || count($ids) < 1 || count($ids) > self::MAX_BATCH_IDS) {
            return ValidationText::response($locale, ['ids' => [I18n::get('ids_count', $locale)]]);
        }

        $modelClass = $resourceClass::modelClass();
        if ($modelClass === '' || ! class_exists($modelClass)) {
            return self::errorResponse(404, 'Not Found');
        }

        $conn = (new $modelClass)->getConnectionName();
        $softDeleteCol = $resourceClass::softDeleteColumn();
        $isPermanent = $softDeleteCol === null;
        $uploadFields = $isPermanent ? self::collectUploadFields($resourceClass) : [];
        $deleted = 0;
        /** @var list<Model> $purgedRecords */
        $purgedRecords = [];

        try {
            DB::connection($conn)->transaction(
                static function () use ($resourceClass, $user, $ids, $isPermanent, &$deleted, &$purgedRecords): void {
                    $records = RecordScope::findBatch($resourceClass, $user, $ids, RecordScope::SCOPE_LIVE);
                    if ($records === null) {
                        throw new RuntimeException('__TINOLEAF_BATCH_NOT_FOUND__');
                    }

                    foreach ($records as $record) {
                        if (! $resourceClass::canDelete($user, $record)) {
                            continue;
                        }
                        $resourceClass::deleteRecord($record, $user);
                        if ($isPermanent) {
                            $purgedRecords[] = $record;
                        }
                        $deleted++;
                    }
                },
            );
        } catch (Throwable $e) {
            if ($e->getMessage() === '__TINOLEAF_BATCH_NOT_FOUND__') {
                return self::errorResponse(404, 'Not Found');
            }

            throw $e;
        }

        if ($isPermanent && $purgedRecords !== [] && $uploadFields !== [] && app()->bound(UploadStorageContract::class)) {
            $storage = app(UploadStorageContract::class);
            $slug = $resourceClass::slug();
            foreach ($purgedRecords as $purged) {
                $storage->purgeRecordFiles($slug, $purged, $uploadFields);
            }
        }

        $selected = count($ids);
        $skipped = $selected - $deleted;
        $title = $softDeleteCol !== null
            ? I18n::trashedTitle($locale, $deleted, $selected)
            : I18n::deletedTitle($locale, $deleted, $selected);

        $notification = new Notification(
            status: $skipped > 0 ? NotificationStatus::Warning : NotificationStatus::Success,
            title: $title,
            body: $skipped > 0 ? I18n::deletedBody($locale, $skipped) : null,
        );

        return new Response(
            Json::encode(new ActionResult(notification: $notification)),
            200,
            ['Content-Type' => 'application/json'],
        );
    }

    /**
     * `POST {path}/_action/{resource}/restore`
     */
    public function restore(Request $request, string $resource): Response
    {
        return $this->runTrashOperation($request, $resource, isRestore: true, isBulk: false);
    }

    /**
     * `POST {path}/_action/{resource}/bulk_restore`
     */
    public function bulkRestore(Request $request, string $resource): Response
    {
        return $this->runTrashOperation($request, $resource, isRestore: true, isBulk: true);
    }

    /**
     * `POST {path}/_action/{resource}/force_delete`
     */
    public function forceDelete(Request $request, string $resource): Response
    {
        return $this->runTrashOperation($request, $resource, isRestore: false, isBulk: false);
    }

    /**
     * `POST {path}/_action/{resource}/bulk_force_delete`
     */
    public function bulkForceDelete(Request $request, string $resource): Response
    {
        return $this->runTrashOperation($request, $resource, isRestore: false, isBulk: true);
    }

    private function runTrashOperation(
        Request $request,
        string $resource,
        bool $isRestore,
        bool $isBulk,
    ): Response {
        [$panel, $user, $resourceClass] = self::resolveTarget($request, $resource);
        if ($panel instanceof Response) {
            return $panel;
        }

        // Step 2: resource uses SoftDeletes and table declares the matching builtin action.
        $softDeleteCol = $resourceClass::softDeleteColumn();
        if ($softDeleteCol === null || ! self::tableDeclaresTrashAction($resourceClass, $isRestore, $isBulk)) {
            return self::errorResponse(404, 'Not Found');
        }

        // Step 3: canViewAny (`403` before body/key inspection).
        if (! $resourceClass::canViewAny($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        // Step 4: body validation and loading records strictly within SCOPE_TRASH.
        $locale = $panel->getLocale();
        if ($isBulk) {
            $ids = self::parseBulkIds($request);
            if ($ids === null || count($ids) < 1 || count($ids) > self::MAX_BATCH_IDS) {
                return ValidationText::response($locale, ['ids' => [I18n::get('ids_count', $locale)]]);
            }
        } else {
            $singleKey = self::parseSingleKey($request);
            if ($singleKey === null) {
                return self::errorResponse(404, 'Not Found');
            }
            $ids = [$singleKey];
        }

        $records = RecordScope::findBatch($resourceClass, $user, $ids, RecordScope::SCOPE_TRASH);
        if ($records === null) {
            return self::errorResponse(404, 'Not Found');
        }

        // Step 5: single-record policy check before starting the write transaction.
        if (! $isBulk) {
            /** @var Model $first */
            $first = $records->first();
            $allowed = $isRestore
                ? $resourceClass::canRestore($user, $first)
                : $resourceClass::canForceDelete($user, $first);
            if (! $allowed) {
                return self::errorResponse(403, 'This action is unauthorized.');
            }
        }

        // Step 6: execute inside one transaction; rollback + 409 on FK constraint violation.
        $modelClass = $resourceClass::modelClass();
        $conn = (new $modelClass)->getConnectionName();
        $uploadFields = ! $isRestore ? self::collectUploadFields($resourceClass) : [];
        $done = 0;
        /** @var list<Model> $purgedRecords */
        $purgedRecords = [];

        try {
            DB::connection($conn)->transaction(
                static function () use ($records, $resourceClass, $user, $isRestore, $softDeleteCol, &$done, &$purgedRecords): void {
                    foreach ($records as $record) {
                        $allowed = $isRestore
                            ? $resourceClass::canRestore($user, $record)
                            : $resourceClass::canForceDelete($user, $record);
                        if (! $allowed) {
                            continue;
                        }

                        if ($isRestore) {
                            if (method_exists($record, 'restore')) {
                                $record->restore();
                            } else {
                                $record->forceFill([$softDeleteCol => null]);
                                $record->save();
                            }
                        } else {
                            $record->forceDelete();
                            $purgedRecords[] = $record;
                        }

                        $done++;
                    }
                },
            );
        } catch (QueryException $e) {
            if (! $isRestore && self::isForeignKeyViolation($e)) {
                return self::errorResponse(409, I18n::get('force_delete_conflict', $locale));
            }

            throw $e;
        }

        if (! $isRestore && $purgedRecords !== [] && $uploadFields !== [] && app()->bound(UploadStorageContract::class)) {
            $storage = app(UploadStorageContract::class);
            $slug = $resourceClass::slug();
            foreach ($purgedRecords as $purged) {
                $storage->purgeRecordFiles($slug, $purged, $uploadFields);
            }
        }

        $total = $records->count();
        $skipped = $total - $done;

        if ($isRestore) {
            $title = I18n::restoredTitle($locale, $done, $total);
            $body = $skipped > 0 ? I18n::restoredBody($locale, $skipped) : null;
        } else {
            $title = I18n::forceDeletedTitle($locale, $done, $total);
            $body = $skipped > 0 ? I18n::forceDeletedBody($locale, $skipped) : null;
        }

        $notification = new Notification(
            status: $skipped > 0 ? NotificationStatus::Warning : NotificationStatus::Success,
            title: $title,
            body: $body,
        );

        return new Response(
            Json::encode(new ActionResult(notification: $notification)),
            200,
            ['Content-Type' => 'application/json'],
        );
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    private static function tableDeclaresTrashAction(string $resourceClass, bool $isRestore, bool $isBulk): bool
    {
        $table = $resourceClass::table(Table::make());

        if ($isBulk) {
            $wanted = $isRestore ? BulkActionType::BulkRestore : BulkActionType::BulkForceDelete;
            foreach ($table->getBulkActions() as $action) {
                if ($action instanceof BuiltinBulkAction && $action->type === $wanted) {
                    return true;
                }
            }

            return false;
        }

        $wanted = $isRestore ? RowActionType::Restore : RowActionType::ForceDelete;
        foreach ($table->getRowActions() as $action) {
            if ($action instanceof BuiltinRowAction && $action->type === $wanted) {
                return true;
            }
        }

        return false;
    }

    /**
     * Parses and deduplicates `BulkActionRequest.ids` while preserving order.
     *
     * @return list<string>|null
     */
    private static function parseBulkIds(Request $request): ?array
    {
        $body = RecordWriter::decodeJsonObjectBody($request);
        if ($body === null || ! array_key_exists('ids', $body)) {
            return null;
        }

        $rawIds = $body['ids'];
        if (! is_array($rawIds) || ($rawIds !== [] && ! array_is_list($rawIds))) {
            return null;
        }

        $unique = [];
        $seen = [];
        foreach ($rawIds as $item) {
            if (! is_string($item)) {
                return null;
            }
            if (! isset($seen[$item])) {
                $seen[$item] = true;
                $unique[] = $item;
            }
        }

        return $unique;
    }

    private static function parseSingleKey(Request $request): ?string
    {
        $body = RecordWriter::decodeJsonObjectBody($request);
        if ($body === null || ! array_key_exists('key', $body) || ! is_string($body['key'])) {
            return null;
        }

        return $body['key'];
    }

    private static function isForeignKeyViolation(QueryException $e): bool
    {
        $sqlState = (string) ($e->errorInfo[0] ?? $e->getCode());
        $driverCode = isset($e->errorInfo[1]) ? (int) $e->errorInfo[1] : 0;
        $msg = strtolower($e->getMessage());

        if ($sqlState === '23503') {
            return true;
        }
        if ($driverCode === 1451 || $driverCode === 787) {
            return true;
        }
        if (str_contains($msg, 'foreign key constraint fail') || str_contains($msg, 'violates foreign key constraint')) {
            return true;
        }

        return $sqlState === '23000' && $driverCode === 19 && str_contains($msg, 'foreign key');
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @return list<FileUpload>
     */
    private static function collectUploadFields(string $resourceClass): array
    {
        if (! ResourceInspector::hasDeclaredForm($resourceClass)) {
            return [];
        }

        $uploads = [];
        foreach ($resourceClass::form(Form::make())->allFields() as $field) {
            if ($field instanceof FileUpload) {
                $uploads[] = $field;
            }
        }

        return $uploads;
    }

    /**
     * @return array{0: Panel, 1: Authenticatable, 2: class-string<\Tinoleaf\Resource>}|array{0: Response, 1: null, 2: null}
     */
    private static function resolveTarget(Request $request, string $resource): array
    {
        $panel = $request->attributes->get(PanelAccess::ATTR_PANEL);
        $user = $request->attributes->get(PanelAccess::ATTR_USER);

        if (! $panel instanceof Panel || ! $user instanceof Authenticatable) {
            return [self::errorResponse(401, 'Unauthenticated.'), null, null];
        }

        $resourceClass = $panel->findResource($resource);
        if ($resourceClass === null) {
            return [self::errorResponse(404, 'Not Found'), null, null];
        }

        return [$panel, $user, $resourceClass];
    }

    private static function errorResponse(int $status, string $message): Response
    {
        return new Response(
            Json::encode(new SchemaError(message: $message)),
            $status,
            ['Content-Type' => 'application/json'],
        );
    }
}
