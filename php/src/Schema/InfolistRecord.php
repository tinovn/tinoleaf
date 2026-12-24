<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;
use Tinoleaf\Schema\Attributes\MapOf;

/** Response of GET {path}/_infolist/{resource}/{key} ($defs/InfolistRecord). */
final readonly class InfolistRecord implements JsonSerializable
{
    use SerializesToSchemaJson;

    /**
     * @param  array<string, string|int|float|bool|null>  $data
     * @param  array<string, string>  $_urls
     * @param  list<CustomAction>  $actions
     * @param  array<string, array<string, mixed>>  $_props  Props of the `app` entries, by entry name.
     * @param  array<string, CellNote>  $_notes  Colored notes of `Infolist::$facts`, by entry name.
     * @param  array<string, array<string, mixed>>  $_app_sections  Props of `Page::$app_sections`, by section name.
     * @param  array<string, Color>  $_colors  Colors of entry values, by entry name (schema/v1 1.23).
     * @param  array<string, SectionHead>  $_sections  What named sections show besides their entries (schema/v1 1.23).
     */
    public function __construct(
        public string $key,
        #[MapOf('scalar')]
        public array $data,
        public RowCan $can,
        #[MapOf('string')]
        public array $_urls = [],
        public ?string $version = null,
        public ?string $title = null,
        #[ListOf(CustomAction::class)]
        public array $actions = [],
        #[MapOf('map<mixed>')]
        public array $_props = [],
        /** Icon tile before the page title (schema/v1 1.23). */
        public ?RowTile $_tile = null,
        /** Line under the page title (schema/v1 1.23). */
        public ?string $_subtitle = null,
        #[MapOf(CellNote::class)]
        public array $_notes = [],
        #[MapOf('map<mixed>')]
        public array $_app_sections = [],
        #[MapOf(Color::class)]
        public array $_colors = [],
        #[MapOf(SectionHead::class)]
        public array $_sections = [],
    ) {}
}
