<?php

declare(strict_types=1);

namespace Tinoleaf\Forms;

use InvalidArgumentException;
use Tinoleaf\Forms\Components\Field;
use Tinoleaf\Schema\Form as SchemaForm;
use Tinoleaf\Schema\FormTab;
use Tinoleaf\Schema\Section as SchemaSection;

/**
 * Declares the create and edit pages of a resource: sections or tabs of fields in 1 to 4 columns.
 */
final class Form
{
    private ?int $columns = null;

    /** @var list<Section> */
    private array $sections = [];

    /** @var list<Tab> */
    private array $tabs = [];

    private bool $unsavedWarning = true;

    private bool $floatingSaveBar = true;

    private function __construct() {}

    public static function make(): self
    {
        return new self;
    }

    public function columns(int $columns): self
    {
        if ($columns < 1 || $columns > 4) {
            throw new InvalidArgumentException("Form columns({$columns}) must be 1, 2, 3 or 4.");
        }
        $this->columns = $columns;

        return $this;
    }

    public function section(Section $section): self
    {
        if ($this->tabs !== []) {
            throw new InvalidArgumentException('Form cannot mix top-level sections/fields with tabs(). Put every section inside a Tab.');
        }
        $this->sections[] = $section;

        return $this;
    }

    /** @param  list<Section>  $sections */
    public function sections(array $sections): self
    {
        foreach ($sections as $section) {
            $this->section($section);
        }

        return $this;
    }

    public function tab(Tab $tab): self
    {
        if ($this->sections !== []) {
            throw new InvalidArgumentException('Form cannot mix top-level sections/fields with tabs(). Put every section inside a Tab.');
        }
        foreach ($this->tabs as $existing) {
            if ($existing->getId() === $tab->getId()) {
                throw new InvalidArgumentException("Form has two tabs with the same id `{$tab->getId()}`.");
            }
        }
        $this->tabs[] = $tab;

        return $this;
    }

    public function tabs(Tab ...$tabs): self
    {
        foreach ($tabs as $tab) {
            $this->tab($tab);
        }

        return $this;
    }

    public function field(Field $field): self
    {
        if ($this->tabs !== []) {
            throw new InvalidArgumentException('Form cannot mix top-level sections/fields with tabs(). Put every section inside a Tab.');
        }
        $count = count($this->sections);
        if ($count > 0 && $this->sections[$count - 1]->isImplicitUntitled()) {
            $this->sections[$count - 1]->field($field);

            return $this;
        }
        $this->sections[] = Section::make()->field($field);

        return $this;
    }

    /** @param  list<Field>  $fields */
    public function fields(array $fields): self
    {
        foreach ($fields as $field) {
            $this->field($field);
        }

        return $this;
    }

    public function unsavedWarning(bool $enabled = true): self
    {
        $this->unsavedWarning = $enabled;

        return $this;
    }

    public function floatingSaveBar(bool $enabled = true): self
    {
        $this->floatingSaveBar = $enabled;

        return $this;
    }

    public function hasUnsavedWarning(): bool
    {
        return $this->unsavedWarning;
    }

    public function hasFloatingSaveBar(): bool
    {
        return $this->floatingSaveBar;
    }

    public function getColumns(): ?int
    {
        return $this->columns;
    }

    /** @return list<Section> */
    public function getSections(): array
    {
        return $this->sections;
    }

    /** @return list<Tab> */
    public function getTabs(): array
    {
        return $this->tabs;
    }

    public function hasTabs(): bool
    {
        return $this->tabs !== [];
    }

    public function isEmpty(): bool
    {
        return $this->sections === [] && $this->tabs === [];
    }

    /** @return list<Field> */
    public function allFields(): array
    {
        $out = [];
        foreach ($this->sections as $section) {
            foreach ($section->allFields() as $field) {
                $out[] = $field;
            }
        }
        foreach ($this->tabs as $tab) {
            foreach ($tab->allFields() as $field) {
                $out[] = $field;
            }
        }

        return $out;
    }

    public function toSchema(bool $createAnother = false): SchemaForm
    {
        if ($this->tabs !== []) {
            return new SchemaForm(
                sections: [],
                columns: $this->columns,
                tabs: array_map(static fn (Tab $tab): FormTab => $tab->toSchema(), $this->tabs),
                create_another: $createAnother,
                no_unsaved_warning: ! $this->unsavedWarning,
                no_floating_save_bar: ! $this->floatingSaveBar,
            );
        }

        return new SchemaForm(
            sections: array_map(static fn (Section $section): SchemaSection => $section->toSchema(), $this->sections),
            columns: $this->columns,
            create_another: $createAnother,
            no_unsaved_warning: ! $this->unsavedWarning,
            no_floating_save_bar: ! $this->floatingSaveBar,
        );
    }
}
