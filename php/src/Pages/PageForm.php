<?php

declare(strict_types=1);

namespace Tinoleaf\Pages;

use Closure;
use Illuminate\Contracts\Auth\Authenticatable;
use Tinoleaf\Database\RecordScope;
use Tinoleaf\Forms\Form;
use Tinoleaf\Schema\CustomPageFormBlock;

/**
 * Declares a standalone typed form block on a `CustomPage` whose initial values come from `fill(...)`
 * and whose validated submissions run `save(...)` when `canSave(...)` allows the signed-in user.
 */
final class PageForm
{
    private ?string $description = null;

    private bool $descriptionSet = false;

    private ?string $submitLabel = null;

    private bool $submitLabelSet = false;

    /** @var Closure|array{0: class-string|object, 1: string}|null */
    private Closure|array|null $canSave = null;

    private ?Closure $formBuilder = null;

    /** @var array<string, mixed> */
    private array $rules = [];

    private ?Closure $fill = null;

    private ?Closure $save = null;

    private function __construct(
        private readonly string $id,
        private readonly string $title,
    ) {}

    public static function make(string $id, string $title): self
    {
        return new self($id, $title);
    }

    public function description(string $description): self
    {
        $this->description = $description;
        $this->descriptionSet = true;

        return $this;
    }

    public function submitLabel(string $label): self
    {
        $this->submitLabel = $label;
        $this->submitLabelSet = true;

        return $this;
    }

    /** @param  Closure|array{0: class-string|object, 1: string}  $callback */
    public function canSave(Closure|array $callback): self
    {
        $this->canSave = $callback;

        return $this;
    }

    public function form(Closure $formBuilder): self
    {
        $this->formBuilder = $formBuilder;

        return $this;
    }

    /** @param  array<string, mixed>  $rules */
    public function rules(array $rules): self
    {
        $this->rules = $rules;

        return $this;
    }

    public function fill(Closure $fill): self
    {
        $this->fill = $fill;

        return $this;
    }

    public function save(Closure $save): self
    {
        $this->save = $save;

        return $this;
    }

    public function getId(): string
    {
        return $this->id;
    }

    public function getTitle(): string
    {
        return $this->title;
    }

    public function hasDescription(): bool
    {
        return $this->descriptionSet;
    }

    public function getDescription(): ?string
    {
        return $this->description;
    }

    public function hasSubmitLabel(): bool
    {
        return $this->submitLabelSet;
    }

    public function getSubmitLabel(): ?string
    {
        return $this->submitLabel;
    }

    public function hasCanSave(): bool
    {
        return $this->canSave !== null;
    }

    /** @return Closure|array{0: class-string|object, 1: string}|null */
    public function getCanSave(): Closure|array|null
    {
        return $this->canSave;
    }

    public function getFormBuilder(): ?Closure
    {
        return $this->formBuilder;
    }

    /** @return array<string, mixed> */
    public function getRules(): array
    {
        return $this->rules;
    }

    public function getFill(): ?Closure
    {
        return $this->fill;
    }

    public function hasSave(): bool
    {
        return $this->save !== null;
    }

    public function getSave(): ?Closure
    {
        return $this->save;
    }

    public function allowsSave(Authenticatable $user): bool
    {
        if ($this->save === null || $this->canSave === null) {
            return false;
        }

        return RecordScope::evalAbility($this->canSave, $user);
    }

    public function buildForm(): Form
    {
        if ($this->formBuilder === null) {
            return Form::make();
        }

        $built = ($this->formBuilder)(Form::make());

        return $built instanceof Form ? $built : Form::make();
    }

    public function toSchema(Authenticatable $user): CustomPageFormBlock
    {
        return new CustomPageFormBlock(
            id: $this->id,
            title: $this->title,
            form: $this->buildForm()->toSchema(),
            can_save: $this->allowsSave($user),
            description: ($this->description !== null && $this->description !== '') ? $this->description : null,
            submit_label: ($this->submitLabel !== null && $this->submitLabel !== '') ? $this->submitLabel : null,
        );
    }
}
