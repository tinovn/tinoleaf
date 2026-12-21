<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;
use Tinoleaf\Schema\Attributes\MapOf;

/** Captured list state stored in a personal or team-shared shortcut ($defs/SavedViewState). */
final readonly class SavedViewState implements JsonSerializable
{
    use SerializesToSchemaJson;

    /**
     * @param  array<string, string>  $filters
     * @param  list<string>  $column_order
     * @param  list<string>  $hidden_columns
     */
    public function __construct(
        public ?string $tab = null,
        public ?string $q = null,
        #[MapOf('string')]
        public array $filters = [],
        public ?FilterQuery $rules = null,
        public ?string $sort = null,
        public ?SortDirection $dir = null,
        #[ListOf('string')]
        public array $column_order = [],
        #[ListOf('string')]
        public array $hidden_columns = [],
    ) {}
}
