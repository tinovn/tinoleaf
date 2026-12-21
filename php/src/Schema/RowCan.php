<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;
use Tinoleaf\Schema\Attributes\MapOf;

/** Per-record action permissions for the current user ($defs/RowCan). */
final readonly class RowCan implements JsonSerializable
{
    use SerializesToSchemaJson;

    /**
     * @param  array<string, bool>  $actions
     * @param  list<string>  $editable_columns
     */
    public function __construct(
        public bool $update,
        public bool $delete,
        public bool $view = false,
        public bool $restore = false,
        public bool $force_delete = false,
        public bool $trashed = false,
        #[MapOf('bool')]
        public array $actions = [],
        #[ListOf('string')]
        public array $editable_columns = [],
    ) {}
}
