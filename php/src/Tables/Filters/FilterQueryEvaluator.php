<?php

declare(strict_types=1);

namespace Tinoleaf\Tables\Filters;

use Carbon\CarbonImmutable;
use Carbon\CarbonTimeZone;
use Closure;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use JsonException;
use stdClass;
use Throwable;
use Tinoleaf\Console\Support\SensitiveFields;
use Tinoleaf\Console\Support\SensitiveReason;
use Tinoleaf\Database\RecordScope;
use Tinoleaf\Panel;
use Tinoleaf\Schema\BadgeColumn as SchemaBadgeColumn;
use Tinoleaf\Schema\BadgeOption;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\Column as SchemaColumn;
use Tinoleaf\Schema\DateColumn as SchemaDateColumn;
use Tinoleaf\Schema\DateFormat;
use Tinoleaf\Schema\DateRangeFilter as SchemaDateRangeFilter;
use Tinoleaf\Schema\FilterFieldKind;
use Tinoleaf\Schema\FilterFieldSpec;
use Tinoleaf\Schema\FilterRuleOp;
use Tinoleaf\Schema\ImageColumn as SchemaImageColumn;
use Tinoleaf\Schema\MoneyColumn as SchemaMoneyColumn;
use Tinoleaf\Schema\NumberColumn as SchemaNumberColumn;
use Tinoleaf\Schema\SelectFilter as SchemaSelectFilter;
use Tinoleaf\Schema\TernaryFilter as SchemaTernaryFilter;
use Tinoleaf\Schema\TextColumn as SchemaTextColumn;
use Tinoleaf\Schema\ToggleColumn as SchemaToggleColumn;
use Tinoleaf\Search\Search;
use Tinoleaf\Support\BelongsToSpec;
use Tinoleaf\Support\KeyParser;
use Tinoleaf\Support\Values;
use Tinoleaf\Tables\Columns\BadgeColumn;
use Tinoleaf\Tables\Columns\Column;
use Tinoleaf\Tables\Columns\DateColumn;
use Tinoleaf\Tables\Columns\ImageColumn;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\NumberColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Columns\ToggleColumn;
use Tinoleaf\Tables\Table;

/**
 * Resolves `Table.advanced_filters` specifications and evaluates `DateRangeFilter` (`filter[name]=from..to`)
 * plus sentence-based `FilterQuery` (`?rules=<JSON>`) inside `RecordScope::narrow` (`http-contract.md` §5).
 */
final class FilterQueryEvaluator
{
    public const int MAX_RULES_BYTES = 2048;

    public const int MAX_RULES_COUNT = 10;

    public const int MAX_RULE_VALUE_CHARS = 200;

    /** Largest number of days of a `next_days` rule. */
    private const int MAX_NEXT_DAYS = 3650;

    /**
     * Resolves all server-side advanced filter entries for `$table` (before per-user `belongs_to` gating).
     *
     * @param  list<string>  $hiddenColumns
     * @return list<array{
     *     spec: FilterFieldSpec,
     *     column: string,
     *     relation: ?BelongsToSpec,
     *     temporalFormat: ?DateFormat
     * }>
     */
    public static function resolveEntries(Table $table, array $hiddenColumns = []): array
    {
        $entries = [];
        $hiddenMap = array_fill_keys($hiddenColumns, true);

        if ($table->hasAutoAdvancedFilters()) {
            $maskedIdCols = [];
            foreach ($table->getColumns() as $col) {
                if ($col instanceof TextColumn && $col->isMaskVnId()) {
                    $maskedIdCols[$col->column()] = true;
                    $maskedIdCols[$col->name()] = true;
                }
            }

            foreach ($table->getColumns() as $col) {
                if ($col instanceof TextColumn && $col->isMaskVnId()) {
                    continue;
                }
                $colName = self::columnSourceName($col);
                if (
                    $colName === ''
                    || isset($hiddenMap[$colName])
                    || isset($maskedIdCols[$colName])
                    || self::isBlockedAdvancedColumn($colName)
                ) {
                    continue;
                }
                if (self::hasEntryNamed($entries, $colName)) {
                    continue;
                }
                $derived = self::deriveFromColumn($col, $table->getFilters());
                if ($derived !== null) {
                    $entries[] = $derived;
                }
            }

            foreach ($table->getFilters() as $flt) {
                $fltName = self::filterSourceName($flt);
                if (
                    $fltName === ''
                    || isset($hiddenMap[$fltName])
                    || isset($maskedIdCols[$fltName])
                    || self::isBlockedAdvancedColumn($fltName)
                ) {
                    continue;
                }
                if (self::hasEntryNamed($entries, $fltName)) {
                    continue;
                }
                $derived = self::deriveFromFilter($flt);
                if ($derived !== null) {
                    $entries[] = $derived;
                }
            }
        }

        foreach ($table->getExplicitAdvancedFilters() as $explicit) {
            if ($explicit instanceof AdvancedFilterField) {
                $entry = [
                    'spec' => $explicit->toSchema(),
                    'column' => $explicit->getColumn(),
                    'relation' => $explicit->getRelationship(),
                    'temporalFormat' => $explicit->getTemporalFormat(),
                ];
            } else {
                $entry = [
                    'spec' => $explicit,
                    'column' => $explicit->name,
                    'relation' => null,
                    'temporalFormat' => null,
                ];
            }

            if ($table->hasAutoAdvancedFilters()) {
                $replaced = false;
                foreach ($entries as $idx => $existing) {
                    if ($existing['spec']->name === $entry['spec']->name) {
                        $entries[$idx] = $entry;
                        $replaced = true;
                        break;
                    }
                }
                if ($replaced) {
                    continue;
                }
            }

            $entries[] = $entry;
        }

        return $entries;
    }

    /**
     * Resolves `Table.advanced_filters` schema DTOs gated for `$user` (stripping `belongs_to` entries
     * whose target resource denies `canViewAny($user)`).
     *
     * @param  ?class-string<Model>  $ownerModelClass
     * @return list<FilterFieldSpec>
     */
    public static function resolveSchemaSpecs(
        Table $table,
        ?Panel $panel = null,
        ?Authenticatable $user = null,
        ?string $ownerModelClass = null,
    ): array {
        $hiddenColumns = [];
        if ($ownerModelClass !== null && class_exists($ownerModelClass) && is_subclass_of($ownerModelClass, Model::class)) {
            /** @var Model $proto */
            $proto = new $ownerModelClass;
            $hiddenColumns = array_map(strval(...), $proto->getHidden());
        }

        $entries = self::resolveEntries($table, $hiddenColumns);
        $specs = [];
        foreach ($entries as $entry) {
            $rel = $entry['relation'];
            if ($rel !== null && $panel !== null && $user !== null && $ownerModelClass !== null) {
                $targetResource = RecordScope::resolveTargetResource($panel, $ownerModelClass, $rel->target);
                if ($targetResource === null || ! $targetResource::canViewAny($user)) {
                    continue;
                }
            }
            $specs[] = $entry['spec'];
        }

        return $specs;
    }

    /**
     * Evaluates a `DateRangeFilter` (`filter[name]=from..to`) and narrows `$query` when valid.
     * Returns `true` when valid (or empty/`".."`), `false` when malformed or out of bounds (`422`).
     *
     * @param  Builder<Model>  $query
     */
    public static function applyDateRangeFilter(
        Builder $query,
        Model $prototype,
        Table $table,
        DateRangeFilter|SchemaDateRangeFilter $filter,
        string $rawVal,
        string $timezone,
    ): bool {
        if ($rawVal === '' || $rawVal === '..') {
            return true;
        }
        if (! str_contains($rawVal, '..')) {
            return false;
        }

        [$left, $right] = explode('..', $rawVal, 2);
        $from = null;
        if ($left !== '') {
            $from = DateRangeFilter::parseIsoDateStrict($left);
            if ($from === null) {
                return false;
            }
        }

        $to = null;
        if ($right !== '') {
            $to = DateRangeFilter::parseIsoDateStrict($right);
            if ($to === null) {
                return false;
            }
        }

        if ($from !== null && $to !== null && strcmp($from, $to) > 0) {
            return false;
        }

        $minDate = $filter instanceof DateRangeFilter ? $filter->getMinDate() : $filter->min_date;
        $maxDate = $filter instanceof DateRangeFilter ? $filter->getMaxDate() : $filter->max_date;

        if ($minDate !== null && $minDate !== '') {
            if (($from !== null && strcmp($from, $minDate) < 0) || ($to !== null && strcmp($to, $minDate) < 0)) {
                return false;
            }
        }
        if ($maxDate !== null && $maxDate !== '') {
            if (($from !== null && strcmp($from, $maxDate) > 0) || ($to !== null && strcmp($to, $maxDate) > 0)) {
                return false;
            }
        }

        $colName = $filter instanceof DateRangeFilter ? $filter->getName() : $filter->name;
        $explicitFormat = $filter instanceof DateRangeFilter ? $filter->getExplicitFormat() : null;
        $format = self::resolveTemporalFormat($prototype, $table, $colName, $explicitFormat);
        $qualifiedCol = $prototype->qualifyColumn($colName);

        if ($format === DateFormat::Date) {
            if ($from !== null) {
                $query->whereDate($qualifiedCol, '>=', $from);
            }
            if ($to !== null) {
                $query->whereDate($qualifiedCol, '<=', $to);
            }

            return true;
        }

        $bounds = self::resolveDatetimeBounds($from, $to, $timezone);
        if ($bounds === null) {
            return false;
        }
        [$start, $end] = $bounds;
        if ($start !== null) {
            $query->where($qualifiedCol, '>=', $start);
        }
        if ($end !== null) {
            $query->where($qualifiedCol, '<', $end);
        }

        return true;
    }

    /**
     * Validates and applies `?rules=<JSON>` inside `RecordScope::narrow($query, ...)`.
     * Returns `true` when `rules` is absent/blank or valid, `false` when validation fails (`422` at `rules`).
     *
     * @param  Builder<Model>  $query
     * @param  class-string<Model>  $modelClass
     */
    public static function applyRules(
        Builder $query,
        Panel $panel,
        Authenticatable $user,
        Model $prototype,
        string $modelClass,
        Table $table,
        Request $request,
        string $timezone,
    ): bool {
        if (! $request->query->has('rules')) {
            return true;
        }

        $rawRules = $request->query('rules');
        if ($rawRules === null) {
            return true;
        }
        if (! is_string($rawRules)) {
            return false;
        }
        if (trim($rawRules) === '') {
            return true;
        }
        if (strlen($rawRules) > self::MAX_RULES_BYTES) {
            return false;
        }

        $hiddenColumns = array_map(strval(...), $prototype->getHidden());
        $entries = self::resolveEntries($table, $hiddenColumns);
        if ($entries === []) {
            return false;
        }

        try {
            $decoded = json_decode($rawRules, false, 16, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            return false;
        }

        if (! ($decoded instanceof stdClass)) {
            return false;
        }

        $topVars = get_object_vars($decoded);
        foreach (array_keys($topVars) as $key) {
            if ($key !== 'match' && $key !== 'rules') {
                return false;
            }
        }

        $match = $topVars['match'] ?? null;
        $rawList = $topVars['rules'] ?? null;
        if (($match !== 'all' && $match !== 'any') || ! is_array($rawList) || ! array_is_list($rawList)) {
            return false;
        }

        $count = count($rawList);
        if ($count < 1 || $count > self::MAX_RULES_COUNT) {
            return false;
        }

        /** @var array<string, array{spec: FilterFieldSpec, column: string, relation: ?BelongsToSpec, temporalFormat: ?DateFormat}> $byName */
        $byName = [];
        foreach ($entries as $entry) {
            $byName[$entry['spec']->name] = $entry;
        }

        /** @var list<Closure(Builder<Model>): void> $clauses */
        $clauses = [];
        foreach ($rawList as $rawRule) {
            if (! ($rawRule instanceof stdClass)) {
                return false;
            }
            $ruleVars = get_object_vars($rawRule);
            foreach (array_keys($ruleVars) as $rk) {
                if (! in_array($rk, ['field', 'op', 'value', 'value_to'], true)) {
                    return false;
                }
            }

            $fieldName = $ruleVars['field'] ?? null;
            $opRaw = $ruleVars['op'] ?? null;
            if (! is_string($fieldName) || ! is_string($opRaw) || ! isset($byName[$fieldName])) {
                return false;
            }

            $op = FilterRuleOp::tryFrom($opRaw);
            if ($op === null) {
                return false;
            }

            $value = $ruleVars['value'] ?? null;
            $valueTo = $ruleVars['value_to'] ?? null;
            if (! self::isJsonScalar($value) || ! self::isJsonScalar($valueTo)) {
                return false;
            }

            $clause = self::compileRule(
                query: $query,
                panel: $panel,
                user: $user,
                prototype: $prototype,
                modelClass: $modelClass,
                table: $table,
                entry: $byName[$fieldName],
                op: $op,
                value: $value,
                valueTo: $valueTo,
                timezone: $timezone,
            );
            if ($clause === null) {
                return false;
            }
            $clauses[] = $clause;
        }

        // Security invariant: wrap the entire FilterQuery inside RecordScope::narrow so match === 'any' (OR)
        // is strictly parenthesized after Resource::query($user) and soft-delete scoping.
        RecordScope::narrow($query, static function (Builder $group) use ($match, $clauses): Builder {
            if ($match === 'all') {
                foreach ($clauses as $clause) {
                    $group->where(static function (Builder $sub) use ($clause): void {
                        $clause($sub);
                    });
                }

                return $group;
            }

            foreach ($clauses as $idx => $clause) {
                if ($idx === 0) {
                    $group->where(static function (Builder $sub) use ($clause): void {
                        $clause($sub);
                    });
                } else {
                    $group->orWhere(static function (Builder $sub) use ($clause): void {
                        $clause($sub);
                    });
                }
            }

            return $group;
        });

        return true;
    }

    public static function isBlockedAdvancedColumn(string $name): bool
    {
        return $name === 'deleted_at'
            || SensitiveFields::forbiddenInGlobalSearch($name) !== SensitiveReason::None;
    }

    /**
     * @param  Builder<Model>  $query
     * @param  class-string<Model>  $modelClass
     * @param  array{spec: FilterFieldSpec, column: string, relation: ?BelongsToSpec, temporalFormat: ?DateFormat}  $entry
     * @return ?Closure(Builder<Model>): void
     */
    private static function compileRule(
        Builder $query,
        Panel $panel,
        Authenticatable $user,
        Model $prototype,
        string $modelClass,
        Table $table,
        array $entry,
        FilterRuleOp $op,
        string|int|float|bool|null $value,
        string|int|float|bool|null $valueTo,
        string $timezone,
    ): ?Closure {
        $hasValue = $value !== null;
        $hasValueTo = $valueTo !== null;

        $relativeToToday = in_array(
            $op,
            [FilterRuleOp::Today, FilterRuleOp::Past, FilterRuleOp::Upcoming, FilterRuleOp::NextDays],
            true,
        );
        if ($relativeToToday && $entry['spec']->kind !== FilterFieldKind::Date) {
            return null;
        }

        if (
            $op === FilterRuleOp::IsEmpty || $op === FilterRuleOp::IsNotEmpty
            || ($relativeToToday && $op !== FilterRuleOp::NextDays)
        ) {
            if ($hasValue || $hasValueTo) {
                return null;
            }
        } elseif ($op === FilterRuleOp::Between) {
            if (! $hasValue || ! $hasValueTo) {
                return null;
            }
        } elseif (! $hasValue || $hasValueTo) {
            return null;
        }

        if ($relativeToToday) {
            $fixed = self::onFixedDates($op, $value, $timezone);
            if ($fixed === null) {
                return null;
            }
            [$op, $value, $valueTo] = $fixed;
        }

        $qualifiedCol = $prototype->qualifyColumn($entry['column']);

        return match ($entry['spec']->kind) {
            FilterFieldKind::Text => self::compileTextRule(
                $query,
                $panel,
                $user,
                $prototype,
                $modelClass,
                $entry,
                $qualifiedCol,
                $op,
                $value,
            ),
            FilterFieldKind::Number => self::compileNumberRule($qualifiedCol, $op, $value, $valueTo),
            FilterFieldKind::Money => self::compileMoneyRule($qualifiedCol, $op, $value, $valueTo),
            FilterFieldKind::Date => self::compileDateRule(
                $prototype,
                $table,
                $entry,
                $qualifiedCol,
                $op,
                $value,
                $valueTo,
                $timezone,
            ),
            FilterFieldKind::Select => self::compileSelectRule($prototype, $entry, $qualifiedCol, $op, $value),
            FilterFieldKind::Boolean => self::compileBooleanRule($qualifiedCol, $op, $value),
        };
    }

    /**
     * @param  Builder<Model>  $query
     * @param  class-string<Model>  $modelClass
     * @param  array{spec: FilterFieldSpec, column: string, relation: ?BelongsToSpec, temporalFormat: ?DateFormat}  $entry
     * @return ?Closure(Builder<Model>): void
     */
    private static function compileTextRule(
        Builder $query,
        Panel $panel,
        Authenticatable $user,
        Model $prototype,
        string $modelClass,
        array $entry,
        string $qualifiedCol,
        FilterRuleOp $op,
        string|int|float|bool|null $value,
    ): ?Closure {
        $rel = $entry['relation'];
        if ($rel !== null) {
            return self::compileBelongsToTextRule($query, $panel, $user, $modelClass, $rel, $qualifiedCol, $op, $value);
        }

        return match ($op) {
            FilterRuleOp::IsEmpty => static function (Builder $g) use ($qualifiedCol): void {
                $g->whereNull($qualifiedCol)->orWhere($qualifiedCol, '=', '');
            },
            FilterRuleOp::IsNotEmpty => static function (Builder $g) use ($qualifiedCol): void {
                $g->whereNotNull($qualifiedCol)->where($qualifiedCol, '!=', '');
            },
            FilterRuleOp::Eq => (static function () use ($qualifiedCol, $value): ?Closure {
                $text = self::extractNonEmptyString($value);
                if ($text === null) {
                    return null;
                }

                return static function (Builder $g) use ($qualifiedCol, $text): void {
                    $g->where($qualifiedCol, '=', $text);
                };
            })(),
            FilterRuleOp::Neq => (static function () use ($qualifiedCol, $value): ?Closure {
                $text = self::extractNonEmptyString($value);
                if ($text === null) {
                    return null;
                }

                return static function (Builder $g) use ($qualifiedCol, $text): void {
                    $g->whereNull($qualifiedCol)->orWhere($qualifiedCol, '!=', $text);
                };
            })(),
            FilterRuleOp::Contains => (static function () use ($query, $prototype, $entry, $value): ?Closure {
                $text = self::extractNonEmptyString($value);
                if ($text === null || mb_trim($text) === '') {
                    return null;
                }
                $compiled = Search::columnExpressions($query, $prototype->getTable(), [$entry['column']], $text);
                if ($compiled === null) {
                    return null;
                }
                [$conditions, $pattern] = $compiled;
                $sql = $conditions[0];

                return static function (Builder $g) use ($sql, $pattern): void {
                    $g->whereRaw($sql, [$pattern]);
                };
            })(),
            default => null,
        };
    }

    /**
     * @param  Builder<Model>  $query
     * @param  class-string<Model>  $modelClass
     * @return ?Closure(Builder<Model>): void
     */
    private static function compileBelongsToTextRule(
        Builder $query,
        Panel $panel,
        Authenticatable $user,
        string $modelClass,
        BelongsToSpec $rel,
        string $qualifiedFk,
        FilterRuleOp $op,
        string|int|float|bool|null $value,
    ): ?Closure {
        $targetResource = RecordScope::resolveTargetResource($panel, $modelClass, $rel->target);
        if ($targetResource === null || ! $targetResource::canViewAny($user)) {
            return null;
        }

        $buildLiveIdSub = static function (?Closure $narrowTarget = null) use ($query, $targetResource, $user): \Illuminate\Database\Query\Builder {
            $targetLive = RecordScope::query($targetResource, $user, RecordScope::SCOPE_LIVE);
            $targetModel = $targetLive->getModel();
            if ($narrowTarget !== null) {
                $narrowTarget($targetLive, $targetModel);
            }
            $targetPk = $targetModel->getKeyName();

            return $query->getQuery()->newQuery()
                ->fromSub($targetLive->reorder()->toBase(), '_tl_rel')
                ->select('_tl_rel.'.$targetPk);
        };

        return match ($op) {
            FilterRuleOp::IsEmpty => static function (Builder $g) use ($qualifiedFk, $buildLiveIdSub): void {
                $sub = $buildLiveIdSub();
                $g->whereNull($qualifiedFk)->orWhereNotIn($qualifiedFk, $sub);
            },
            FilterRuleOp::IsNotEmpty => static function (Builder $g) use ($qualifiedFk, $buildLiveIdSub): void {
                $g->whereIn($qualifiedFk, $buildLiveIdSub());
            },
            FilterRuleOp::Eq => (static function () use ($qualifiedFk, $rel, $value, $buildLiveIdSub): ?Closure {
                $text = self::extractNonEmptyString($value);
                if ($text === null) {
                    return null;
                }

                return static function (Builder $g) use ($qualifiedFk, $rel, $text, $buildLiveIdSub): void {
                    $sub = $buildLiveIdSub(static function (Builder $tl, Model $tm) use ($rel, $text): void {
                        $tl->where($tm->qualifyColumn($rel->titleColumn), '=', $text);
                    });
                    $g->whereIn($qualifiedFk, $sub);
                };
            })(),
            FilterRuleOp::Neq => (static function () use ($qualifiedFk, $rel, $value, $buildLiveIdSub): ?Closure {
                $text = self::extractNonEmptyString($value);
                if ($text === null) {
                    return null;
                }

                return static function (Builder $g) use ($qualifiedFk, $rel, $text, $buildLiveIdSub): void {
                    $sub = $buildLiveIdSub(static function (Builder $tl, Model $tm) use ($rel, $text): void {
                        $tl->where($tm->qualifyColumn($rel->titleColumn), '=', $text);
                    });
                    $g->whereNull($qualifiedFk)->orWhereNotIn($qualifiedFk, $sub);
                };
            })(),
            FilterRuleOp::Contains => (static function () use ($qualifiedFk, $rel, $value, $buildLiveIdSub): ?Closure {
                $text = self::extractNonEmptyString($value);
                if ($text === null || mb_trim($text) === '') {
                    return null;
                }

                return static function (Builder $g) use ($qualifiedFk, $rel, $text, $buildLiveIdSub): void {
                    $sub = $buildLiveIdSub(static function (Builder $tl, Model $tm) use ($rel, $text): void {
                        Search::apply($tl, $tm->getTable(), [$rel->titleColumn], $text);
                    });
                    $g->whereIn($qualifiedFk, $sub);
                };
            })(),
            default => null,
        };
    }

    /**
     * @return ?Closure(Builder<Model>): void
     */
    private static function compileNumberRule(
        string $qualifiedCol,
        FilterRuleOp $op,
        string|int|float|bool|null $value,
        string|int|float|bool|null $valueTo,
    ): ?Closure {
        if ($op === FilterRuleOp::IsEmpty) {
            return static function (Builder $g) use ($qualifiedCol): void {
                $g->whereNull($qualifiedCol);
            };
        }
        if ($op === FilterRuleOp::IsNotEmpty) {
            return static function (Builder $g) use ($qualifiedCol): void {
                $g->whereNotNull($qualifiedCol);
            };
        }
        if ($op === FilterRuleOp::Between) {
            $low = self::parseNumericScalar($value);
            $high = self::parseNumericScalar($valueTo);
            if ($low === null || $high === null || (float) $low > (float) $high) {
                return null;
            }

            return static function (Builder $g) use ($qualifiedCol, $low, $high): void {
                $g->where($qualifiedCol, '>=', $low)->where($qualifiedCol, '<=', $high);
            };
        }
        if ($op === FilterRuleOp::Contains) {
            return null;
        }

        $bound = self::parseNumericScalar($value);
        if ($bound === null) {
            return null;
        }

        return self::compareScalarClause($qualifiedCol, $op, $bound);
    }

    /**
     * @return ?Closure(Builder<Model>): void
     */
    private static function compileMoneyRule(
        string $qualifiedCol,
        FilterRuleOp $op,
        string|int|float|bool|null $value,
        string|int|float|bool|null $valueTo,
    ): ?Closure {
        if ($op === FilterRuleOp::IsEmpty) {
            return static function (Builder $g) use ($qualifiedCol): void {
                $g->whereNull($qualifiedCol);
            };
        }
        if ($op === FilterRuleOp::IsNotEmpty) {
            return static function (Builder $g) use ($qualifiedCol): void {
                $g->whereNotNull($qualifiedCol);
            };
        }
        if ($op === FilterRuleOp::Between) {
            $low = self::parseIntScalar($value);
            $high = self::parseIntScalar($valueTo);
            if ($low === null || $high === null || $low > $high) {
                return null;
            }

            return static function (Builder $g) use ($qualifiedCol, $low, $high): void {
                $g->where($qualifiedCol, '>=', $low)->where($qualifiedCol, '<=', $high);
            };
        }
        if ($op === FilterRuleOp::Contains) {
            return null;
        }

        $bound = self::parseIntScalar($value);
        if ($bound === null) {
            return null;
        }

        return self::compareScalarClause($qualifiedCol, $op, $bound);
    }

    /**
     * @param  array{spec: FilterFieldSpec, column: string, relation: ?BelongsToSpec, temporalFormat: ?DateFormat}  $entry
     * @return ?Closure(Builder<Model>): void
     */
    private static function compileDateRule(
        Model $prototype,
        Table $table,
        array $entry,
        string $qualifiedCol,
        FilterRuleOp $op,
        string|int|float|bool|null $value,
        string|int|float|bool|null $valueTo,
        string $timezone,
    ): ?Closure {
        if ($op === FilterRuleOp::IsEmpty) {
            return static function (Builder $g) use ($qualifiedCol): void {
                $g->whereNull($qualifiedCol);
            };
        }
        if ($op === FilterRuleOp::IsNotEmpty) {
            return static function (Builder $g) use ($qualifiedCol): void {
                $g->whereNotNull($qualifiedCol);
            };
        }
        // `compileRule` turned the operators relative to today into comparisons with fixed dates.
        if (
            $op === FilterRuleOp::Contains || $op === FilterRuleOp::Today || $op === FilterRuleOp::Past
            || $op === FilterRuleOp::Upcoming || $op === FilterRuleOp::NextDays
        ) {
            return null;
        }

        $format = self::resolveTemporalFormat($prototype, $table, $entry['column'], $entry['temporalFormat']);

        if ($op === FilterRuleOp::Between) {
            $lowStr = self::extractNonEmptyString($value);
            $highStr = self::extractNonEmptyString($valueTo);
            $low = $lowStr !== null ? DateRangeFilter::parseIsoDateStrict($lowStr) : null;
            $high = $highStr !== null ? DateRangeFilter::parseIsoDateStrict($highStr) : null;
            if ($low === null || $high === null || strcmp($low, $high) > 0) {
                return null;
            }
            if ($format === DateFormat::Date) {
                return static function (Builder $g) use ($qualifiedCol, $low, $high): void {
                    $g->whereDate($qualifiedCol, '>=', $low)->whereDate($qualifiedCol, '<=', $high);
                };
            }
            $bounds = self::resolveDatetimeBounds($low, $high, $timezone);
            if ($bounds === null || $bounds[0] === null || $bounds[1] === null) {
                return null;
            }
            [$start, $end] = $bounds;

            return static function (Builder $g) use ($qualifiedCol, $start, $end): void {
                $g->where($qualifiedCol, '>=', $start)->where($qualifiedCol, '<', $end);
            };
        }

        $dateStr = self::extractNonEmptyString($value);
        $d = $dateStr !== null ? DateRangeFilter::parseIsoDateStrict($dateStr) : null;
        if ($d === null) {
            return null;
        }

        if ($format === DateFormat::Date) {
            return match ($op) {
                FilterRuleOp::Eq => static function (Builder $g) use ($qualifiedCol, $d): void {
                    $g->whereDate($qualifiedCol, '=', $d);
                },
                FilterRuleOp::Neq => static function (Builder $g) use ($qualifiedCol, $d): void {
                    $g->whereNull($qualifiedCol)->orWhereDate($qualifiedCol, '!=', $d);
                },
                FilterRuleOp::Gt => static function (Builder $g) use ($qualifiedCol, $d): void {
                    $g->whereDate($qualifiedCol, '>', $d);
                },
                FilterRuleOp::Gte => static function (Builder $g) use ($qualifiedCol, $d): void {
                    $g->whereDate($qualifiedCol, '>=', $d);
                },
                FilterRuleOp::Lt => static function (Builder $g) use ($qualifiedCol, $d): void {
                    $g->whereDate($qualifiedCol, '<', $d);
                },
                FilterRuleOp::Lte => static function (Builder $g) use ($qualifiedCol, $d): void {
                    $g->whereDate($qualifiedCol, '<=', $d);
                },
            };
        }

        $bounds = self::resolveDatetimeBounds($d, $d, $timezone);
        if ($bounds === null || $bounds[0] === null || $bounds[1] === null) {
            return null;
        }
        [$start, $end] = $bounds;

        return match ($op) {
            FilterRuleOp::Eq => static function (Builder $g) use ($qualifiedCol, $start, $end): void {
                $g->where($qualifiedCol, '>=', $start)->where($qualifiedCol, '<', $end);
            },
            FilterRuleOp::Neq => static function (Builder $g) use ($qualifiedCol, $start, $end): void {
                $g->whereNull($qualifiedCol)->orWhere($qualifiedCol, '<', $start)->orWhere($qualifiedCol, '>=', $end);
            },
            FilterRuleOp::Gt => static function (Builder $g) use ($qualifiedCol, $end): void {
                $g->where($qualifiedCol, '>=', $end);
            },
            FilterRuleOp::Gte => static function (Builder $g) use ($qualifiedCol, $start): void {
                $g->where($qualifiedCol, '>=', $start);
            },
            FilterRuleOp::Lt => static function (Builder $g) use ($qualifiedCol, $start): void {
                $g->where($qualifiedCol, '<', $start);
            },
            FilterRuleOp::Lte => static function (Builder $g) use ($qualifiedCol, $end): void {
                $g->where($qualifiedCol, '<', $end);
            },
        };
    }

    /**
     * @param  array{spec: FilterFieldSpec, column: string, relation: ?BelongsToSpec, temporalFormat: ?DateFormat}  $entry
     * @return ?Closure(Builder<Model>): void
     */
    private static function compileSelectRule(
        Model $prototype,
        array $entry,
        string $qualifiedCol,
        FilterRuleOp $op,
        string|int|float|bool|null $value,
    ): ?Closure {
        if ($op === FilterRuleOp::IsEmpty) {
            return static function (Builder $g) use ($qualifiedCol): void {
                $g->whereNull($qualifiedCol);
            };
        }
        if ($op === FilterRuleOp::IsNotEmpty) {
            return static function (Builder $g) use ($qualifiedCol): void {
                $g->whereNotNull($qualifiedCol);
            };
        }
        if ($op !== FilterRuleOp::Eq && $op !== FilterRuleOp::Neq) {
            return null;
        }

        $raw = self::extractNonEmptyString($value);
        if ($raw === null) {
            return null;
        }

        $allowed = false;
        foreach ($entry['spec']->options as $opt) {
            if ($opt->value === $raw) {
                $allowed = true;
                break;
            }
        }
        if (! $allowed) {
            return null;
        }

        $bound = $raw;
        if ($prototype->hasCast($entry['column'], ['int', 'integer'])) {
            $parsed = KeyParser::parseInt($raw);
            if ($parsed === null) {
                return null;
            }
            $bound = $parsed;
        }

        if ($op === FilterRuleOp::Neq) {
            return static function (Builder $g) use ($qualifiedCol, $bound): void {
                $g->whereNull($qualifiedCol)->orWhere($qualifiedCol, '!=', $bound);
            };
        }

        return static function (Builder $g) use ($qualifiedCol, $bound): void {
            $g->where($qualifiedCol, '=', $bound);
        };
    }

    /**
     * @return ?Closure(Builder<Model>): void
     */
    private static function compileBooleanRule(
        string $qualifiedCol,
        FilterRuleOp $op,
        string|int|float|bool|null $value,
    ): ?Closure {
        if ($op !== FilterRuleOp::Eq) {
            return null;
        }

        if (is_bool($value)) {
            $flag = $value;
        } elseif ($value === 'true') {
            $flag = true;
        } elseif ($value === 'false') {
            $flag = false;
        } else {
            return null;
        }

        return static function (Builder $g) use ($qualifiedCol, $flag): void {
            $g->where($qualifiedCol, '=', $flag);
        };
    }

    /**
     * @return ?Closure(Builder<Model>): void
     */
    private static function compareScalarClause(string $qualifiedCol, FilterRuleOp $op, int|float|string $bound): ?Closure
    {
        return match ($op) {
            FilterRuleOp::Eq => static function (Builder $g) use ($qualifiedCol, $bound): void {
                $g->where($qualifiedCol, '=', $bound);
            },
            FilterRuleOp::Neq => static function (Builder $g) use ($qualifiedCol, $bound): void {
                $g->whereNull($qualifiedCol)->orWhere($qualifiedCol, '!=', $bound);
            },
            FilterRuleOp::Gt => static function (Builder $g) use ($qualifiedCol, $bound): void {
                $g->where($qualifiedCol, '>', $bound);
            },
            FilterRuleOp::Gte => static function (Builder $g) use ($qualifiedCol, $bound): void {
                $g->where($qualifiedCol, '>=', $bound);
            },
            FilterRuleOp::Lt => static function (Builder $g) use ($qualifiedCol, $bound): void {
                $g->where($qualifiedCol, '<', $bound);
            },
            FilterRuleOp::Lte => static function (Builder $g) use ($qualifiedCol, $bound): void {
                $g->where($qualifiedCol, '<=', $bound);
            },
            default => null,
        };
    }

    /**
     * A rule relative to today, as the same rule on fixed dates. Today is the panel's, from the server's clock.
     *
     * @return ?array{0: FilterRuleOp, 1: string, 2: ?string}
     */
    private static function onFixedDates(
        FilterRuleOp $op,
        string|int|float|bool|null $value,
        string $timezone,
    ): ?array {
        $today = CarbonImmutable::now($timezone !== '' ? $timezone : 'UTC');
        $from = $today->format('Y-m-d');
        if ($op !== FilterRuleOp::NextDays) {
            return [
                match ($op) {
                    FilterRuleOp::Past => FilterRuleOp::Lt,
                    FilterRuleOp::Upcoming => FilterRuleOp::Gte,
                    default => FilterRuleOp::Eq,
                },
                $from,
                null,
            ];
        }
        $days = self::parseIntScalar($value);
        if ($days === null || $days < 1 || $days > self::MAX_NEXT_DAYS) {
            return null;
        }

        return [FilterRuleOp::Between, $from, $today->addDays($days)->format('Y-m-d')];
    }

    private static function resolveTemporalFormat(
        Model $prototype,
        Table $table,
        string $column,
        ?DateFormat $explicitFormat,
    ): DateFormat {
        if ($explicitFormat !== null) {
            return $explicitFormat;
        }

        foreach ($table->getColumns() as $col) {
            if ($col instanceof DateColumn && $col->column() === $column && $col->hasExplicitFormat()) {
                return $col->getFormat();
            }
            if ($col instanceof SchemaDateColumn && $col->name === $column) {
                return $col->format;
            }
        }

        if ($prototype->hasCast($column, ['date', 'immutable_date'])) {
            return DateFormat::Date;
        }

        return DateFormat::Datetime;
    }

    /**
     * Converts `[from, to]` (`YYYY-MM-DD`) in `$timezone` (`panel.timezone`) into `[from 00:00:00, (to + 1 day) 00:00:00)`
     * shifted to `Values::appTimezone()` for Eloquent parameter binding.
     *
     * @return ?array{0: ?CarbonImmutable, 1: ?CarbonImmutable}
     */
    private static function resolveDatetimeBounds(?string $from, ?string $to, string $timezone): ?array
    {
        try {
            $panelTz = new CarbonTimeZone($timezone !== '' ? $timezone : 'UTC');
            $appTz = new CarbonTimeZone(Values::appTimezone());

            $start = null;
            if ($from !== null) {
                [$y, $m, $d] = array_map(intval(...), explode('-', $from));
                $start = CarbonImmutable::create($y, $m, $d, 0, 0, 0, $panelTz)?->setTimezone($appTz);
                if ($start === null) {
                    return null;
                }
            }

            $end = null;
            if ($to !== null) {
                [$y, $m, $d] = array_map(intval(...), explode('-', $to));
                $end = CarbonImmutable::create($y, $m, $d, 0, 0, 0, $panelTz)?->addDay()->startOfDay()->setTimezone($appTz);
                if ($end === null) {
                    return null;
                }
            }

            return [$start, $end];
        } catch (Throwable) {
            return null;
        }
    }

    private static function isJsonScalar(mixed $v): bool
    {
        return $v === null || is_string($v) || is_int($v) || is_float($v) || is_bool($v);
    }

    private static function extractNonEmptyString(mixed $v): ?string
    {
        if (! is_string($v) || $v === '' || mb_strlen($v, 'UTF-8') > self::MAX_RULE_VALUE_CHARS) {
            return null;
        }

        return $v;
    }

    private static function parseIntScalar(mixed $v): ?int
    {
        if (is_int($v)) {
            return $v;
        }
        if (is_float($v)) {
            if (! is_finite($v) || floor($v) !== $v || $v < -9.0e15 || $v > 9.0e15) {
                return null;
            }

            return (int) $v;
        }
        if (is_string($v)) {
            if (mb_strlen($v, 'UTF-8') > self::MAX_RULE_VALUE_CHARS) {
                return null;
            }
            $trimmed = trim($v);
            if (preg_match('/\A[+-]?\d+\z/', $trimmed) !== 1) {
                return null;
            }
            $parsed = filter_var($trimmed, FILTER_VALIDATE_INT);

            return is_int($parsed) ? $parsed : null;
        }

        return null;
    }

    private static function parseNumericScalar(mixed $v): int|float|null
    {
        if (is_int($v)) {
            return $v;
        }
        if (is_float($v)) {
            if (! is_finite($v)) {
                return null;
            }
            if (floor($v) === $v && $v >= -9.0e15 && $v <= 9.0e15) {
                return (int) $v;
            }

            return $v;
        }
        if (is_string($v)) {
            if (mb_strlen($v, 'UTF-8') > self::MAX_RULE_VALUE_CHARS) {
                return null;
            }
            $trimmed = trim($v);
            if ($trimmed === '') {
                return null;
            }
            if (preg_match('/\A[+-]?\d+\z/', $trimmed) === 1) {
                $parsed = filter_var($trimmed, FILTER_VALIDATE_INT);
                if (is_int($parsed)) {
                    return $parsed;
                }
            }
            if (! is_numeric($trimmed)) {
                return null;
            }
            $flt = (float) $trimmed;

            return is_finite($flt) ? $flt : null;
        }

        return null;
    }

    /**
     * @param  list<array{spec: FilterFieldSpec, column: string, relation: ?BelongsToSpec, temporalFormat: ?DateFormat}>  $entries
     */
    private static function hasEntryNamed(array $entries, string $column): bool
    {
        foreach ($entries as $entry) {
            if ($entry['column'] === $column || $entry['spec']->name === $column) {
                return true;
            }
        }

        return false;
    }

    private static function columnSourceName(object $col): string
    {
        if ($col instanceof Column) {
            return $col->column();
        }
        $schema = $col instanceof SchemaColumn ? $col : (method_exists($col, 'toSchema') ? $col->toSchema() : null);
        if ($schema instanceof SchemaColumn && property_exists($schema, 'name') && is_string($schema->name)) {
            return str_contains($schema->name, '.') ? '' : $schema->name;
        }

        return '';
    }

    private static function filterSourceName(object $flt): string
    {
        if ($flt instanceof Filter) {
            return $flt->getName();
        }
        if ($flt instanceof SchemaSelectFilter || $flt instanceof SchemaTernaryFilter || $flt instanceof SchemaDateRangeFilter) {
            return $flt->name;
        }

        return '';
    }

    /**
     * @param  list<object>  $filters
     * @return ?array{spec: FilterFieldSpec, column: string, relation: ?BelongsToSpec, temporalFormat: ?DateFormat}
     */
    private static function deriveFromColumn(object $col, array $filters): ?array
    {
        if ($col instanceof ImageColumn || $col instanceof SchemaImageColumn) {
            return null;
        }

        if ($col instanceof TextColumn) {
            $source = $col->column();
            $label = $col->resolvedLabel();
            $rel = $col->getRelationship();
            if ($rel !== null) {
                return [
                    'spec' => new FilterFieldSpec(name: $source, label: $label, kind: FilterFieldKind::Text),
                    'column' => $source,
                    'relation' => $rel,
                    'temporalFormat' => null,
                ];
            }

            $staticSelectOpts = self::findMatchingSelectFilterOptions($source, $filters);
            if ($staticSelectOpts !== []) {
                return [
                    'spec' => new FilterFieldSpec(
                        name: $source,
                        label: $label,
                        kind: FilterFieldKind::Select,
                        options: $staticSelectOpts,
                    ),
                    'column' => $source,
                    'relation' => null,
                    'temporalFormat' => null,
                ];
            }

            return [
                'spec' => new FilterFieldSpec(name: $source, label: $label, kind: FilterFieldKind::Text),
                'column' => $source,
                'relation' => null,
                'temporalFormat' => null,
            ];
        }

        if ($col instanceof NumberColumn) {
            return [
                'spec' => new FilterFieldSpec(name: $col->column(), label: $col->resolvedLabel(), kind: FilterFieldKind::Number),
                'column' => $col->column(),
                'relation' => null,
                'temporalFormat' => null,
            ];
        }

        if ($col instanceof MoneyColumn) {
            return [
                'spec' => new FilterFieldSpec(
                    name: $col->column(),
                    label: $col->resolvedLabel(),
                    kind: FilterFieldKind::Money,
                    currency: $col->getCurrency(),
                ),
                'column' => $col->column(),
                'relation' => null,
                'temporalFormat' => null,
            ];
        }

        if ($col instanceof BadgeColumn) {
            $badgeOpts = $col->getOptions();
            if ($badgeOpts === []) {
                return null;
            }
            $choices = array_map(
                static fn (BadgeOption $o): Choice => new Choice(value: $o->value, label: $o->label),
                $badgeOpts,
            );

            return [
                'spec' => new FilterFieldSpec(
                    name: $col->column(),
                    label: $col->resolvedLabel(),
                    kind: FilterFieldKind::Select,
                    options: $choices,
                ),
                'column' => $col->column(),
                'relation' => null,
                'temporalFormat' => null,
            ];
        }

        if ($col instanceof ToggleColumn) {
            return [
                'spec' => new FilterFieldSpec(name: $col->column(), label: $col->resolvedLabel(), kind: FilterFieldKind::Boolean),
                'column' => $col->column(),
                'relation' => null,
                'temporalFormat' => null,
            ];
        }

        if ($col instanceof DateColumn) {
            $source = $col->column();
            $label = self::findMatchingDateRangeLabel($source, $filters) ?? $col->resolvedLabel();

            return [
                'spec' => new FilterFieldSpec(name: $source, label: $label, kind: FilterFieldKind::Date),
                'column' => $source,
                'relation' => null,
                'temporalFormat' => $col->hasExplicitFormat() ? $col->getFormat() : null,
            ];
        }

        $schema = $col instanceof SchemaColumn ? $col : (method_exists($col, 'toSchema') ? $col->toSchema() : null);
        if ($schema instanceof SchemaTextColumn && ! str_contains($schema->name, '.')) {
            return [
                'spec' => new FilterFieldSpec(name: $schema->name, label: $schema->label, kind: FilterFieldKind::Text),
                'column' => $schema->name,
                'relation' => null,
                'temporalFormat' => null,
            ];
        }
        if ($schema instanceof SchemaNumberColumn) {
            return [
                'spec' => new FilterFieldSpec(name: $schema->name, label: $schema->label, kind: FilterFieldKind::Number),
                'column' => $schema->name,
                'relation' => null,
                'temporalFormat' => null,
            ];
        }
        if ($schema instanceof SchemaMoneyColumn) {
            return [
                'spec' => new FilterFieldSpec(
                    name: $schema->name,
                    label: $schema->label,
                    kind: FilterFieldKind::Money,
                    currency: $schema->currency,
                ),
                'column' => $schema->name,
                'relation' => null,
                'temporalFormat' => null,
            ];
        }
        if ($schema instanceof SchemaBadgeColumn && $schema->options !== []) {
            $choices = array_map(
                static fn (BadgeOption $o): Choice => new Choice(value: $o->value, label: $o->label),
                $schema->options,
            );

            return [
                'spec' => new FilterFieldSpec(
                    name: $schema->name,
                    label: $schema->label,
                    kind: FilterFieldKind::Select,
                    options: $choices,
                ),
                'column' => $schema->name,
                'relation' => null,
                'temporalFormat' => null,
            ];
        }
        if ($schema instanceof SchemaToggleColumn) {
            return [
                'spec' => new FilterFieldSpec(name: $schema->name, label: $schema->label, kind: FilterFieldKind::Boolean),
                'column' => $schema->name,
                'relation' => null,
                'temporalFormat' => null,
            ];
        }
        if ($schema instanceof SchemaDateColumn) {
            return [
                'spec' => new FilterFieldSpec(name: $schema->name, label: $schema->label, kind: FilterFieldKind::Date),
                'column' => $schema->name,
                'relation' => null,
                'temporalFormat' => $schema->format,
            ];
        }

        return null;
    }

    /**
     * @return ?array{spec: FilterFieldSpec, column: string, relation: ?BelongsToSpec, temporalFormat: ?DateFormat}
     */
    private static function deriveFromFilter(object $flt): ?array
    {
        if ($flt instanceof SelectFilter) {
            $opts = $flt->getOptions();
            if ($opts !== []) {
                return [
                    'spec' => new FilterFieldSpec(
                        name: $flt->getName(),
                        label: $flt->getLabel(),
                        kind: FilterFieldKind::Select,
                        options: $opts,
                    ),
                    'column' => $flt->getName(),
                    'relation' => null,
                    'temporalFormat' => null,
                ];
            }
            if ($flt->hasRelationship()) {
                $target = (string) $flt->getRelationshipTarget();
                $titleCol = (string) ($flt->getRelationshipTitleColumn() ?? 'name');

                return [
                    'spec' => new FilterFieldSpec(name: $flt->getName(), label: $flt->getLabel(), kind: FilterFieldKind::Text),
                    'column' => $flt->getName(),
                    'relation' => new BelongsToSpec($target, $titleCol),
                    'temporalFormat' => null,
                ];
            }

            return null;
        }

        if ($flt instanceof SchemaSelectFilter && $flt->options !== []) {
            return [
                'spec' => new FilterFieldSpec(
                    name: $flt->name,
                    label: $flt->label,
                    kind: FilterFieldKind::Select,
                    options: $flt->options,
                ),
                'column' => $flt->name,
                'relation' => null,
                'temporalFormat' => null,
            ];
        }

        if ($flt instanceof TernaryFilter || $flt instanceof SchemaTernaryFilter) {
            $name = $flt instanceof TernaryFilter ? $flt->getName() : $flt->name;
            $label = $flt instanceof TernaryFilter ? $flt->getLabel() : $flt->label;

            return [
                'spec' => new FilterFieldSpec(name: $name, label: $label, kind: FilterFieldKind::Boolean),
                'column' => $name,
                'relation' => null,
                'temporalFormat' => null,
            ];
        }

        if ($flt instanceof DateRangeFilter || $flt instanceof SchemaDateRangeFilter) {
            $name = $flt instanceof DateRangeFilter ? $flt->getName() : $flt->name;
            $label = $flt instanceof DateRangeFilter ? $flt->getLabel() : $flt->label;
            $format = $flt instanceof DateRangeFilter ? $flt->getExplicitFormat() : null;

            return [
                'spec' => new FilterFieldSpec(name: $name, label: $label, kind: FilterFieldKind::Date),
                'column' => $name,
                'relation' => null,
                'temporalFormat' => $format,
            ];
        }

        return null;
    }

    /**
     * @param  list<object>  $filters
     * @return list<Choice>
     */
    private static function findMatchingSelectFilterOptions(string $column, array $filters): array
    {
        foreach ($filters as $flt) {
            if ($flt instanceof SelectFilter && $flt->getName() === $column && $flt->getOptions() !== []) {
                return $flt->getOptions();
            }
            if ($flt instanceof SchemaSelectFilter && $flt->name === $column && $flt->options !== []) {
                return $flt->options;
            }
        }

        return [];
    }

    /**
     * @param  list<object>  $filters
     */
    private static function findMatchingDateRangeLabel(string $column, array $filters): ?string
    {
        foreach ($filters as $flt) {
            if ($flt instanceof DateRangeFilter && $flt->getName() === $column) {
                return $flt->getLabel();
            }
            if ($flt instanceof SchemaDateRangeFilter && $flt->name === $column) {
                return $flt->label;
            }
        }

        return null;
    }
}
