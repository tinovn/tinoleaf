<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** Secondary navigation of a menu cluster ($defs/ClusterNav). */
final readonly class ClusterNav implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<ClusterSection>  $sections */
    public function __construct(
        public string $slug,
        public string $label,
        #[ListOf(ClusterSection::class)]
        public array $sections,
        public ?Icon $icon = null,
        public ?ClusterLayout $layout = null,
    ) {}
}
