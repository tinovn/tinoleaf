<?php

declare(strict_types=1);

namespace Tinoleaf\Tables;

use Closure;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use InvalidArgumentException;
use Tinoleaf\Actions\Action;
use Tinoleaf\Actions\BulkAction;
use Tinoleaf\Actions\HeaderAction;
use Tinoleaf\Database\RecordScope;
use Tinoleaf\Forms\Components\Field;
use Tinoleaf\Forms\Components\MoneyInput;
use Tinoleaf\Forms\Components\NumberInput;
use Tinoleaf\Forms\Components\Radio;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\Textarea;
use Tinoleaf\Forms\Components\Toggle;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Panel;
use Tinoleaf\Schema\BadgeColumn as SchemaBadgeColumn;
use Tinoleaf\Schema\BuiltinBulkAction;
use Tinoleaf\Schema\BuiltinRowAction;
use Tinoleaf\Schema\BulkActionType;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\ChoiceWithDescription;
use Tinoleaf\Schema\Column as SchemaColumn;
use Tinoleaf\Schema\EditableCellKind;
use Tinoleaf\Schema\EditableCellSpec;
use Tinoleaf\Schema\EmptyState;
use Tinoleaf\Schema\EmptyStateAction;
use Tinoleaf\Schema\Filter as SchemaFilter;
use Tinoleaf\Schema\FilterFieldSpec;
use Tinoleaf\Schema\ImageColumn as SchemaImageColumn;
use Tinoleaf\Schema\MoneyColumn as SchemaMoneyColumn;
use Tinoleaf\Schema\NumberColumn as SchemaNumberColumn;
use Tinoleaf\Schema\RowActionType;
use Tinoleaf\Schema\SavedViewsCapability;
use Tinoleaf\Schema\Sort;
use Tinoleaf\Schema\Table as SchemaTable;
use Tinoleaf\Schema\TableCustomizableSpec;
use Tinoleaf\Schema\TableDensity;
use Tinoleaf\Schema\TextColumn as SchemaTextColumn;
use Tinoleaf\Schema\ToggleColumn as SchemaToggleColumn;
use Tinoleaf\Support\UrlRule;
use Tinoleaf\Tables\Columns\BadgeColumn;
use Tinoleaf\Tables\Columns\Column;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\NumberColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Columns\ToggleColumn;
use Tinoleaf\Tables\Filters\AdvancedFilterField;
use Tinoleaf\Tables\Filters\Filter;
use Tinoleaf\Tables\Filters\FilterQueryEvaluator;

/**
 * Resource list table builder: columns, filters, row/header/bulk actions, sorting, reordering, paging, empty state, and CSV.
 */
final class Table
{
    public const int DEFAULT_PER_PAGE = 25;

    /** @var list<int> */
    public const array ALLOWED_PER_PAGE = [10, 25, 50, 100];

    public const int EMPTY_ACTION_MAX_LABEL_LENGTH = 60;

    /** @var list<object> */
    private array $columns = [];

    /** @var list<Filter|SchemaFilter> */
    private array $filters = [];

    private bool $autoAdvancedFilters = false;

    /** @var list<AdvancedFilterField|FilterFieldSpec> */
    private array $explicitAdvancedFilters = [];

    /** @var list<BuiltinRowAction|Action> */
    private array $actions = [];

    /** @var list<BuiltinBulkAction|BulkAction> */
    private array $bulkActions = [];

    /** @var list<HeaderAction> */
    private array $headerActions = [];

    private ?string $sortColumn = null;

    private SortDirection $sortDirection = SortDirection::Asc;

    private ?string $reorderColumn = null;

    private ?Closure $beforeReorder = null;

    private ?int $perPage = null;

    private ?EmptyState $emptyState = null;

    private ?EmptyStateAction $emptyAction = null;

    private ?CsvExport $csvExport = null;

    private ?CsvImport $csvImport = null;

    private bool $customizable = false;

    private TableDensity $defaultDensity = TableDensity::Default;

    /** @var list<string> */
    private array $defaultHidden = [];

    /** @var list<string> */
    private array $lockedColumns = [];

    /** @var list<TableTab> */
    private array $tabs = [];

    private ?string $defaultTab = null;

    private bool $savedViews = false;

    private bool $quickView = false;

    private function __construct() {}

    public static function make(): self
    {
        return new self;
    }

    /** Adds a Schema\Column or any column builder exposing toSchema(): Schema\Column. */
    public function column(object $column): self
    {
        if (! ($column instanceof SchemaColumn) && ! method_exists($column, 'toSchema')) {
            throw new InvalidArgumentException(
                sprintf('Expected a %s or column builder with toSchema(), got %s.', SchemaColumn::class, $column::class),
            );
        }
        $this->columns[] = $column;

        return $this;
    }

    /** @param  list<object>  $columns */
    public function columns(array $columns): self
    {
        foreach ($columns as $column) {
            $this->column($column);
        }

        return $this;
    }

    public function filter(Filter|SchemaFilter $filter): self
    {
        $this->filters[] = $filter;

        return $this;
    }

    /** @param  list<Filter|SchemaFilter>  $filters */
    public function filters(array $filters): self
    {
        foreach ($filters as $filter) {
            $this->filter($filter);
        }

        return $this;
    }

    /**
     * Enables sentence-based advanced filters (`?rules=`), either auto-derived from non-sensitive
     * table columns/filters (`true`) or from an explicit list of `AdvancedFilterField`/`FilterFieldSpec`.
     *
     * @param  bool|list<AdvancedFilterField|FilterFieldSpec>  $fields
     */
    public function advancedFilters(bool|array $fields = true): self
    {
        if (is_bool($fields)) {
            $this->autoAdvancedFilters = $fields;
            if (! $fields) {
                $this->explicitAdvancedFilters = [];
            }

            return $this;
        }

        return $this->advancedFilterFields($fields);
    }

    public function advancedFilterField(AdvancedFilterField|FilterFieldSpec $field): self
    {
        $this->explicitAdvancedFilters[] = $field;

        return $this;
    }

    /** @param  list<AdvancedFilterField|FilterFieldSpec>  $fields */
    public function advancedFilterFields(array $fields): self
    {
        foreach ($fields as $field) {
            $this->advancedFilterField($field);
        }

        return $this;
    }

    public function viewAction(): self
    {
        $this->actions[] = BuiltinRowAction::view();

        return $this;
    }

    public function editAction(): self
    {
        $this->actions[] = BuiltinRowAction::edit();

        return $this;
    }

    public function deleteAction(): self
    {
        $this->actions[] = BuiltinRowAction::delete();

        return $this;
    }

    public function restoreAction(): self
    {
        $this->actions[] = BuiltinRowAction::restore();

        return $this;
    }

    public function forceDeleteAction(): self
    {
        $this->actions[] = BuiltinRowAction::forceDelete();

        return $this;
    }

    public function action(Action $action): self
    {
        $this->actions[] = $action;

        return $this;
    }

    public function headerAction(HeaderAction $action): self
    {
        $this->headerActions[] = $action;

        return $this;
    }

    public function bulkDeleteAction(): self
    {
        $this->bulkActions[] = BuiltinBulkAction::bulkDelete();

        return $this;
    }

    public function bulkRestoreAction(): self
    {
        $this->bulkActions[] = BuiltinBulkAction::bulkRestore();

        return $this;
    }

    public function bulkForceDeleteAction(): self
    {
        $this->bulkActions[] = BuiltinBulkAction::bulkForceDelete();

        return $this;
    }

    public function bulkAction(BulkAction $action): self
    {
        $this->bulkActions[] = $action;

        return $this;
    }

    public function defaultSort(string $column, SortDirection $direction = SortDirection::Asc): self
    {
        $this->sortColumn = $column;
        $this->sortDirection = $direction;

        return $this;
    }

    public function reorderable(string $column): self
    {
        $this->reorderColumn = $column;

        return $this;
    }

    /** Clears reorderable() and beforeReorder() (used when belongs_to_many inherits a child table). */
    public function withoutReorderable(): self
    {
        $this->reorderColumn = null;
        $this->beforeReorder = null;

        return $this;
    }

    /**
     * Strips inline cell editing metadata from all columns (used when a RelationManager inherits
     * a child resource's Table without declaring a custom ->table(..)).
     */
    public function withoutEditableColumns(): self
    {
        $clone = clone $this;
        $stripped = [];
        foreach ($this->columns as $column) {
            if ($column instanceof Column) {
                $stripped[] = $column->withoutEditable();
            } elseif ($column instanceof SchemaTextColumn && $column->editable !== null) {
                $stripped[] = new SchemaTextColumn(
                    name: $column->name,
                    label: $column->label,
                    sortable: $column->sortable,
                    searchable: $column->searchable,
                    hide_below: $column->hide_below,
                    description: $column->description,
                    mono: $column->mono,
                    copyable: $column->copyable,
                    limit: $column->limit,
                    link: $column->link,
                    editable: null,
                    masked: $column->masked,
                );
            } elseif ($column instanceof SchemaNumberColumn && $column->editable !== null) {
                $stripped[] = new SchemaNumberColumn(
                    name: $column->name,
                    label: $column->label,
                    sortable: $column->sortable,
                    searchable: $column->searchable,
                    hide_below: $column->hide_below,
                    decimals: $column->decimals,
                    suffix: $column->suffix,
                    editable: null,
                    summaries: $column->summaries,
                );
            } elseif ($column instanceof SchemaMoneyColumn && $column->editable !== null) {
                $stripped[] = new SchemaMoneyColumn(
                    name: $column->name,
                    label: $column->label,
                    currency: $column->currency,
                    sortable: $column->sortable,
                    searchable: $column->searchable,
                    hide_below: $column->hide_below,
                    decimals: $column->decimals,
                    editable: null,
                    summaries: $column->summaries,
                    in_words: $column->in_words,
                );
            } elseif ($column instanceof SchemaBadgeColumn && $column->editable !== null) {
                $stripped[] = new SchemaBadgeColumn(
                    name: $column->name,
                    label: $column->label,
                    options: $column->options,
                    sortable: $column->sortable,
                    searchable: $column->searchable,
                    hide_below: $column->hide_below,
                    editable: null,
                    plain: $column->plain,
                );
            } elseif ($column instanceof SchemaToggleColumn && $column->editable !== null) {
                $stripped[] = new SchemaToggleColumn(
                    name: $column->name,
                    label: $column->label,
                    sortable: $column->sortable,
                    searchable: $column->searchable,
                    hide_below: $column->hide_below,
                );
            } else {
                $stripped[] = $column;
            }
        }
        $clone->columns = $stripped;

        return $clone;
    }

    /**
     * Enriches every ->editable() column with constraints (required, min, max, step, max_length,
     * static options) derived from the matching top-level Field in `$form`.
     */
    public function withResolvedEditableColumns(?Form $form): self
    {
        if ($form === null) {
            return $this;
        }

        /** @var array<string, Field> $fieldsByName */
        $fieldsByName = [];
        foreach ($form->allFields() as $field) {
            $fieldsByName[$field->getName()] = $field;
        }

        $clone = clone $this;
        $enriched = [];
        foreach ($this->columns as $column) {
            if (
                $column instanceof Column
                && $column->isEditable()
                && $column->getRelationship() === null
                && $column->getUrlResolver() === null
            ) {
                $field = $fieldsByName[$column->name()] ?? null;
                if ($field !== null) {
                    $spec = self::buildEditableCellSpec($column, $field);
                    if ($spec !== null) {
                        $enriched[] = $column->withResolvedEditable($spec);

                        continue;
                    }
                }
            }
            $enriched[] = $column;
        }
        $clone->columns = $enriched;

        return $clone;
    }

    public function beforeReorder(?Closure $hook): self
    {
        $this->beforeReorder = $hook;

        return $this;
    }

    public function perPage(int $perPage): self
    {
        $this->perPage = $perPage;

        return $this;
    }

    public function emptyState(string $title, string $description = ''): self
    {
        $this->emptyState = new EmptyState(
            title: $title,
            description: $description !== '' ? $description : null,
        );

        return $this;
    }

    public function emptyAction(string $label, string $url): self
    {
        $this->emptyAction = new EmptyStateAction(label: $label, url: $url);

        return $this;
    }

    public function exportCsv(CsvExport $export): self
    {
        $this->csvExport = $export;

        return $this;
    }

    public function importCsv(CsvImport $import): self
    {
        $this->csvImport = $import;

        return $this;
    }

    public function customizable(bool $enabled = true, TableDensity $defaultDensity = TableDensity::Default): self
    {
        $this->customizable = $enabled;
        $this->defaultDensity = $defaultDensity;

        return $this;
    }

    public function customizableCompact(): self
    {
        $this->customizable = true;
        $this->defaultDensity = TableDensity::Compact;

        return $this;
    }

    /**
     * Lists declared column names hidden by default until the user turns them on.
     * Requires `customizable()` or `customizableCompact()` on the same table.
     */
    public function defaultHidden(string ...$columns): self
    {
        $this->defaultHidden = array_values($columns);

        return $this;
    }

    /**
     * Overrides the columns that cannot be hidden (defaults to the first non-image declared column).
     * Requires `customizable()` or `customizableCompact()` on the same table.
     */
    public function lockedColumns(string ...$columns): self
    {
        $this->lockedColumns = array_values($columns);

        return $this;
    }

    public function tab(TableTab $tab): self
    {
        $this->tabs[] = $tab;

        return $this;
    }

    /** @param  list<TableTab>  $tabs */
    public function tabs(array $tabs): self
    {
        foreach ($tabs as $tab) {
            $this->tab($tab);
        }

        return $this;
    }

    public function defaultTab(string $slug): self
    {
        $this->defaultTab = $slug;

        return $this;
    }

    public function savedViews(bool $enabled = true): self
    {
        $this->savedViews = $enabled;

        return $this;
    }

    /**
     * Enables the right-side quick-view drawer on the resource list page (?preview=<key>, schema/v1 1.20),
     * reusing Resource::infolist(), canView($user, $record), and record header actions.
     */
    public function quickView(bool $enabled = true): self
    {
        $this->quickView = $enabled;

        return $this;
    }

    public function hasQuickView(): bool
    {
        return $this->quickView;
    }

    /** Returns a copy with quick_view disabled (for embedded relation and custom-page tables). */
    public function withoutQuickView(): self
    {
        if (! $this->quickView) {
            return $this;
        }

        $clone = clone $this;
        $clone->quickView = false;

        return $clone;
    }

    /**
     * Strips preset tabs, saved_views capability, and quick_view (used when a RelationManager inherits a child resource's Table).
     */
    public function withoutShortcuts(): self
    {
        $clone = clone $this;
        $clone->tabs = [];
        $clone->defaultTab = null;
        $clone->savedViews = false;
        $clone->quickView = false;

        return $clone;
    }

    /** @return list<TableTab> */
    public function getTabs(): array
    {
        return $this->tabs;
    }

    public function findTab(string $slug): ?TableTab
    {
        foreach ($this->tabs as $tab) {
            if ($tab->getSlug() === $slug) {
                return $tab;
            }
        }

        return null;
    }

    public function hasBadgeTabs(): bool
    {
        foreach ($this->tabs as $tab) {
            if ($tab->hasBadge()) {
                return true;
            }
        }

        return false;
    }

    public function getExplicitDefaultTab(): ?string
    {
        return $this->defaultTab;
    }

    public function resolvedDefaultTab(): ?string
    {
        if ($this->defaultTab !== null) {
            return $this->defaultTab;
        }

        return $this->tabs !== [] ? $this->tabs[0]->getSlug() : null;
    }

    public function hasSavedViews(): bool
    {
        return $this->savedViews;
    }

    public function isCustomizable(): bool
    {
        return $this->customizable;
    }

    public function getDefaultDensity(): TableDensity
    {
        return $this->defaultDensity;
    }

    /** @return list<string> */
    public function getDefaultHidden(): array
    {
        return $this->defaultHidden;
    }

    /** @return list<string> */
    public function declaredColumnNames(): array
    {
        $names = [];
        foreach ($this->columns as $column) {
            $names[] = self::schemaColumnName(self::resolveColumnSchema($column));
        }

        return $names;
    }

    /** @return list<string> */
    public function resolvedLockedColumns(): array
    {
        if ($this->lockedColumns !== []) {
            return $this->lockedColumns;
        }

        $first = null;
        foreach ($this->columns as $column) {
            $schema = self::resolveColumnSchema($column);
            $name = self::schemaColumnName($schema);
            if ($first === null) {
                $first = $name;
            }
            if (! ($schema instanceof SchemaImageColumn)) {
                return [$name];
            }
        }

        return $first !== null ? [$first] : [];
    }

    private static function schemaColumnName(SchemaColumn $schema): string
    {
        if (property_exists($schema, 'name') && is_string($schema->name)) {
            return $schema->name;
        }

        throw new InvalidArgumentException(sprintf('Schema column %s has no string name property.', $schema::class));
    }

    public function buildCustomizableSpec(bool $persisted): ?TableCustomizableSpec
    {
        if (! $this->customizable) {
            return null;
        }

        return new TableCustomizableSpec(
            persisted: $persisted,
            locked_columns: $this->resolvedLockedColumns(),
            default_hidden_columns: $this->defaultHidden,
            default_density: $this->defaultDensity,
        );
    }

    /** @return list<object> */
    public function getColumns(): array
    {
        return $this->columns;
    }

    /** @return list<Filter|SchemaFilter> */
    public function getFilters(): array
    {
        return $this->filters;
    }

    public function hasAutoAdvancedFilters(): bool
    {
        return $this->autoAdvancedFilters;
    }

    /** @return list<AdvancedFilterField|FilterFieldSpec> */
    public function getExplicitAdvancedFilters(): array
    {
        return $this->explicitAdvancedFilters;
    }

    /** @return list<BuiltinRowAction|Action> */
    public function getRowActions(): array
    {
        return $this->actions;
    }

    /** @return list<Action> */
    public function getCustomRowActions(): array
    {
        return array_values(array_filter($this->actions, static fn (BuiltinRowAction|Action $a): bool => $a instanceof Action));
    }

    /** @return list<BuiltinBulkAction|BulkAction> */
    public function getBulkActions(): array
    {
        return $this->bulkActions;
    }

    /** @return list<BulkAction> */
    public function getCustomBulkActions(): array
    {
        return array_values(array_filter($this->bulkActions, static fn (BuiltinBulkAction|BulkAction $a): bool => $a instanceof BulkAction));
    }

    /** @return list<HeaderAction> */
    public function getHeaderActions(): array
    {
        return $this->headerActions;
    }

    public function getDefaultSortColumn(): ?string
    {
        return $this->sortColumn;
    }

    public function getDefaultSortDirection(): SortDirection
    {
        return $this->sortDirection;
    }

    public function getReorderColumn(): ?string
    {
        return $this->reorderColumn;
    }

    public function isReorderable(): bool
    {
        return $this->reorderColumn !== null;
    }

    public function getBeforeReorder(): ?Closure
    {
        return $this->beforeReorder;
    }

    public function getPerPage(): int
    {
        return $this->perPage ?? self::DEFAULT_PER_PAGE;
    }

    public function getExplicitPerPage(): ?int
    {
        return $this->perPage;
    }

    public function hasEmptyState(): bool
    {
        return $this->emptyState !== null;
    }

    public function getEmptyState(): ?EmptyState
    {
        return $this->emptyState;
    }

    public function getEmptyAction(): ?EmptyStateAction
    {
        return $this->emptyAction;
    }

    public function getCsvExport(): ?CsvExport
    {
        return $this->csvExport;
    }

    public function hasMaskedColumn(): bool
    {
        foreach ($this->columns as $column) {
            if ($column instanceof TextColumn && $column->isMasked()) {
                return true;
            }
            if ($column instanceof SchemaTextColumn && $column->masked) {
                return true;
            }
        }

        return false;
    }

    public function getCsvImport(): ?CsvImport
    {
        return $this->csvImport;
    }

    /** @return list<string> */
    public function softDeleteActionNames(): array
    {
        $names = [];
        foreach ($this->actions as $action) {
            if ($action instanceof BuiltinRowAction) {
                if ($action->type === RowActionType::Restore) {
                    $names[] = 'restoreAction';
                } elseif ($action->type === RowActionType::ForceDelete) {
                    $names[] = 'forceDeleteAction';
                }
            }
        }
        foreach ($this->bulkActions as $action) {
            if ($action instanceof BuiltinBulkAction) {
                if ($action->type === BulkActionType::BulkRestore) {
                    $names[] = 'bulkRestoreAction';
                } elseif ($action->type === BulkActionType::BulkForceDelete) {
                    $names[] = 'bulkForceDeleteAction';
                }
            }
        }

        return $names;
    }

    public function validate(string $where = '', bool $softDeletes = false): void
    {
        $prefix = $where !== '' ? "{$where} table: " : 'table: ';
        if ($this->perPage !== null && ! in_array($this->perPage, self::ALLOWED_PER_PAGE, true)) {
            throw new InvalidArgumentException(
                sprintf('%sperPage(%d) must be 10, 25, 50 or 100.', $prefix, $this->perPage),
            );
        }
        if ($this->beforeReorder !== null && $this->reorderColumn === null) {
            throw new InvalidArgumentException(
                "{$prefix}beforeReorder requires reorderable(..) to be set on the same table.",
            );
        }
        if ($this->reorderColumn !== null && trim($this->reorderColumn) === '') {
            throw new InvalidArgumentException("{$prefix}reorderable column cannot be empty.");
        }
        if ($this->emptyAction !== null) {
            if ($this->emptyState === null) {
                throw new InvalidArgumentException(
                    "{$prefix}emptyAction(..) requires emptyState(title, description) on the same table.",
                );
            }
            if (trim($this->emptyAction->label) === '' || mb_strlen($this->emptyAction->label, 'UTF-8') > self::EMPTY_ACTION_MAX_LABEL_LENGTH) {
                throw new InvalidArgumentException(
                    sprintf('%semptyAction label must be 1 to %d characters.', $prefix, self::EMPTY_ACTION_MAX_LABEL_LENGTH),
                );
            }
            if (! UrlRule::isSafeRelative($this->emptyAction->url)) {
                throw new InvalidArgumentException(
                    sprintf(
                        '%semptyAction URL "%s" must be a safe relative URL starting with `/` (not `//`, no `\\`, whitespace or control characters, at most %d characters).',
                        $prefix,
                        $this->emptyAction->url,
                        UrlRule::MAX_LENGTH,
                    ),
                );
            }
        }

        if (! $softDeletes) {
            $sdActions = $this->softDeleteActionNames();
            if ($sdActions !== []) {
                throw new InvalidArgumentException(
                    sprintf('%s%s() requires the model to use SoftDeletes.', $prefix, $sdActions[0]),
                );
            }
        }

        foreach ($this->filters as $filter) {
            if ($filter instanceof Filter) {
                $filter->validate(rtrim($prefix, ': '));
            }
        }

        $cleanWhere = rtrim($prefix, ': ');
        $seenExplicitAdv = [];
        foreach ($this->explicitAdvancedFilters as $advField) {
            if ($advField instanceof AdvancedFilterField) {
                $advField->validate($cleanWhere);
                $advName = $advField->getName();
            } else {
                $advName = $advField->name;
            }
            if (isset($seenExplicitAdv[$advName])) {
                throw new InvalidArgumentException("{$prefix}duplicate advancedFilterField `{$advName}`; declare each field once.");
            }
            $seenExplicitAdv[$advName] = true;
        }

        $rowNames = [];
        $bulkNames = [];
        $headerNames = [];
        foreach ($this->actions as $action) {
            if (! ($action instanceof Action)) {
                continue;
            }
            $action->validate($where);
            $name = $action->getName();
            if (isset($rowNames[$name])) {
                throw new InvalidArgumentException("{$prefix}two row actions use the name `{$name}`.");
            }
            $rowNames[$name] = true;
        }
        foreach ($this->bulkActions as $action) {
            if (! ($action instanceof BulkAction)) {
                continue;
            }
            $action->validate($where);
            $name = $action->getName();
            if (isset($bulkNames[$name])) {
                throw new InvalidArgumentException("{$prefix}two bulk actions use the name `{$name}`.");
            }
            if (isset($rowNames[$name])) {
                throw new InvalidArgumentException("{$prefix}bulk action `{$name}` collides with another action of the same name.");
            }
            $bulkNames[$name] = true;
        }
        foreach ($this->headerActions as $action) {
            $action->validate($where);
            $name = $action->getName();
            if (isset($headerNames[$name])) {
                throw new InvalidArgumentException("{$prefix}two list header actions use the name `{$name}`.");
            }
            if (isset($rowNames[$name]) || isset($bulkNames[$name])) {
                throw new InvalidArgumentException("{$prefix}list header action `{$name}` collides with another action of the same name.");
            }
            $headerNames[$name] = true;
        }

        if ($this->csvExport !== null) {
            $this->csvExport->validate(rtrim($prefix, ': '));
            if ($this->columns === []) {
                throw new InvalidArgumentException("{$prefix}CSV export needs at least one declared column.");
            }
        }
        if ($this->csvImport !== null) {
            $this->csvImport->validate(rtrim($prefix, ': '));
        }

        $this->validateCustomizable($prefix);
        $this->validateShortcuts($prefix);
    }

    private function validateShortcuts(string $prefix): void
    {
        if (count($this->tabs) > SavedViews::MAX_TABS_PER_TABLE) {
            throw new InvalidArgumentException(
                sprintf(
                    '%sdeclares %d tabs; at most %d tabs are allowed per table.',
                    $prefix,
                    count($this->tabs),
                    SavedViews::MAX_TABS_PER_TABLE,
                ),
            );
        }

        $seenSlugs = [];
        foreach ($this->tabs as $tab) {
            $tab->validate($prefix);
            $slug = $tab->getSlug();
            if (isset($seenSlugs[$slug])) {
                throw new InvalidArgumentException("{$prefix}two tabs use the slug `{$slug}`.");
            }
            $seenSlugs[$slug] = true;
        }

        if ($this->defaultTab !== null) {
            if ($this->tabs === []) {
                throw new InvalidArgumentException(
                    "{$prefix}->defaultTab(\"{$this->defaultTab}\") requires at least one ->tab(..) on the same table.",
                );
            }
            if (! isset($seenSlugs[$this->defaultTab])) {
                throw new InvalidArgumentException(
                    "{$prefix}`default_tab` `{$this->defaultTab}` does not match any declared tab on this table.",
                );
            }
        }
    }

    private function validateCustomizable(string $prefix): void
    {
        if (! $this->customizable) {
            if ($this->defaultHidden !== []) {
                throw new InvalidArgumentException(
                    "{$prefix}`default_hidden` requires `customizable()` on the same table.",
                );
            }
            if ($this->lockedColumns !== []) {
                throw new InvalidArgumentException(
                    "{$prefix}`locked_columns` requires `customizable()` on the same table.",
                );
            }

            return;
        }

        if (count($this->columns) > TablePreferencesManager::MAX_COLUMNS) {
            throw new InvalidArgumentException(
                sprintf(
                    '%sa customizable table may declare at most %d columns (got %d).',
                    $prefix,
                    TablePreferencesManager::MAX_COLUMNS,
                    count($this->columns),
                ),
            );
        }

        $declared = array_fill_keys($this->declaredColumnNames(), true);

        $seenLocked = [];
        foreach ($this->lockedColumns as $name) {
            if (isset($seenLocked[$name])) {
                throw new InvalidArgumentException(
                    "{$prefix}`locked_columns` lists column `{$name}` more than once; remove duplicate names.",
                );
            }
            $seenLocked[$name] = true;
            if (! isset($declared[$name])) {
                throw new InvalidArgumentException(
                    "{$prefix}`locked_columns` names unknown column `{$name}`; declare the column on this table first.",
                );
            }
        }

        $seenHidden = [];
        foreach ($this->defaultHidden as $name) {
            if (isset($seenHidden[$name])) {
                throw new InvalidArgumentException(
                    "{$prefix}`default_hidden` lists column `{$name}` more than once; remove duplicate names.",
                );
            }
            $seenHidden[$name] = true;
            if (! isset($declared[$name])) {
                throw new InvalidArgumentException(
                    "{$prefix}`default_hidden` names unknown column `{$name}`; declare the column on this table first.",
                );
            }
        }

        $lockedSet = array_fill_keys($this->resolvedLockedColumns(), true);
        foreach ($this->defaultHidden as $name) {
            if (isset($lockedSet[$name])) {
                throw new InvalidArgumentException(
                    "{$prefix}column `{$name}` cannot be both locked and in `default_hidden`.",
                );
            }
        }
    }

    /**
     * Builds the schema v1 Table DTO.
     * Static calls leave csv_export, csv_import, and soft_deletes unset until the server gates them per user/resource.
     *
     * @param  ?class-string<Model>  $ownerModelClass
     */
    public function toSchema(
        bool $softDeletes = false,
        bool $includeCsvExport = false,
        bool $includeCsvImport = false,
        ?EmptyStateAction $emptyActionOverride = null,
        bool $overrideEmptyAction = false,
        ?Panel $panel = null,
        ?Authenticatable $user = null,
        ?string $ownerModelClass = null,
        bool $includePersisted = false,
    ): SchemaTable {
        $resolvedSortCol = $this->sortColumn;
        $schemaColumns = [];
        foreach ($this->columns as $column) {
            if ($column instanceof TextColumn) {
                $relSpec = $column->getRelationship();
                if ($relSpec !== null) {
                    $allowed = true;
                    if ($panel !== null && $user !== null && $ownerModelClass !== null) {
                        $targetResource = RecordScope::resolveTargetResource($panel, $ownerModelClass, $relSpec->target);
                        $allowed = $targetResource !== null && $targetResource::canViewAny($user);
                    }
                    $schemaColumns[] = $column->toSchema($allowed);

                    if ($resolvedSortCol !== null && ($resolvedSortCol === $column->column() || $resolvedSortCol === $column->name())) {
                        if (! $allowed) {
                            $resolvedSortCol = null;
                        } elseif ($column->isSortable()) {
                            $resolvedSortCol = $column->name();
                        }
                    }

                    continue;
                }
            }

            $schemaColumns[] = self::resolveColumnSchema($column);
        }

        $schemaFilters = [];
        foreach ($this->filters as $filter) {
            $schemaFilters[] = $filter instanceof SchemaFilter ? $filter : $filter->toSchema();
        }

        $schemaActions = [];
        foreach ($this->actions as $action) {
            $schemaActions[] = $action instanceof BuiltinRowAction ? $action : $action->toSchema();
        }

        $schemaBulkActions = [];
        foreach ($this->bulkActions as $action) {
            $schemaBulkActions[] = $action instanceof BuiltinBulkAction ? $action : $action->toSchema();
        }

        $schemaHeaderActions = [];
        foreach ($this->headerActions as $action) {
            $schemaHeaderActions[] = $action->toSchema();
        }

        $defaultSort = $resolvedSortCol !== null
            ? new Sort(column: $resolvedSortCol, direction: $this->sortDirection->toSchema())
            : null;

        $emptyState = null;
        if ($this->emptyState !== null) {
            $action = $overrideEmptyAction ? $emptyActionOverride : $this->emptyAction;
            $emptyState = new EmptyState(
                title: $this->emptyState->title,
                description: $this->emptyState->description,
                action: $action,
            );
        }

        $schemaTabs = [];
        foreach ($this->tabs as $tab) {
            $schemaTabs[] = $tab->toSchema();
        }

        $savedViewsCap = ($this->savedViews && $panel !== null && $user !== null && $panel->hasSavedViews())
            ? new SavedViewsCapability(can_share: $panel->canShareViews($user))
            : null;

        $canExportUnmasked = false;
        if ($includeCsvExport && $this->csvExport !== null && $user !== null && $this->hasMaskedColumn()) {
            $unmaskedCallback = $this->csvExport->getCanExportUnmasked();
            if ($unmaskedCallback !== null) {
                $canExportUnmasked = RecordScope::evalAbility($unmaskedCallback, $user);
            }
        }

        return new SchemaTable(
            columns: $schemaColumns,
            filters: $schemaFilters,
            actions: $schemaActions,
            bulk_actions: $schemaBulkActions,
            header_actions: $schemaHeaderActions,
            default_sort: $defaultSort,
            per_page: $this->perPage,
            empty_state: $emptyState,
            soft_deletes: $softDeletes,
            csv_export: $includeCsvExport ? $this->csvExport?->toSchema($canExportUnmasked) : null,
            csv_import: $includeCsvImport ? $this->csvImport?->toSchema() : null,
            reorderable: $this->reorderColumn !== null,
            advanced_filters: FilterQueryEvaluator::resolveSchemaSpecs($this, $panel, $user, $ownerModelClass),
            customizable: $this->buildCustomizableSpec($includePersisted),
            tabs: $schemaTabs,
            default_tab: $this->resolvedDefaultTab(),
            saved_views: $savedViewsCap,
            quick_view: $this->quickView,
        );
    }

    private static function resolveColumnSchema(object $column): SchemaColumn
    {
        if ($column instanceof SchemaColumn) {
            return $column;
        }
        if (! method_exists($column, 'toSchema')) {
            throw new InvalidArgumentException(
                sprintf('Expected a %s or column builder with toSchema(), got %s.', SchemaColumn::class, $column::class),
            );
        }
        $resolved = $column->toSchema();
        if (! ($resolved instanceof SchemaColumn)) {
            throw new InvalidArgumentException(
                sprintf('%s::toSchema() must return an instance of %s.', $column::class, SchemaColumn::class),
            );
        }

        return $resolved;
    }

    public static function buildEditableCellSpec(Column $column, Field $field): ?EditableCellSpec
    {
        if ($column instanceof TextColumn) {
            if ($field instanceof TextInput || $field instanceof Textarea) {
                return new EditableCellSpec(
                    kind: EditableCellKind::Text,
                    required: $field->isRequired(),
                    max_length: $field->getMaxLength(),
                );
            }

            return null;
        }

        if ($column instanceof NumberColumn) {
            if ($field instanceof NumberInput) {
                return new EditableCellSpec(
                    kind: EditableCellKind::Number,
                    required: $field->isRequired(),
                    min: $field->getMin(),
                    max: $field->getMax(),
                    step: $field->getStep(),
                );
            }

            return null;
        }

        if ($column instanceof MoneyColumn) {
            if ($field instanceof MoneyInput) {
                return new EditableCellSpec(
                    kind: EditableCellKind::Money,
                    required: $field->isRequired(),
                    min: $field->getMin(),
                    max: $field->getMax(),
                );
            }

            return null;
        }

        if ($column instanceof ToggleColumn) {
            return $field instanceof Toggle
                ? new EditableCellSpec(kind: EditableCellKind::Toggle, required: $field->isRequired())
                : null;
        }

        if ($column instanceof BadgeColumn) {
            if ($field instanceof Select) {
                $options = $column->hasEditableOptions()
                    ? $column->getEditableOptions()
                    : $field->getOptions();

                return new EditableCellSpec(
                    kind: EditableCellKind::Select,
                    required: $field->isRequired(),
                    options: $options,
                );
            }

            if ($field instanceof Radio) {
                $options = $column->hasEditableOptions()
                    ? $column->getEditableOptions()
                    : array_map(
                        static fn (ChoiceWithDescription $opt): Choice => new Choice(value: $opt->value, label: $opt->label),
                        $field->getOptions(),
                    );

                return new EditableCellSpec(
                    kind: EditableCellKind::Select,
                    required: $field->isRequired(),
                    options: $options,
                );
            }
        }

        return null;
    }
}
