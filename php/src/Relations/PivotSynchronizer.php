<?php

declare(strict_types=1);

namespace Tinoleaf\Relations;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\SoftDeletingScope;
use Illuminate\Validation\ValidationException;
use Tinoleaf\Contracts\PivotStorageContract;
use Tinoleaf\Database\RecordScope;
use Tinoleaf\Panel;
use Tinoleaf\Support\I18n;
use Tinoleaf\Support\Values;

/**
 * Reads, validates, and synchronizes `MultiSelect::belongsToMany(...)` join tables strictly within
 * the target resource's `Policy::viewAny` gate and live `Resource::query($user)` scope.
 */
final class PivotSynchronizer implements PivotStorageContract
{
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
        [$relatedModelClass, $joinedKeys] = self::readJoined($record, $eloquentRelation);
        if ($relatedModelClass === null || $joinedKeys === []) {
            return ['keys' => [], 'labels' => []];
        }

        $titles = RecordScope::relatedTitles(
            $panel,
            $user,
            $record::class,
            $relatedModelClass,
            $titleColumn,
            $joinedKeys,
        );

        $visibleKeys = [];
        $labels = [];
        foreach ($joinedKeys as $key) {
            if (! array_key_exists($key, $titles)) {
                continue;
            }
            $visibleKeys[] = $key;
            $title = $titles[$key];
            if ($title !== null && (string) $title !== '') {
                $labels[$key] = (string) $title;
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
        if (! method_exists($record, $eloquentRelation)) {
            return;
        }

        $rel = $record->{$eloquentRelation}();
        if (! ($rel instanceof BelongsToMany)) {
            return;
        }

        $relatedModel = $rel->getRelated();
        $targetResource = $panel->findResourceByModel($relatedModel::class);
        if ($targetResource === null) {
            return;
        }

        [, $joinedKeys] = self::readJoined($record, $eloquentRelation);
        $joinedSet = array_fill_keys($joinedKeys, true);

        $wanted = array_values(array_unique($validatedKeys));
        $wantedSet = array_fill_keys($wanted, true);

        /** @var array<string, bool> $visibleSet */
        $visibleSet = [];
        if ($joinedKeys !== [] && $targetResource::canViewAny($user)) {
            $parsedJoined = [];
            foreach ($joinedKeys as $rawKey) {
                $parsed = RecordScope::parseKey($targetResource, $rawKey);
                if ($parsed !== null) {
                    $parsedJoined[] = $parsed;
                }
            }

            if ($parsedJoined !== []) {
                $query = RecordScope::query($targetResource, $user, RecordScope::SCOPE_LIVE);
                $targetModel = $query->getModel();
                $visibleRecords = $query
                    ->whereIn($targetModel->qualifyColumn($targetModel->getKeyName()), $parsedJoined)
                    ->get();

                foreach ($visibleRecords as $visibleRec) {
                    $visibleSet[Values::key($visibleRec->getKey())] = true;
                }
            }
        }

        $detach = [];
        foreach ($joinedKeys as $key) {
            if (isset($visibleSet[$key]) && ! isset($wantedSet[$key])) {
                $parsed = RecordScope::parseKey($targetResource, $key);
                if ($parsed !== null) {
                    $detach[] = $parsed;
                }
            }
        }

        $attach = [];
        foreach ($wanted as $key) {
            if (! isset($joinedSet[$key])) {
                $parsed = RecordScope::parseKey($targetResource, $key);
                if ($parsed !== null) {
                    $attach[] = $parsed;
                }
            }
        }

        if ($detach !== []) {
            $rel->detach($detach);
        }

        if ($attach !== []) {
            $rel->attach($attach);
        }
    }

    /**
     * @return array{0: ?class-string<Model>, 1: list<string>}
     */
    private static function readJoined(Model $record, string $eloquentRelation): array
    {
        if (! method_exists($record, $eloquentRelation)) {
            return [null, []];
        }

        $rel = $record->{$eloquentRelation}();
        if (! ($rel instanceof BelongsToMany)) {
            return [null, []];
        }

        $relatedClass = $rel->getRelated()::class;
        $records = (clone $rel)->withoutGlobalScope(SoftDeletingScope::class)->get();

        $keys = [];
        $seen = [];
        foreach ($records as $related) {
            $key = Values::key($related->getKey());
            if (! isset($seen[$key])) {
                $seen[$key] = true;
                $keys[] = $key;
            }
        }

        return [$relatedClass, $keys];
    }
}
