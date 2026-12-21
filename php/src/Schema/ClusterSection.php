<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** Titled or untitled section inside a menu cluster's secondary navigation ($defs/ClusterSection). */
final readonly class ClusterSection implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<NavItem>  $items */
    public function __construct(
        #[ListOf(NavItem::class)]
        public array $items,
        public ?string $label = null,
    ) {}
}
