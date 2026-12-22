<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\MapOf;

/** Response of GET {path}/_infolist/{resource}/{key} ($defs/InfolistRecord). */
final readonly class InfolistRecord implements JsonSerializable
{
    use SerializesToSchemaJson;

    /**
     * @param  array<string, string|int|float|bool|null>  $data
     * @param  array<string, string>  $_urls
     */
    public function __construct(
        public string $key,
        #[MapOf('scalar')]
        public array $data,
        public RowCan $can,
        #[MapOf('string')]
        public array $_urls = [],
        public ?string $version = null,
    ) {}
}
