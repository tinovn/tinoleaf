<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** Section of the sidebar navigation menu ($defs/NavGroup). */
final readonly class NavGroup implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<NavItem>  $items */
    public function __construct(
        #[ListOf(NavItem::class)]
        public array $items,
        public ?string $label = null,
    ) {}
}
