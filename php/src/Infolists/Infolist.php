<?php

declare(strict_types=1);

namespace Tinoleaf\Infolists;

use Tinoleaf\Infolists\Entries\Entry;
use Tinoleaf\Schema\Infolist as SchemaInfolist;
use Tinoleaf\Schema\InfolistSection as SchemaInfolistSection;

/** Declares the read-only record view page of a resource: sections of entries in 1 to 3 columns. */
final class Infolist
{
    private ?int $columns = null;

    /** @var list<InfolistSection> */
    private array $sections = [];

    public static function make(): self
    {
        return new self;
    }

    /** Lays the infolist out in 1 (default), 2, or 3 columns; aside sections go to the narrow side column. */
    public function columns(int $columns): self
    {
        $this->columns = $columns;

        return $this;
    }

    /** Appends a section, displayed in the order added. */
    public function section(InfolistSection $section): self
    {
        $this->sections[] = $section;

        return $this;
    }

    /**
     * Appends multiple sections in order.
     *
     * @param  list<InfolistSection>  $sections
     */
    public function sections(array $sections): self
    {
        foreach ($sections as $section) {
            $this->sections[] = $section;
        }

        return $this;
    }

    /**
     * Adds an entry to the last section when it is untitled, has no description, is not aside, and has no
     * custom column count; otherwise starts a new untitled section.
     */
    public function entry(Entry $entry): self
    {
        if ($this->sections !== []) {
            $last = $this->sections[array_key_last($this->sections)];
            if (
                $last->getTitle() === null
                && $last->getDescription() === null
                && ! $last->isAside()
                && $last->getColumns() === null
            ) {
                $last->entry($entry);

                return $this;
            }
        }

        $this->sections[] = InfolistSection::make()->entry($entry);

        return $this;
    }

    /**
     * Appends multiple top-level entries, grouping consecutive ones into an untitled section.
     *
     * @param  list<Entry>  $entries
     */
    public function entries(array $entries): self
    {
        foreach ($entries as $entry) {
            $this->entry($entry);
        }

        return $this;
    }

    /** Reports whether this infolist declares no entries. */
    public function isEmpty(): bool
    {
        foreach ($this->sections as $section) {
            if (! $section->isEmpty()) {
                return false;
            }
        }

        return true;
    }

    public function getColumns(): ?int
    {
        return $this->columns;
    }

    /** @return list<InfolistSection> */
    public function getSections(): array
    {
        return $this->sections;
    }

    /** @return list<Entry> */
    public function allEntries(): array
    {
        $all = [];
        foreach ($this->sections as $section) {
            foreach ($section->getEntries() as $entry) {
                $all[] = $entry;
            }
        }

        return $all;
    }

    /** Compiles this infolist into its schema v1 DTO, or null when empty. */
    public function toSchema(): ?SchemaInfolist
    {
        if ($this->isEmpty()) {
            return null;
        }

        return new SchemaInfolist(
            sections: array_map(
                static fn (InfolistSection $section): SchemaInfolistSection => $section->toSchema(),
                $this->sections,
            ),
            columns: $this->columns,
        );
    }
}
