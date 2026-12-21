<?php

declare(strict_types=1);

namespace Tinoleaf\Contracts;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Tinoleaf\Panel;

/**
 * Plug-in contract between record reads/writes (P6-W1) and `MultiSelect::belongsToMany` pivot sync (P6-W2).
 */
interface PivotStorageContract
{
    /**
     * Reads visible joined keys and their `value => label` map for `GET _records/{resource}/{key}`,
     * filtered through the target resource's `viewAny` policy and `query($user)` scope.
     *
     * @return array{keys: list<string>, labels: array<string, string>}
     */
    public function read(
        Panel $panel,
        Authenticatable $user,
        Model $record,
        string $eloquentRelation,
        string $titleColumn,
    ): array;

    /**
     * Validates that every submitted key is permitted by the target resource's `viewAny` policy and
     * `query($user)` scope before the parent record is written.
     *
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
    ): array;

    /**
     * Synchronizes the `BelongsToMany` join table for `$record` within the user's visible scope on the
     * target resource, keeping any joined rows outside `query($user)` untouched.
     *
     * @param  list<string>  $validatedKeys
     */
    public function sync(
        Panel $panel,
        Authenticatable $user,
        Model $record,
        string $eloquentRelation,
        array $validatedKeys,
    ): void;
}
