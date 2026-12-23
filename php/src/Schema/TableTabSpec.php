<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ValueKind;

/** One developer-defined preset tab in a table's shortcuts bar ($defs/TableTabSpec). */
final readonly class TableTabSpec implements JsonSerializable
{
    use SerializesToSchemaJson;

    /**
     * @param  ?Sort  $default_sort  Order of the rows while the tab is open and the user has not sorted (schema/v1 1.22);
     *                               only the Rust version declares it.
     */
    public function __construct(
        public string $slug,
        public string $label,
        public ?Icon $icon = null,
        #[ValueKind('const_true')]
        public bool $badge = false,
        public ?Color $badge_color = null,
        #[ValueKind('const_true')]
        public bool $is_all = false,
        public ?Sort $default_sort = null,
    ) {}
}
