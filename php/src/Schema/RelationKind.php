<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Relationship cardinality managed by a RelationManager ($defs/RelationKind). */
enum RelationKind: string
{
    case HasMany = 'has_many';
    case BelongsToMany = 'belongs_to_many';
}
