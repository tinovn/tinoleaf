<?php

declare(strict_types=1);

namespace Tinoleaf\Relations;

use Closure;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use InvalidArgumentException;
use Tinoleaf\Panel;
use Tinoleaf\Schema\EmptyStateAction;
use Tinoleaf\Schema\Form as SchemaForm;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\RelationCan;
use Tinoleaf\Schema\RelationKind;
use Tinoleaf\Schema\RelationManager as SchemaRelationManager;
use Tinoleaf\Schema\ResourceMeta;
use Tinoleaf\Support\Label;
use Tinoleaf\Support\UrlRule;
use Tinoleaf\Tables\Table;

/** Base builder for related-records managers rendered below a resource's edit and view pages. */
abstract class RelationManager
{
    protected ?string $title = null;

    protected ?Icon $icon = null;

    protected ?Closure $tableBuilder = null;

    protected bool $allowOnView = false;

    protected bool $hiddenOnEdit = false;

    protected ?string $emptyActionLabel = null;

    protected ?Closure $emptyActionUrlResolver = null;

    /** @param  class-string  $childResourceClass */
    protected function __construct(
        protected readonly string $name,
        protected readonly string $childResourceClass,
    ) {}

    public function title(string $title): static
    {
        $this->title = $title;

        return $this;
    }

    public function icon(Icon $icon): static
    {
        $this->icon = $icon;

        return $this;
    }

    /** Customizes the relation's table; omitted uses the child resource's own Table. */
    public function table(Closure $builder): static
    {
        $this->tableBuilder = $builder;

        return $this;
    }

    public function allowOnView(bool $allow = true): static
    {
        $this->allowOnView = $allow;

        return $this;
    }

    public function hiddenOnEdit(bool $hidden = true): static
    {
        $this->hiddenOnEdit = $hidden;

        return $this;
    }

    /**
     * Attaches a primary link button to this relation table's empty state with a URL computed from the parent record.
     * Returning null or "" omits the button, overriding any static Table::emptyAction.
     */
    public function emptyAction(string $label, Closure $urlResolver): static
    {
        $this->emptyActionLabel = $label;
        $this->emptyActionUrlResolver = $urlResolver;

        return $this;
    }

    public function getName(): string
    {
        return $this->name;
    }

    abstract public function getKind(): RelationKind;

    /** @return class-string */
    public function getChildResourceClass(): string
    {
        return $this->childResourceClass;
    }

    public function getTitle(?string $defaultTitle = null): string
    {
        return $this->title ?? $defaultTitle ?? Label::fromColumn($this->name);
    }

    public function hasExplicitTitle(): bool
    {
        return $this->title !== null;
    }

    public function getIcon(?Icon $defaultIcon = null): ?Icon
    {
        return $this->icon ?? $defaultIcon;
    }

    public function getTableBuilder(): ?Closure
    {
        return $this->tableBuilder;
    }

    public function isAllowedOnView(): bool
    {
        return $this->allowOnView;
    }

    public function isHiddenOnEdit(): bool
    {
        return $this->hiddenOnEdit;
    }

    public function hasEmptyAction(): bool
    {
        return $this->emptyActionUrlResolver !== null;
    }

    public function getEmptyActionLabel(): ?string
    {
        return $this->emptyActionLabel;
    }

    public function getEmptyActionUrlResolver(): ?Closure
    {
        return $this->emptyActionUrlResolver;
    }

    /** Resolves the raw URL from emptyAction() for $parent, returning null when unset or empty. */
    public function resolveEmptyActionRawUrl(object $parent): ?string
    {
        if ($this->emptyActionUrlResolver === null) {
            return null;
        }
        $raw = ($this->emptyActionUrlResolver)($parent);
        if (! is_string($raw) || $raw === '') {
            return null;
        }

        return $raw;
    }

    /** Resolves the dynamic empty-state action for $parent, returning null when unset, empty, or unsafe. */
    public function resolveEmptyAction(object $parent): ?EmptyStateAction
    {
        $raw = $this->resolveEmptyActionRawUrl($parent);
        if ($raw === null || $this->emptyActionLabel === null || ! UrlRule::isSafeRelative($raw)) {
            return null;
        }

        return new EmptyStateAction(label: $this->emptyActionLabel, url: $raw);
    }

    /**
     * Resolves and normalizes the relation's Table (applying ->table(..) override or falling back to $fallbackTable).
     */
    public function buildTable(?Table $fallbackTable = null): Table
    {
        if ($this->tableBuilder !== null) {
            $built = ($this->tableBuilder)(Table::make());
            if (! ($built instanceof Table)) {
                throw new InvalidArgumentException(
                    sprintf('relation `%s`: table(..) must return an instance of %s.', $this->name, Table::class),
                );
            }

            return $this->normalizeTable($built);
        }

        if ($fallbackTable === null) {
            throw new InvalidArgumentException(
                sprintf('relation `%s`: child resource has no Table and relation has no ->table(..).', $this->name),
            );
        }

        return $this->normalizeTable($fallbackTable->withoutEditableColumns()->withoutShortcuts());
    }

    public function validate(
        string $where = '',
        ?Table $resolvedTable = null,
        bool $parentHasInfolist = true,
        ?string $defaultTitle = null,
    ): void {
        $prefix = $where !== '' ? "{$where} relation `{$this->name}`: " : "relation `{$this->name}`: ";
        if ($this->name === '' || strlen($this->name) > 64 || preg_match('/^[a-z0-9][a-z0-9-]*$/', $this->name) !== 1) {
            throw new InvalidArgumentException(
                "{$prefix}name must be a slug (lowercase letters, digits and `-`, 1 to 64 characters). Rename it to a valid slug such as `orders` or `product-tags`.",
            );
        }

        $title = $this->getTitle($defaultTitle);
        if (trim($title) === '') {
            throw new InvalidArgumentException(
                "{$prefix}title cannot be empty. Pass a non-empty heading to ->title(..).",
            );
        }

        if ($this->hiddenOnEdit && ! $parentHasInfolist) {
            throw new InvalidArgumentException(
                "{$prefix}hiddenOnEdit() requires a view page, but the parent resource has no Infolist.",
            );
        }

        if ($resolvedTable !== null) {
            $normalized = $this->normalizeTable($resolvedTable);
            $normalized->validate(rtrim($prefix, ': '));

            if ($this->hasEmptyAction() && ! $normalized->hasEmptyState()) {
                throw new InvalidArgumentException(
                    "{$prefix}emptyAction(..) requires emptyState(title, description) on the relation's table.",
                );
            }
        }

        if ($this->hasEmptyAction()) {
            $label = (string) $this->emptyActionLabel;
            if (trim($label) === '' || mb_strlen($label, 'UTF-8') > Table::EMPTY_ACTION_MAX_LABEL_LENGTH) {
                throw new InvalidArgumentException(
                    sprintf('%semptyAction label must be 1 to %d characters.', $prefix, Table::EMPTY_ACTION_MAX_LABEL_LENGTH),
                );
            }
        }
    }

    /**
     * @param  ?class-string<Model>  $ownerModelClass
     */
    public function toSchema(
        ResourceMeta $resource,
        RelationCan $can,
        Table $table,
        ?SchemaForm $form = null,
        ?Icon $defaultIcon = null,
        ?string $defaultTitle = null,
        ?object $parentRecord = null,
        ?Panel $panel = null,
        ?Authenticatable $user = null,
        ?string $ownerModelClass = null,
    ): SchemaRelationManager {
        $normalized = $this->normalizeTable($table);
        $overrideEmptyAction = $this->hasEmptyAction() && $parentRecord !== null;
        $emptyActionOverride = $overrideEmptyAction ? $this->resolveEmptyAction($parentRecord) : null;

        return new SchemaRelationManager(
            name: $this->name,
            kind: $this->getKind(),
            title: $this->getTitle($defaultTitle),
            resource: $resource,
            can: $can,
            table: $normalized->toSchema(
                emptyActionOverride: $emptyActionOverride,
                overrideEmptyAction: $overrideEmptyAction,
                panel: $panel,
                user: $user,
                ownerModelClass: $ownerModelClass,
            ),
            icon: $this->getIcon($defaultIcon),
            form: $form,
        );
    }

    /** Hook for subclasses to adjust inherited table settings (e.g. belongs_to_many strips reorderable). */
    protected function normalizeTable(Table $table): Table
    {
        return $table->withoutQuickView();
    }
}
