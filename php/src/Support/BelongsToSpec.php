<?php

declare(strict_types=1);

namespace Tinoleaf\Support;

use InvalidArgumentException;

/**
 * Declares a belongs_to lookup on a column, infolist entry, filter, or select field: the target Eloquent model
 * class (or relation name) and the title column displayed in place of the foreign key.
 */
final readonly class BelongsToSpec
{
    public function __construct(
        public string $target,
        public string $titleColumn = 'name',
    ) {
        if (trim($target) === '') {
            throw new InvalidArgumentException('Tinoleaf relationship target model or relation name cannot be empty.');
        }
        if (trim($titleColumn) === '') {
            throw new InvalidArgumentException('Tinoleaf relationship title column cannot be empty.');
        }
    }

    public static function make(string $target, string $titleColumn = 'name'): self
    {
        return new self($target, $titleColumn);
    }

    /** Whether $target names a loaded PHP class (such as an Eloquent Model class-string). */
    public function isModelClass(): bool
    {
        return class_exists($this->target);
    }

    /** Flattened row/entry key produced for this relationship on $foreignKey: category_id + name -> category.name. */
    public function rowKey(string $foreignKey): string
    {
        return Label::relationKey($foreignKey, $this->titleColumn);
    }
}
