<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Related-records manager rendered below an edit or view page ($defs/RelationManager). */
final readonly class RelationManager implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $name,
        public RelationKind $kind,
        public string $title,
        public ResourceMeta $resource,
        public RelationCan $can,
        public Table $table,
        public ?Icon $icon = null,
        public ?Form $form = null,
        /** Short list on the view page instead of a table (schema/v1 1.23). */
        public ?RelationCompact $compact = null,
        /** First rows shown in the overview of the view page too (schema/v1 1.23). */
        public ?int $preview = null,
    ) {}
}
