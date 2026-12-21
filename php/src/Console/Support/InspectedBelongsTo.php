<?php

declare(strict_types=1);

namespace Tinoleaf\Console\Support;

use Illuminate\Database\Eloquent\Model;

/**
 * Metadata of a BelongsTo relation method declared on an Eloquent model.
 */
final readonly class InspectedBelongsTo
{
    /** @param  class-string<Model>  $relatedClass */
    public function __construct(
        public string $methodName,
        public string $foreignKey,
        public string $ownerKey,
        public string $relatedClass,
        public string $relatedShortName,
        public string $relatedTable,
        public string $relatedPrimaryKey,
        public bool $usesCustomOwnerKey = false,
    ) {}
}
