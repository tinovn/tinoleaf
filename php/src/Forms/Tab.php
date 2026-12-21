<?php

declare(strict_types=1);

namespace Tinoleaf\Forms;

use InvalidArgumentException;
use Tinoleaf\Forms\Components\Field;
use Tinoleaf\Schema\FormTab;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\Section as SchemaSection;

/**
 * Groups one or more form sections under a named tab in a multi-tab form.
 */
final class Tab
{
    private ?Icon $icon = null;

    /** @var list<Section> */
    private array $sections = [];

    private function __construct(
        private readonly string $id,
        private readonly string $label,
    ) {}

    public static function make(string $id, string $label): self
    {
        if (preg_match('/\A[a-z0-9][a-z0-9-]*\z/', $id) !== 1 || strlen($id) > 64) {
            throw new InvalidArgumentException("Tab id `{$id}` must use lowercase letters, digits and `-`.");
        }
        if (trim($label) === '') {
            throw new InvalidArgumentException("Tab `{$id}` label cannot be empty.");
        }

        return new self($id, $label);
    }

    public function icon(Icon $icon): self
    {
        $this->icon = $icon;

        return $this;
    }

    public function section(Section $section): self
    {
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

    public function field(Field $field): self
    {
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

    public function getId(): string
    {
        return $this->id;
    }

    public function getLabel(): string
    {
        return $this->label;
    }

    public function getIcon(): ?Icon
    {
        return $this->icon;
    }

    /** @return list<Section> */
    public function getSections(): array
    {
        return $this->sections;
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

        return $out;
    }

    public function toSchema(): FormTab
    {
        if ($this->sections === []) {
            throw new InvalidArgumentException("Tab `{$this->id}` has no section.");
        }

        return new FormTab(
            id: $this->id,
            label: $this->label,
            sections: array_map(static fn (Section $section): SchemaSection => $section->toSchema(), $this->sections),
            icon: $this->icon,
        );
    }
}
