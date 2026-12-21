<?php

declare(strict_types=1);

namespace Tinoleaf\Contracts;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Tinoleaf\Panel;
use Tinoleaf\Schema\CustomAction;
use Tinoleaf\Schema\RelationManager;

/**
 * Plug-in contract supplying `Page.actions` and `Page.relations` on record `edit` and `view` pages.
 */
interface RecordPageExtrasContract
{
    /**
     * Header actions allowed on a record's edit or view page (`Page.actions`), evaluating link URLs only
     * after `canRun` returns true.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @return list<CustomAction>
     */
    public function pageActions(
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        Model $record,
    ): array;

    /**
     * Relation managers visible on a record's edit or view page (`Page.relations`), filtering by
     * `ChildPolicy::viewAny`, `hiddenOnEdit`, `allowOnView`, and per-parent dynamic `emptyAction`.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @return list<RelationManager>
     */
    public function pageRelations(
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        Model $record,
        bool $canUpdateParent,
        bool $onView,
    ): array;
}
