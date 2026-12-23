<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;
use Tinoleaf\Schema\Attributes\OneOf;
use Tinoleaf\Schema\Attributes\ValueKind;

/** Resource list table specification: columns, filters, actions, sorting, paging, and CSV ($defs/Table). */
final readonly class Table implements JsonSerializable
{
    use SerializesToSchemaJson;

    /**
     * @param  list<Column>  $columns
     * @param  list<Filter>  $filters
     * @param  list<RowAction>  $actions
     * @param  list<BulkAction>  $bulk_actions
     * @param  list<CustomAction>  $header_actions
     * @param  list<FilterFieldSpec>  $advanced_filters
     * @param  list<TableTabSpec>  $tabs
     */
    public function __construct(
        #[OneOf(Column::class)]
        public array $columns,
        #[OneOf(Filter::class)]
        public array $filters = [],
        #[OneOf(RowAction::class)]
        public array $actions = [],
        #[OneOf(BulkAction::class)]
        public array $bulk_actions = [],
        #[ListOf(CustomAction::class)]
        public array $header_actions = [],
        public ?Sort $default_sort = null,
        public ?int $per_page = null,
        public ?EmptyState $empty_state = null,
        public bool $soft_deletes = false,
        public ?CsvExportSpec $csv_export = null,
        public ?CsvImportSpec $csv_import = null,
        #[ValueKind('const_true')]
        public bool $reorderable = false,
        #[ListOf(FilterFieldSpec::class)]
        public array $advanced_filters = [],
        public ?TableCustomizableSpec $customizable = null,
        #[ListOf(TableTabSpec::class)]
        public array $tabs = [],
        public ?string $default_tab = null,
        public ?SavedViewsCapability $saved_views = null,
        #[ValueKind('const_true')]
        public bool $quick_view = false,
        /** The server searches the table its own way (schema/v1 1.22). */
        #[ValueKind('const_true')]
        public bool $searchable = false,
        /** Text of the empty search box (schema/v1 1.22). */
        public ?string $search_placeholder = null,
    ) {}
}
