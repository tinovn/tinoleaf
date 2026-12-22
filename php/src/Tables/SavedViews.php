<?php

declare(strict_types=1);

namespace Tinoleaf\Tables;

use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Auth\Access\Response as AccessResponse;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\DB;
use Tinoleaf\Database\ListQueryBuilder;
use Tinoleaf\Database\RecordScope;
use Tinoleaf\Database\TinoleafMigrations;
use Tinoleaf\Panel;
use Tinoleaf\Schema\FilterQuery;
use Tinoleaf\Schema\FilterRule;
use Tinoleaf\Schema\FilterRuleOp;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\Omit;
use Tinoleaf\Schema\SavedViewItem;
use Tinoleaf\Schema\SavedViewState;
use Tinoleaf\Schema\SortDirection as SchemaSortDirection;
use Tinoleaf\Tables\Columns\Column;
use Tinoleaf\Tables\Filters\Filter;
use Tinoleaf\Tables\Filters\FilterQueryEvaluator;

/**
 * Panel configuration, persistence, and deploy-drift sanitization for personal and team-shared
 * table shortcuts (`tinoleaf_saved_views`, schema/v1 1.16).
 */
final class SavedViews
{
    public const string TABLE = TinoleafMigrations::SAVED_VIEWS_TABLE;

    public const int MAX_BODY_BYTES = 16 * 1024;

    public const int MAX_NAME_CHARS = 60;

    public const int MAX_VIEWS_PER_USER_RESOURCE = 50;

    public const int MAX_SHARED_VIEWS_PER_RESOURCE = 50;

    public const int MAX_TABS_PER_TABLE = 12;

    /** @var Closure|array{0: class-string|object, 1: string}|null */
    private Closure|array|null $canShare = null;

    private function __construct() {}

    public static function make(): self
    {
        return new self;
    }

    /**
     * Configures the policy deciding who may create, update, or delete team-shared shortcuts.
     * Denied (`false`) by default when omitted.
     *
     * @param  Closure|array{0: class-string|object, 1: string}  $callback
     */
    public function canShare(Closure|array $callback): self
    {
        $this->canShare = $callback;

        return $this;
    }

    /** @return Closure|array{0: class-string|object, 1: string}|null */
    public function getCanShareCallback(): Closure|array|null
    {
        return $this->canShare;
    }

    public function allowsShare(Authenticatable $user): bool
    {
        if ($this->canShare === null) {
            return false;
        }

        $result = Panel::invokeCallback($this->canShare, $user);
        if ($result instanceof AccessResponse) {
            return $result->allowed();
        }

        return $result === true;
    }

    /**
     * Sanitizes a stored `SavedViewState` JSON array against `$table` and `$user`'s relationship
     * permissions so schema changes across deploys never break `GET /_views/{resource}`.
     *
     * @param  class-string<Model>  $ownerModelClass
     * @param  array<mixed, mixed>  $rawState
     */
    public static function sanitizeStoredState(
        Panel $panel,
        Authenticatable $user,
        string $ownerModelClass,
        Table $table,
        array $rawState,
    ): SavedViewState {
        $tab = null;
        if (isset($rawState['tab']) && is_string($rawState['tab']) && $rawState['tab'] !== '') {
            if ($table->findTab($rawState['tab']) !== null) {
                $tab = $rawState['tab'];
            }
        }

        $q = null;
        if (isset($rawState['q']) && is_string($rawState['q'])) {
            $trimmedQ = mb_trim($rawState['q']);
            if ($trimmedQ !== '' && mb_strlen($trimmedQ, 'UTF-8') <= ListQueryBuilder::MAX_QUERY_CHARS) {
                $q = $trimmedQ;
            }
        }

        $declaredFilterNames = [];
        foreach ($table->getFilters() as $flt) {
            if ($flt instanceof Filter) {
                $declaredFilterNames[$flt->getName()] = true;
            } elseif (property_exists($flt, 'name') && is_string($flt->name)) {
                $declaredFilterNames[$flt->name] = true;
            }
        }

        /** @var array<string, string> $filters */
        $filters = [];
        if (isset($rawState['filters']) && is_array($rawState['filters']) && ! array_is_list($rawState['filters'])) {
            foreach ($rawState['filters'] as $k => $v) {
                if (
                    is_string($k)
                    && is_string($v)
                    && $v !== ''
                    && $v !== '..'
                    && mb_strlen($v, 'UTF-8') <= 200
                    && isset($declaredFilterNames[$k])
                ) {
                    $filters[$k] = $v;
                }
            }
        }

        $allowedAdv = [];
        foreach (FilterQueryEvaluator::resolveSchemaSpecs($table, $panel, $user, $ownerModelClass) as $advSpec) {
            $allowedAdv[$advSpec->name] = true;
        }

        $rules = null;
        if (isset($rawState['rules']) && is_array($rawState['rules'])) {
            $rawMatch = $rawState['rules']['match'] ?? null;
            $rawRulesList = $rawState['rules']['rules'] ?? null;
            $match = ($rawMatch === 'all' || $rawMatch === 'any') ? $rawMatch : 'all';
            if (is_array($rawRulesList) && array_is_list($rawRulesList)) {
                /** @var list<FilterRule> $kept */
                $kept = [];
                foreach ($rawRulesList as $item) {
                    if (! is_array($item)) {
                        continue;
                    }
                    $field = $item['field'] ?? null;
                    $opRaw = $item['op'] ?? null;
                    if (! is_string($field) || ! is_string($opRaw) || ! isset($allowedAdv[$field])) {
                        continue;
                    }
                    $op = FilterRuleOp::tryFrom($opRaw);
                    if ($op === null) {
                        continue;
                    }
                    $val = $item['value'] ?? null;
                    $valTo = $item['value_to'] ?? null;
                    if (
                        ($val !== null && ! is_string($val) && ! is_int($val) && ! is_float($val) && ! is_bool($val))
                        || ($valTo !== null && ! is_string($valTo) && ! is_int($valTo) && ! is_float($valTo) && ! is_bool($valTo))
                    ) {
                        continue;
                    }
                    $kept[] = new FilterRule(
                        field: $field,
                        op: $op,
                        value: $val ?? Omit::Value,
                        value_to: $valTo ?? Omit::Value,
                    );
                    if (count($kept) >= FilterQueryEvaluator::MAX_RULES_COUNT) {
                        break;
                    }
                }
                if ($kept !== []) {
                    $rules = new FilterQuery(match: $match, rules: $kept);
                }
            }
        }

        $sort = null;
        $dir = null;
        if (isset($rawState['sort']) && is_string($rawState['sort']) && $rawState['sort'] !== '') {
            [$resolvedName, $relCol] = ListQueryBuilder::findSortableColumnForSavedView($table, $rawState['sort']);
            if ($resolvedName !== null) {
                $allowedSort = true;
                if ($relCol instanceof Column && $relCol->getRelationship() !== null) {
                    $targetRes = RecordScope::resolveTargetResource($panel, $ownerModelClass, $relCol->getRelationship()->target);
                    $allowedSort = $targetRes !== null && $targetRes::canViewAny($user);
                }
                if ($allowedSort) {
                    $sort = $resolvedName;
                    if (isset($rawState['dir']) && is_string($rawState['dir'])) {
                        $dir = SchemaSortDirection::tryFrom($rawState['dir']);
                    }
                }
            }
        }

        $declaredCols = $table->declaredColumnNames();
        $declaredSet = array_fill_keys($declaredCols, true);
        $lockedSet = array_fill_keys($table->resolvedLockedColumns(), true);

        /** @var list<string> $columnOrder */
        $columnOrder = [];
        $seenOrder = [];
        if (isset($rawState['column_order']) && is_array($rawState['column_order'])) {
            foreach ($rawState['column_order'] as $colName) {
                if (is_string($colName) && isset($declaredSet[$colName]) && ! isset($seenOrder[$colName])) {
                    $seenOrder[$colName] = true;
                    $columnOrder[] = $colName;
                    if (count($columnOrder) >= TablePreferencesManager::MAX_COLUMNS) {
                        break;
                    }
                }
            }
        }

        /** @var list<string> $hiddenColumns */
        $hiddenColumns = [];
        $seenHidden = [];
        if (isset($rawState['hidden_columns']) && is_array($rawState['hidden_columns'])) {
            foreach ($rawState['hidden_columns'] as $colName) {
                if (
                    is_string($colName)
                    && isset($declaredSet[$colName])
                    && ! isset($lockedSet[$colName])
                    && ! isset($seenHidden[$colName])
                ) {
                    $seenHidden[$colName] = true;
                    $hiddenColumns[] = $colName;
                    if (count($hiddenColumns) >= TablePreferencesManager::MAX_COLUMNS) {
                        break;
                    }
                }
            }
        }
        if ($declaredCols !== [] && count($hiddenColumns) >= count($declaredCols)) {
            $hiddenColumns = [];
        }

        return new SavedViewState(
            tab: $tab,
            q: $q,
            filters: $filters,
            rules: $rules,
            sort: $sort,
            dir: $dir,
            column_order: $columnOrder,
            hidden_columns: $hiddenColumns,
        );
    }

    /**
     * @param  class-string<Model>  $ownerModelClass
     */
    public static function toItem(
        Panel $panel,
        Authenticatable $user,
        string $userId,
        bool $canSharePanel,
        string $ownerModelClass,
        Table $table,
        object $row,
    ): SavedViewItem {
        $rawState = [];
        if (isset($row->state) && is_string($row->state)) {
            $decoded = json_decode($row->state, true);
            if (is_array($decoded)) {
                $rawState = $decoded;
            }
        }

        $isShared = (bool) ($row->is_shared ?? false);
        $ownerId = (string) ($row->owner_id ?? '');
        $canManage = (! $isShared && $ownerId === $userId) || ($isShared && $canSharePanel);

        return new SavedViewItem(
            id: (string) ($row->id ?? ''),
            name: (string) ($row->name ?? ''),
            is_shared: $isShared,
            can_manage: $canManage,
            state: self::sanitizeStoredState($panel, $user, $ownerModelClass, $table, $rawState),
        );
    }

    /**
     * @param  class-string<Model>  $ownerModelClass
     * @return list<SavedViewItem>
     */
    public static function listForUser(
        Panel $panel,
        Authenticatable $user,
        string $userId,
        string $resourceSlug,
        string $ownerModelClass,
        Table $table,
    ): array {
        $canSharePanel = $panel->canShareViews($user);

        $rows = DB::table(self::TABLE)
            ->where('panel_id', $panel->getId())
            ->where('resource', $resourceSlug)
            ->where(static function (QueryBuilder $q) use ($userId): void {
                $q->where('is_shared', true)
                    ->orWhere(static function (QueryBuilder $sq) use ($userId): void {
                        $sq->where('is_shared', false)
                            ->where('owner_id', $userId);
                    });
            })
            ->orderByDesc('is_shared')
            ->orderBy('position')
            ->orderBy('id')
            ->get();

        $items = [];
        foreach ($rows as $row) {
            $items[] = self::toItem($panel, $user, $userId, $canSharePanel, $ownerModelClass, $table, $row);
        }

        return $items;
    }

    public static function findInResource(string $panelId, string $resourceSlug, int $id): ?object
    {
        return DB::table(self::TABLE)
            ->where('panel_id', $panelId)
            ->where('resource', $resourceSlug)
            ->where('id', $id)
            ->first();
    }

    public static function countForOwner(string $panelId, string $resourceSlug, string $ownerId): int
    {
        return DB::table(self::TABLE)
            ->where('panel_id', $panelId)
            ->where('resource', $resourceSlug)
            ->where('owner_id', $ownerId)
            ->count();
    }

    public static function countShared(string $panelId, string $resourceSlug): int
    {
        return DB::table(self::TABLE)
            ->where('panel_id', $panelId)
            ->where('resource', $resourceSlug)
            ->where('is_shared', true)
            ->count();
    }

    public static function nextPosition(string $panelId, string $resourceSlug, string $ownerId, bool $isShared): int
    {
        $query = DB::table(self::TABLE)
            ->where('panel_id', $panelId)
            ->where('resource', $resourceSlug)
            ->where('is_shared', $isShared);

        if (! $isShared) {
            $query->where('owner_id', $ownerId);
        }

        $max = $query->max('position');

        return $max === null ? 0 : ((int) $max) + 1;
    }

    public static function insertView(
        string $panelId,
        string $resourceSlug,
        string $ownerId,
        string $name,
        bool $isShared,
        SavedViewState $state,
    ): object {
        $stateJson = Json::encode($state);
        $position = self::nextPosition($panelId, $resourceSlug, $ownerId, $isShared);
        $now = CarbonImmutable::now('UTC')->toDateTimeString();

        $id = DB::table(self::TABLE)->insertGetId([
            'panel_id' => $panelId,
            'resource' => $resourceSlug,
            'owner_id' => $ownerId,
            'name' => $name,
            'is_shared' => $isShared,
            'state' => $stateJson,
            'position' => $position,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        return (object) [
            'id' => $id,
            'panel_id' => $panelId,
            'resource' => $resourceSlug,
            'owner_id' => $ownerId,
            'name' => $name,
            'is_shared' => $isShared,
            'state' => $stateJson,
            'position' => $position,
        ];
    }

    public static function updateView(
        int $id,
        string $name,
        bool $isShared,
        string $stateJson,
        int $position,
    ): object {
        $now = CarbonImmutable::now('UTC')->toDateTimeString();

        DB::table(self::TABLE)
            ->where('id', $id)
            ->update([
                'name' => $name,
                'is_shared' => $isShared,
                'state' => $stateJson,
                'position' => $position,
                'updated_at' => $now,
            ]);

        $row = DB::table(self::TABLE)->where('id', $id)->first();

        return $row ?? (object) [
            'id' => $id,
            'name' => $name,
            'is_shared' => $isShared,
            'state' => $stateJson,
            'position' => $position,
        ];
    }

    public static function deleteView(int $id): void
    {
        DB::table(self::TABLE)->where('id', $id)->delete();
    }
}
