<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\MapOf;

/** Response of GET {path}/_records/{resource}/{key} ($defs/Record). */
final readonly class Record implements JsonSerializable
{
    use SerializesToSchemaJson;

    /**
     * @param  array<string, mixed>  $data
     * @param  array<string, string>  $labels
     * @param  array<string, array<string, string>>  $multi_labels
     * @param  array<string, list<FileItem>>  $files
     */
    public function __construct(
        public string $key,
        #[MapOf('field_value')]
        public array $data,
        public RowCan $can,
        #[MapOf('string')]
        public array $labels = [],
        #[MapOf('map<string>')]
        public array $multi_labels = [],
        #[MapOf(FileItem::class, list: true)]
        public array $files = [],
        public ?string $version = null,
    ) {}
}
