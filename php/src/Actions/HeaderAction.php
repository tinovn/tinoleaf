<?php

declare(strict_types=1);

namespace Tinoleaf\Actions;

use Closure;
use InvalidArgumentException;
use Tinoleaf\Schema\ActionConfirm;
use Tinoleaf\Schema\ActionConfirmKind;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\CustomAction;
use Tinoleaf\Schema\Field as SchemaField;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\RepeaterField;

/** List-page header custom action (not bound to a single record), added via Table::headerAction. */
final class HeaderAction
{
    private ?Icon $icon = null;

    private ?Color $color = null;

    private ?ActionConfirmKind $confirmKind = null;

    private string $confirmTitle = '';

    private string $confirmDescription = '';

    private string $confirmLabel = '';

    private string $cancelLabel = '';

    private ?int $minReason = null;

    private bool $minReasonSet = false;

    /** @var list<object> */
    private array $fields = [];

    /** @var array<string, mixed> */
    private array $rules = [];

    /** @var Closure|array{0: class-string|object, 1: string}|null */
    private Closure|array|null $canRun = null;

    private ?Closure $handler = null;

    private function __construct(
        private readonly string $name,
        private readonly string $label,
    ) {}

    public static function make(string $name, string $label): self
    {
        return new self($name, $label);
    }

    public function icon(Icon $icon): self
    {
        $this->icon = $icon;

        return $this;
    }

    public function color(Color $color): self
    {
        $this->color = $color;

        return $this;
    }

    public function confirm(string $title, string $description = ''): self
    {
        $this->confirmKind = ActionConfirmKind::Confirm;
        $this->confirmTitle = $title;
        $this->confirmDescription = $description;
        $this->minReason = null;
        $this->minReasonSet = false;

        return $this;
    }

    public function confirmTypeName(string $title, string $description = ''): self
    {
        $this->confirmKind = ActionConfirmKind::TypeName;
        $this->confirmTitle = $title;
        $this->confirmDescription = $description;
        $this->minReason = null;
        $this->minReasonSet = false;

        return $this;
    }

    public function confirmReason(string $title, string $description, int $minReason): self
    {
        $this->confirmKind = ActionConfirmKind::Reason;
        $this->confirmTitle = $title;
        $this->confirmDescription = $description;
        $this->minReason = $minReason;
        $this->minReasonSet = true;

        return $this;
    }

    public function confirmLabel(string $label): self
    {
        $this->ensureConfirm();
        $this->confirmLabel = $label;

        return $this;
    }

    public function cancelLabel(string $label): self
    {
        $this->ensureConfirm();
        $this->cancelLabel = $label;

        return $this;
    }

    public function field(object $field): self
    {
        if (! ($field instanceof SchemaField) && ! method_exists($field, 'toSchema')) {
            throw new InvalidArgumentException(
                sprintf('Expected a %s or field builder with toSchema(), got %s.', SchemaField::class, $field::class),
            );
        }
        $this->fields[] = $field;

        return $this;
    }

    /** @param  list<object>  $fields */
    public function fields(array $fields): self
    {
        foreach ($fields as $field) {
            $this->field($field);
        }

        return $this;
    }

    /** @param  array<string, mixed>  $validationRules */
    public function rules(array $validationRules): self
    {
        $this->rules = $validationRules;

        return $this;
    }

    /** @param  Closure|array{0: class-string|object, 1: string}  $callback */
    public function canRun(Closure|array $callback): self
    {
        $this->canRun = $callback;

        return $this;
    }

    public function handle(Closure $callback): self
    {
        $this->handler = $callback;

        return $this;
    }

    public function getName(): string
    {
        return $this->name;
    }

    public function getLabel(): string
    {
        return $this->label;
    }

    public function getIcon(): ?Icon
    {
        return $this->icon;
    }

    public function getColor(): ?Color
    {
        return $this->color;
    }

    public function getConfirm(): ?ActionConfirm
    {
        if ($this->confirmKind === null) {
            return null;
        }

        return new ActionConfirm(
            kind: $this->confirmKind,
            title: $this->confirmTitle,
            description: $this->confirmDescription !== '' ? $this->confirmDescription : null,
            confirm_label: $this->confirmLabel !== '' ? $this->confirmLabel : null,
            cancel_label: $this->cancelLabel !== '' ? $this->cancelLabel : null,
            min_reason: $this->minReasonSet ? $this->minReason : null,
        );
    }

    /** @return list<object> */
    public function getFields(): array
    {
        return $this->fields;
    }

    /** @return array<string, mixed> */
    public function getRules(): array
    {
        return $this->rules;
    }

    public function hasCanRun(): bool
    {
        return $this->canRun !== null;
    }

    /** @return Closure|array{0: class-string|object, 1: string}|null */
    public function getCanRun(): Closure|array|null
    {
        return $this->canRun;
    }

    public function hasHandle(): bool
    {
        return $this->handler !== null;
    }

    public function getHandle(): ?Closure
    {
        return $this->handler;
    }

    public function validate(string $where = ''): void
    {
        $prefix = $where !== '' ? "{$where} list header action `{$this->name}`: " : "list header action `{$this->name}`: ";
        if (in_array($this->name, Action::RESERVED_NAMES, true)) {
            throw new InvalidArgumentException(
                "{$prefix}`{$this->name}` is a reserved action name and cannot be used for a custom action.",
            );
        }
        if ($this->name === '' || strlen($this->name) > 64 || preg_match('/^[a-z0-9][a-z0-9-]*$/', $this->name) !== 1) {
            throw new InvalidArgumentException(
                "{$prefix}action name `{$this->name}` must use lowercase letters, digits and `-`.",
            );
        }
        if (trim($this->label) === '') {
            throw new InvalidArgumentException("{$prefix}action label cannot be empty.");
        }
        if ($this->canRun === null) {
            throw new InvalidArgumentException(
                "{$prefix}missing canRun(..). Every custom action must declare its authorization policy explicitly.",
            );
        }
        if ($this->handler === null) {
            throw new InvalidArgumentException(
                "{$prefix}missing handle(..). Add ->handle(..) to execute the action.",
            );
        }
        if ($this->confirmKind !== null) {
            if (trim($this->confirmTitle) === '') {
                throw new InvalidArgumentException("{$prefix}confirmation dialog title cannot be empty.");
            }
            if ($this->minReasonSet && ($this->minReason < 1 || $this->minReason > 500)) {
                throw new InvalidArgumentException(
                    sprintf('%smin_reason(%d) must be between 1 and 500.', $prefix, (int) $this->minReason),
                );
            }
        }

        $seenFields = [];
        foreach ($this->fields as $field) {
            $schemaField = self::resolveFieldSchema($field);
            if ($schemaField instanceof RepeaterField) {
                throw new InvalidArgumentException(
                    "{$prefix}dialog field `{$schemaField->name}` is a `Repeater`, which is not supported in action dialogs.",
                );
            }
            $vars = get_object_vars($schemaField);
            $fieldName = isset($vars['name']) && is_string($vars['name']) ? $vars['name'] : '';
            if (trim($fieldName) === '') {
                throw new InvalidArgumentException("{$prefix}dialog field name cannot be empty.");
            }
            if (isset($seenFields[$fieldName])) {
                throw new InvalidArgumentException("{$prefix}duplicate dialog field `{$fieldName}`.");
            }
            $seenFields[$fieldName] = true;
        }
    }

    public function toSchema(): CustomAction
    {
        $schemaFields = [];
        foreach ($this->fields as $field) {
            $schemaFields[] = self::resolveFieldSchema($field);
        }

        return new CustomAction(
            name: $this->name,
            label: $this->label,
            icon: $this->icon,
            color: $this->color,
            confirm: $this->getConfirm(),
            fields: $schemaFields,
        );
    }

    private function ensureConfirm(): void
    {
        if ($this->confirmKind === null) {
            $this->confirmKind = ActionConfirmKind::Confirm;
            $this->confirmTitle = $this->label;
        }
    }

    private static function resolveFieldSchema(object $field): SchemaField
    {
        if ($field instanceof SchemaField) {
            return $field;
        }
        if (! method_exists($field, 'toSchema')) {
            throw new InvalidArgumentException(
                sprintf('Expected a %s or field builder with toSchema(), got %s.', SchemaField::class, $field::class),
            );
        }
        $resolved = $field->toSchema();
        if (! ($resolved instanceof SchemaField)) {
            throw new InvalidArgumentException(
                sprintf('%s::toSchema() must return an instance of %s.', $field::class, SchemaField::class),
            );
        }

        return $resolved;
    }
}
