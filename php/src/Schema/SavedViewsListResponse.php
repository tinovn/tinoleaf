<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** Response of GET {path}/_views/{resource} ($defs/SavedViewsListResponse). */
final readonly class SavedViewsListResponse implements JsonSerializable
{
    use SerializesToSchemaJson;

    /**
     * @param  list<SavedViewItem>  $items
     */
    public function __construct(
        #[ListOf(SavedViewItem::class)]
        public array $items,
    ) {}
}
