<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ExtraProperties;
use Tinoleaf\Schema\Attributes\MapOf;

/** One record row in a list response: _key, _can, optional URL maps, and declared column scalars ($defs/Row). */
final readonly class Row implements JsonSerializable
{
    use SerializesToSchemaJson;

    /**
     * @param  array<string, string|int|float|bool|null>  $values
     * @param  array<string, string>  $media
     * @param  array<string, string>  $_urls
     * @param  array<string, string>  $_action_urls
     * @param  array<string, CellNote>  $_notes
     */
    public function __construct(
        public string $_key,
        public RowCan $_can,
        #[ExtraProperties('scalar')]
        public array $values = [],
        #[MapOf('string')]
        public array $media = [],
        #[MapOf('string')]
        public array $_urls = [],
        #[MapOf('string')]
        public array $_action_urls = [],
        public ?string $_version = null,
        /** Colored second lines computed for the record, by column name (schema/v1 1.23). */
        #[MapOf(CellNote::class)]
        public array $_notes = [],
        /** Icon tile before the first cell (schema/v1 1.23). */
        public ?RowTile $_tile = null,
        /** The record's name, when its first cell does not say it (schema/v1 1.23). */
        public ?string $_title = null,
    ) {}
}
