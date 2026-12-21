<?php

declare(strict_types=1);

namespace Tinoleaf\Relations;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Validation\ValidationException;
use Tinoleaf\Contracts\PivotStorageContract;
use Tinoleaf\Database\RecordScope;
use Tinoleaf\Panel;
use Tinoleaf\Support\I18n;
use Tinoleaf\Support\Values;

/**
 * Reads, validates, and synchronizes `MultiSelect::belongsToMany(...)` join tables strictly within
 * the target resource's `Policy::viewAny` gate and live `Resource::query($user)` scope using pivot
 * subqueries instead of hydrating related models into PHP memory.
 */
final class PivotSynchronizer implements PivotStorageContract
{
    public const int DETACH_CHUNK_SIZE = 500;

    /**
     * @return array{keys: list<string>, labels: array<string, string>}
     */
    public function read(
        Panel $panel,
        Authenticatable $user,
        Model $record,
        string $eloquentRelation,
        string $titleColumn,
    ): array {
        $rel = self::resolveRelation($record, $eloquentRelation);
        if ($rel === null) {
            return ['keys' => [], 'labels' => []];
        }

        $targetResource = $panel->findResourceByModel($rel->getRelated()::class);
        if ($targetResource === null || ! $targetResource::canViewAny($user)) {
            return ['keys' => [], 'labels' => []];
        }

        $targetQuery = RecordScope::query($targetResource, $user, RecordScope::SCOPE_LIVE);
        $targetModel = $targetQuery->getModel();
        $keyName = $targetModel->getKeyName();
        $qualifiedKey = $targetModel->qualifyColumn($keyName);
        $qualifiedRelatedKey = $rel->getQualifiedRelatedKeyName();
        $qualifiedPivotRelatedKey = $rel->getQualifiedRelatedPivotKeyName();
        $qualifiedTitle = $targetModel->qualifyColumn($titleColumn);

        $scopedQuery = $targetQuery
            ->whereIn($qualifiedRelatedKey, $rel->newPivotQuery()->select($qualifiedPivotRelatedKey))
            ->orderBy($qualifiedKey);

        $selectCols = array_values(array_unique([$qualifiedKey, $qualifiedTitle]));
        $needsHydration = $targetModel->hasGetMutator($titleColumn)
            || $targetModel->hasAttributeGetMutator($titleColumn)
            || $targetModel->hasCast($titleColumn);

        $visibleKeys = [];
        $labels = [];
        $seen = [];

        if ($needsHydration) {
            foreach ($scopedQuery->get($selectCols) as $rec) {
                $key = Values::key($rec->getKey());
                if (isset($seen[$key])) {
                    continue;
                }
                $seen[$key] = true;
                $visibleKeys[] = $key;
                $title = Values::scalar($rec->getAttribute($titleColumn));
                if ($title !== null && (string) $title !== '') {
                    $labels[$key] = (string) $title;
                }
            }
        } else {
            foreach ($scopedQuery->toBase()->get($selectCols) as $row) {
                $rawKey = $row->{$keyName} ?? null;
                if ($rawKey === null) {
                    continue;
                }
                $key = Values::key($rawKey);
                if (isset($seen[$key])) {
                    continue;
                }
                $seen[$key] = true;
                $visibleKeys[] = $key;
                $title = Values::scalar($row->{$titleColumn} ?? null);
                if ($title !== null && (string) $title !== '') {
                    $labels[$key] = (string) $title;
                }
            }
        }

        return [
            'keys' => $visibleKeys,
            'labels' => $labels,
        ];
    }

    /**
     * @param  class-string<Model>  $parentModelClass
     * @return list<string>
     */
    public function validate(
        Panel $panel,
        Authenticatable $user,
        string $parentModelClass,
        string $field,
        string $eloquentRelation,
        mixed $submitted,
    ): array {
        $locale = $panel->getLocale();

        if ($submitted === null) {
            return [];
        }

        if (! is_array($submitted) || ($submitted !== [] && ! array_is_list($submitted))) {
            throw ValidationException::withMessages([
                $field => [I18n::get('choice_not_allowed', $locale)],
            ]);
        }

        if (count($submitted) > Values::MAX_ARRAY_ITEMS) {
            throw ValidationException::withMessages([
                $field => [I18n::repeaterMaxTags($locale, Values::MAX_ARRAY_ITEMS)],
            ]);
        }

        $wanted = [];
        foreach ($submitted as $item) {
            if ($item === null) {
                continue;
            }
            if (! is_string($item) && ! is_int($item)) {
                throw ValidationException::withMessages([
                    $field => [I18n::get('choice_not_allowed', $locale)],
                ]);
            }
            $key = (string) $item;
            if ($key === '') {
                throw ValidationException::withMessages([
                    $field => [I18n::get('choice_not_allowed', $locale)],
                ]);
            }
            $wanted[] = $key;
        }

        $unique = array_values(array_unique($wanted));
        if ($unique === []) {
            return [];
        }

        $targetResource = RecordScope::resolveTargetResource($panel, $parentModelClass, $eloquentRelation);
        if ($targetResource === null || ! $targetResource::canViewAny($user)) {
            throw ValidationException::withMessages([
                $field => [I18n::get('choice_not_allowed', $locale)],
            ]);
        }

        $found = RecordScope::findBatch($targetResource, $user, $unique, RecordScope::SCOPE_LIVE);
        if ($found === null) {
            throw ValidationException::withMessages([
                $field => [I18n::get('choice_not_allowed', $locale)],
            ]);
        }

        return $unique;
    }

    /**
     * @param  list<string>  $validatedKeys
     */
    public function sync(
        Panel $panel,
        Authenticatable $user,
        Model $record,
        string $eloquentRelation,
        array $validatedKeys,
    ): void {
        $rel = self::resolveRelation($record, $eloquentRelation);
        if ($rel === null) {
            return;
        }

        $targetResource = $panel->findResourceByModel($rel->getRelated()::class);
        if ($targetResource === null) {
            return;
        }

        $wanted = array_values(array_unique($validatedKeys));
        /** @var list<int|string> $parsedWanted */
        $parsedWanted = [];
        /** @var array<string, int|string> $parsedWantedByRaw */
        $parsedWantedByRaw = [];

        foreach ($wanted as $rawKey) {
            $parsed = RecordScope::parseKey($targetResource, $rawKey);
            if ($parsed !== null) {
                $strKey = Values::key($parsed);
                if (! array_key_exists($strKey, $parsedWantedByRaw)) {
                    $parsedWantedByRaw[$strKey] = $parsed;
                    $parsedWanted[] = $parsed;
                }
            }
        }

        $qualifiedRelatedKey = $rel->getQualifiedRelatedKeyName();
        $qualifiedPivotRelatedKey = $rel->getQualifiedRelatedPivotKeyName();

        $detach = [];
        if ($targetResource::canViewAny($user)) {
            $visibleJoinedQuery = RecordScope::query($targetResource, $user, RecordScope::SCOPE_LIVE)
                ->whereIn($qualifiedRelatedKey, $rel->newPivotQuery()->select($qualifiedPivotRelatedKey));

            if ($parsedWanted !== []) {
                $visibleJoinedQuery->whereNotIn($qualifiedRelatedKey, $parsedWanted);
            }

            $detach = $visibleJoinedQuery
                ->toBase()
                ->pluck($qualifiedRelatedKey)
                ->all();
        }

        $attach = [];
        if ($parsedWanted !== []) {
            $existingRaw = $rel->newPivotQuery()
                ->whereIn($qualifiedPivotRelatedKey, $parsedWanted)
                ->pluck($qualifiedPivotRelatedKey)
                ->all();

            $alreadyJoined = [];
            foreach ($existingRaw as $existingKey) {
                $alreadyJoined[Values::key($existingKey)] = true;
            }

            foreach ($parsedWantedByRaw as $strKey => $parsedVal) {
                if (! isset($alreadyJoined[$strKey])) {
                    $attach[] = $parsedVal;
                }
            }
        }

        foreach (array_chunk($detach, self::DETACH_CHUNK_SIZE) as $chunk) {
            $rel->detach($chunk);
        }

        if ($attach !== []) {
            $rel->attach($attach);
        }
    }

    /**
     * @return BelongsToMany<Model, Model>|null
     */
    private static function resolveRelation(Model $record, string $eloquentRelation): ?BelongsToMany
    {
        if (! method_exists($record, $eloquentRelation)) {
            return null;
        }

        $rel = $record->{$eloquentRelation}();

        return $rel instanceof BelongsToMany ? $rel : null;
    }
}
