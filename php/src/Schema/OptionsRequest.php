<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;
use Tinoleaf\Schema\Attributes\MapOf;

/** JSON request body of POST {path}/_options/{resource}/{field_path} ($defs/OptionsRequest). */
final readonly class OptionsRequest implements JsonSerializable
{
    use SerializesToSchemaJson;

    /**
     * @param  array<string, mixed>  $form
     * @param  array<string, mixed>|null  $item
     * @param  list<int>  $item_index
     */
    public function __construct(
        #[MapOf('mixed')]
        public array $form,
        public ?string $record = null,
        public ?string $action = null,
        #[MapOf('mixed')]
        public ?array $item = null,
        #[ListOf('int')]
        public array $item_index = [],
        public ?string $q = null,
    ) {}
}
