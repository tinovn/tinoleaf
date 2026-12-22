<?php

declare(strict_types=1);

namespace Tinoleaf\Database;

use BackedEnum;
use Closure;
use Illuminate\Auth\Access\Response as AccessResponse;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\Relation;
use Illuminate\Database\Eloquent\SoftDeletingScope;
use Illuminate\Support\Facades\Log;
use ReflectionClass;
use RuntimeException;
use Tinoleaf\Panel;
use Tinoleaf\Schema\BuiltinRowAction;
use Tinoleaf\Schema\ImageColumn as SchemaImageColumn;
use Tinoleaf\Schema\RowActionType;
use Tinoleaf\Schema\RowCan;
use Tinoleaf\Schema\TextColumn as SchemaTextColumn;
use Tinoleaf\Support\KeyParser;
use Tinoleaf\Support\UrlRule;
use Tinoleaf\Support\Values;
use Tinoleaf\Tables\Columns\ImageColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;

/**
 * Enforces row-level `Resource::query($user)` scoping, soft-delete trash scopes, strict record-key
 * parsing, per-row capability resolution, and scoped relationship title lookups.
 */
final class RecordScope
{
    /** Every record inside `Resource::query($user)`, including soft-deleted records. */
    public const string SCOPE_ANY = 'any';

    /** Only non-trashed (`deleted_at IS NULL`) records inside `Resource::query($user)`. */
    public const string SCOPE_LIVE = 'live';

    /** Only soft-deleted (`deleted_at IS NOT NULL`) records inside `Resource::query($user)`. */
    public const string SCOPE_TRASH = 'trash';

    /**
     * Builds the scoped Eloquent query for `$resourceClass` narrowed to `$scope`.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @return Builder<Model>
     */
    public static function query(
        string $resourceClass,
        Authenticatable $user,
        string $scope = self::SCOPE_LIVE,
    ): Builder {
        $query = $resourceClass::query($user);
        $softDeleteCol = $resourceClass::softDeleteColumn();
        if ($softDeleteCol === null) {
            return $query;
        }

        $model = $query->getModel();
        $qualifiedCol = $model->qualifyColumn($softDeleteCol);
        $stripped = $query->withoutGlobalScope(SoftDeletingScope::class);

        return match ($scope) {
            self::SCOPE_LIVE => $stripped->whereNull($qualifiedCol),
            self::SCOPE_TRASH => $stripped->whereNotNull($qualifiedCol),
            default => $stripped,
        };
    }

    /**
     * Applies a narrowing callback inside a parenthesized `WHERE (...)` group so `orWhere` inside
     * `$narrow` never escapes `Resource::query($user)` or the active soft-delete scope.
     *
     * @param  Builder<Model>  $query
     * @return Builder<Model>
     */
    public static function narrow(Builder $query, Closure $narrow, mixed ...$args): Builder
    {
        return $query->where(static function (Builder $nested) use ($narrow, $args): void {
            $result = $narrow($nested, ...$args);
            if ($result === null) {
                throw new RuntimeException('Tinoleaf query narrower returned null.');
            }
        });
    }

    /**
     * Parses `$rawKey` strictly for `$resourceClass`'s Eloquent model (`"012"`, `"12.0"` -> `null`).
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    public static function parseKey(string $resourceClass, string $rawKey): int|string|null
    {
        $modelClass = $resourceClass::modelClass();
        if ($modelClass === '' || ! class_exists($modelClass)) {
            return null;
        }

        return KeyParser::parseForModel($modelClass, $rawKey);
    }

    /**
     * Loads a single record by `$rawKey` within `Resource::query($user)` and `$scope`.
     * Returns `null` when `$rawKey` is malformed or outside scope (`404`).
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    public static function find(
        string $resourceClass,
        Authenticatable $user,
        string $rawKey,
        string $scope = self::SCOPE_ANY,
        bool $lockForUpdate = false,
    ): ?Model {
        $parsedKey = self::parseKey($resourceClass, $rawKey);
        if ($parsedKey === null) {
            return null;
        }

        $query = self::query($resourceClass, $user, $scope);
        if ($lockForUpdate) {
            $query->lockForUpdate();
        }
        $model = $query->getModel();

        /** @var ?Model $record */
        $record = $query->where($model->qualifyColumn($model->getKeyName()), '=', $parsedKey)->first();

        return $record;
    }

    /**
     * Loads a deduplicated batch of records in `$rawKeys` order within `Resource::query($user)` and `$scope`.
     * Returns `null` (`404` for the entire batch) if any key is malformed, missing, or outside scope.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @param  list<string>  $rawKeys
     * @return EloquentCollection<int, Model>|null
     */
    public static function findBatch(
        string $resourceClass,
        Authenticatable $user,
        array $rawKeys,
        string $scope = self::SCOPE_LIVE,
    ): ?EloquentCollection {
        $uniqueRaw = [];
        $seen = [];
        $parsedList = [];

        foreach ($rawKeys as $raw) {
            if (isset($seen[$raw])) {
                continue;
            }
            $seen[$raw] = true;

            $parsed = self::parseKey($resourceClass, $raw);
            if ($parsed === null) {
                return null;
            }
            $uniqueRaw[] = $raw;
            $parsedList[] = $parsed;
        }

        if ($uniqueRaw === []) {
            return new EloquentCollection;
        }

        $query = self::query($resourceClass, $user, $scope);
        $model = $query->getModel();
        $fetched = $query->whereIn($model->qualifyColumn($model->getKeyName()), $parsedList)->get();

        /** @var array<string, Model> $byKey */
        $byKey = [];
        foreach ($fetched as $record) {
            $byKey[Values::key($record->getKey())] = $record;
        }

        $ordered = [];
        foreach ($uniqueRaw as $raw) {
            if (! isset($byKey[$raw])) {
                return null;
            }
            $ordered[] = $byKey[$raw];
        }

        return new EloquentCollection($ordered);
    }

    /**
     * Verifies that `$record` still belongs to `Resource::query($user)` after a create, update, or action write.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    public static function isInScope(
        string $resourceClass,
        Authenticatable $user,
        Model $record,
        string $scope = self::SCOPE_ANY,
    ): bool {
        $rawKey = Values::key($record->getKey());

        return self::find($resourceClass, $user, $rawKey, $scope) !== null;
    }

    /**
     * Reports whether `$record` is currently soft-deleted.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    public static function isTrashed(string $resourceClass, Model $record): bool
    {
        $col = $resourceClass::softDeleteColumn();

        return $col !== null && $record->getAttribute($col) !== null;
    }

    /**
     * Computes `Record.can` / `InfolistRecord.can` for a single record (`update`, `delete`, and trash flags).
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    public static function recordCan(
        string $resourceClass,
        Authenticatable $user,
        Model $record,
        ?Table $table = null,
    ): RowCan {
        [$can] = self::rowCan($resourceClass, $user, $record, $table);

        return $can;
    }

    /**
     * Computes `Row._can` and optional `Row._action_urls` for list/table projections.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @param  array<string, bool>  $warnedActions
     * @return array{0: RowCan, 1: array<string, string>}
     */
    public static function rowCan(
        string $resourceClass,
        Authenticatable $user,
        Model $record,
        ?Table $table = null,
        bool $includeView = false,
        bool $includeCustomActions = false,
        ?Panel $panel = null,
        array &$warnedActions = [],
    ): array {
        $resolvedTable = $table ?? $resourceClass::table(Table::make());
        $trashed = self::isTrashed($resourceClass, $record);
        $canUpdate = $resourceClass::canUpdate($user, $record);
        $canDelete = ! $trashed && $resourceClass::canDelete($user, $record);

        $canRestore = false;
        $canForceDelete = false;
        if ($trashed) {
            if (self::tableHasBuiltinRowAction($resolvedTable, RowActionType::Restore)) {
                $canRestore = $resourceClass::canRestore($user, $record);
            }
            if (self::tableHasBuiltinRowAction($resolvedTable, RowActionType::ForceDelete)) {
                $canForceDelete = $resourceClass::canForceDelete($user, $record);
            }
        }

        $canView = false;
        if ($includeView && (self::tableHasBuiltinRowAction($resolvedTable, RowActionType::View) || $resolvedTable->hasQuickView())) {
            $canView = $resourceClass::canView($user, $record);
        }

        $actions = [];
        $actionUrls = [];
        if ($includeCustomActions) {
            $slug = $resourceClass::slug();
            foreach ($resolvedTable->getCustomRowActions() as $action) {
                $actionName = $action->getName();
                $ok = false;
                if (! $trashed) {
                    $canRun = $action->getCanRun();
                    $ok = $canRun !== null && self::evalAbility($canRun, $user, $record);
                }

                if ($ok && $action->isLink()) {
                    $rawUrl = $action->resolveRawUrl($record);
                    if ($rawUrl === null || $rawUrl === '') {
                        $ok = false;
                    } elseif (UrlRule::isSafeRelative($rawUrl)) {
                        $actionUrls[$actionName] = $rawUrl;
                    } else {
                        $ok = false;
                        if (! isset($warnedActions[$actionName])) {
                            $warnedActions[$actionName] = true;
                            Log::warning('tinoleaf: ignored unsafe action URL', [
                                'panel' => $panel?->getId(),
                                'resource' => $slug,
                                'action' => $actionName,
                                'url' => $rawUrl,
                            ]);
                        }
                    }
                }

                $actions[$actionName] = $ok;
            }
        }

        $rowCan = new RowCan(
            update: $canUpdate,
            delete: $canDelete,
            view: $canView,
            restore: $canRestore,
            force_delete: $canForceDelete,
            trashed: $trashed,
            actions: $actions,
        );

        return [$rowCan, $actionUrls];
    }

    /**
     * Resolves a relationship target (`Model` class-string or Eloquent relation method name on
     * `$ownerModelClass`) to its target `Model` class-string.
     *
     * @param  class-string<Model>  $ownerModelClass
     * @return ?class-string<Model>
     */
    public static function resolveTargetModel(string $ownerModelClass, string $target): ?string
    {
        if (class_exists($target) && is_subclass_of($target, Model::class)) {
            return $target;
        }

        if (! class_exists($ownerModelClass) || ! is_subclass_of($ownerModelClass, Model::class)) {
            return null;
        }

        $reflection = new ReflectionClass($ownerModelClass);
        if (! $reflection->hasMethod($target)) {
            return null;
        }

        $method = $reflection->getMethod($target);
        if (! $method->isPublic() || $method->isStatic() || $method->getNumberOfRequiredParameters() > 0) {
            return null;
        }

        /** @var Model $owner */
        $owner = new $ownerModelClass;
        $rel = $owner->{$target}();
        if (! ($rel instanceof Relation)) {
            return null;
        }

        return $rel->getRelated()::class;
    }

    /**
     * Resolves a relationship target to the `Resource` class registered for that model on `$panel`.
     *
     * @param  class-string<Model>  $ownerModelClass
     * @return ?class-string<\Tinoleaf\Resource>
     */
    public static function resolveTargetResource(Panel $panel, string $ownerModelClass, string $target): ?string
    {
        $targetModel = self::resolveTargetModel($ownerModelClass, $target);
        if ($targetModel === null) {
            return null;
        }

        return $panel->findResourceByModel($targetModel);
    }

    /**
     * Batch-loads titles of `$rawKeys` through the target resource's `canViewAny($user)` policy and
     * live `query($user)` scope (never via Eloquent `with()`).
     *
     * @param  class-string<Model>  $ownerModelClass
     * @param  list<string>  $rawKeys
     * @return array<string, string|int|float|bool|null>
     */
    public static function relatedTitles(
        Panel $panel,
        Authenticatable $user,
        string $ownerModelClass,
        string $target,
        string $titleColumn,
        array $rawKeys,
    ): array {
        if ($rawKeys === []) {
            return [];
        }

        $targetResource = self::resolveTargetResource($panel, $ownerModelClass, $target);
        if ($targetResource === null || ! $targetResource::canViewAny($user)) {
            return [];
        }

        $parsed = [];
        $seen = [];
        foreach ($rawKeys as $raw) {
            if (isset($seen[$raw])) {
                continue;
            }
            $seen[$raw] = true;
            $key = self::parseKey($targetResource, $raw);
            if ($key !== null) {
                $parsed[] = $key;
            }
        }

        if ($parsed === []) {
            return [];
        }

        $query = self::query($targetResource, $user, self::SCOPE_LIVE);
        $model = $query->getModel();
        $records = $query->whereIn($model->qualifyColumn($model->getKeyName()), $parsed)->get();

        $titles = [];
        foreach ($records as $rec) {
            $titles[Values::key($rec->getKey())] = Values::scalar($rec->getAttribute($titleColumn));
        }

        return $titles;
    }

    /**
     * Derives the human-readable heading of `$record` from the resource table's first non-image
     * non-relationship `TextColumn`, falling back to `"{singular_label} {key}"`.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    public static function recordTitle(string $resourceClass, Model $record): string
    {
        return self::formatRecordTitle($resourceClass, $record, self::resolveTitleColumn($resourceClass));
    }

    /**
     * Resolves the attribute name of the resource table's first non-image non-relationship
     * `TextColumn`, or `null` when none exists.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    public static function resolveTitleColumn(string $resourceClass, ?Table $table = null): ?string
    {
        $resolvedTable = $table ?? $resourceClass::table(Table::make());
        $columns = $resolvedTable->getColumns();
        while ($columns !== [] && ($columns[0] instanceof ImageColumn || $columns[0] instanceof SchemaImageColumn)) {
            array_shift($columns);
        }

        if ($columns === []) {
            return null;
        }

        $first = $columns[0];
        if ($first instanceof TextColumn && $first->getRelationship() === null) {
            return $first->column();
        }
        if ($first instanceof SchemaTextColumn && ! str_contains($first->name, '.')) {
            return $first->name;
        }

        return null;
    }

    /**
     * Formats the human-readable heading of `$record` using a pre-resolved `$titleColumn` from
     * `resolveTitleColumn()`, falling back to `"{singular_label} {key}"`.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    public static function formatRecordTitle(string $resourceClass, Model $record, ?string $titleColumn): string
    {
        if ($titleColumn !== null) {
            $val = $record->getAttribute($titleColumn);
            if ($val instanceof BackedEnum && is_string($val->value) && $val->value !== '') {
                return $val->value;
            }
            if (is_string($val) && $val !== '') {
                return $val;
            }
        }

        return $resourceClass::label().' '.Values::key($record->getKey());
    }

    /**
     * Evaluates a boolean or `AccessResponse` callback through `Panel::invokeCallback`.
     *
     * @param  Closure|array{0: class-string|object, 1: string}  $callback
     */
    public static function evalAbility(Closure|array $callback, mixed ...$args): bool
    {
        $result = Panel::invokeCallback($callback, ...$args);
        if ($result instanceof AccessResponse) {
            return $result->allowed();
        }

        return $result === true;
    }

    private static function tableHasBuiltinRowAction(Table $table, RowActionType $type): bool
    {
        foreach ($table->getRowActions() as $action) {
            if ($action instanceof BuiltinRowAction && $action->type === $type) {
                return true;
            }
        }

        return false;
    }
}
