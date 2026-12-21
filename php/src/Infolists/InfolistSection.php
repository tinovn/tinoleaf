<?php

declare(strict_types=1);

namespace Tinoleaf\Infolists;

use Tinoleaf\Infolists\Entries\Entry;
use Tinoleaf\Schema\Entry as SchemaEntry;
use Tinoleaf\Schema\InfolistSection as SchemaInfolistSection;

/** Groups related read-only entries on a record view page, optionally in the narrow side column. */
final class InfolistSection
{
    private ?string $title;

    private ?string $description = null;

    private bool $aside = false;

    private ?int $columns = null;

    /** @var list<Entry> */
    private array $entries = [];

    private function __construct(string $title = '')
    {
        $this->title = $title !== '' ? $title : null;
    }

    public static function make(string $title = ''): self
    {
        return new self($title);
    }

    /** Adds a muted description line under the section title. */
    public function description(string $description): self
    {
        $this->description = $description !== '' ? $description : null;

        return $this;
    }

    /** Places the section in the narrow side column of the view page. */
    public function aside(bool $aside = true): self
    {
        $this->aside = $aside;

        return $this;
    }

    /** Lays out entries inside this section in 1, 2, or 3 columns. */
    public function columns(int $columns): self
    {
        $this->columns = $columns;

        return $this;
    }

    /** Appends an entry to this section in order. */
    public function entry(Entry $entry): self
    {
        $this->entries[] = $entry;

        return $this;
    }

    /**
     * Appends multiple entries to this section in order.
     *
     * @param  list<Entry>  $entries
     */
    public function entries(array $entries): self
    {
        foreach ($entries as $entry) {
            $this->entries[] = $entry;
        }

        return $this;
    }

    public function getTitle(): ?string
    {
        return $this->title;
    }

    public function getDescription(): ?string
    {
        return $this->description;
    }

    public function isAside(): bool
    {
        return $this->aside;
    }

    public function getColumns(): ?int
    {
        return $this->columns;
    }

    /** @return list<Entry> */
    public function getEntries(): array
    {
        return $this->entries;
    }

    public function isEmpty(): bool
    {
        return $this->entries === [];
    }

    public function toSchema(): SchemaInfolistSection
    {
        return new SchemaInfolistSection(
            entries: array_map(
                static fn (Entry $entry): SchemaEntry => $entry->toSchema(),
                $this->entries,
            ),
            title: $this->title,
            description: $this->description,
            aside: $this->aside,
            columns: $this->columns,
        );
    }
}
