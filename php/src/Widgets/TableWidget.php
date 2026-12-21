<?php

declare(strict_types=1);

namespace Tinoleaf\Widgets;

use Closure;
use InvalidArgumentException;
use Tinoleaf\Schema\Column as SchemaColumn;
use Tinoleaf\Schema\TableWidget as SchemaTableWidget;

/** Compact dashboard table widget showing the latest records of a resource (1..100). */
final class TableWidget extends Widget
{
    public const int MIN_LIMIT = 1;

    public const int MAX_LIMIT = 100;

    /** @var list<object> */
    private array $columns = [];

    private ?Closure $narrowQuery = null;

    private ?Closure $narrowQueryWithContext = null;

    /** @param  class-string  $resourceClass */
    private function __construct(
        string $id,
        private readonly string $resourceClass,
        private readonly int $limit,
        private readonly ?Closure $columnsCallback = null,
    ) {
        parent::__construct($id);
    }

    /** @param  class-string  $resourceClass */
    public static function make(string $id, string $resourceClass, int $limit, ?Closure $columns = null): self
    {
        return new self($id, $resourceClass, $limit, $columns);
    }

    /** Adds a Schema\Column or any column builder exposing toSchema(): Schema\Column. */
    public function column(object $column): self
    {
        self::assertColumnObject($column);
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

    /** Narrows the widget's query after Resource::query($user) and soft-delete live filtering. */
    public function query(Closure $narrow): self
    {
        $this->narrowQuery = $narrow;

        return $this;
    }

    /** Narrows the widget's query with full WidgetContext (including $ctx->period) after Resource::query($user). */
    public function queryWithContext(Closure $narrow): self
    {
        $this->narrowQueryWithContext = $narrow;

        return $this;
    }

    /** @return class-string */
    public function getResourceClass(): string
    {
        return $this->resourceClass;
    }

    public function getLimit(): int
    {
        return $this->limit;
    }

    public function getQueryNarrow(): ?Closure
    {
        return $this->narrowQuery;
    }

    public function getQueryNarrowWithContext(): ?Closure
    {
        return $this->narrowQueryWithContext;
    }

    /**
     * Returns all declared column objects (from constructor closure plus any added via ->column()).
     *
     * @return list<object>
     */
    public function getColumns(): array
    {
        $all = [];
        if ($this->columnsCallback !== null) {
            $built = ($this->columnsCallback)();
            if (! is_array($built)) {
                throw new InvalidArgumentException("widget `{$this->id}`: columns callback must return a list of columns.");
            }
            foreach ($built as $col) {
                if (! is_object($col)) {
                    throw new InvalidArgumentException("widget `{$this->id}`: every column must be an object.");
                }
                self::assertColumnObject($col);
                $all[] = $col;
            }
        }
        foreach ($this->columns as $col) {
            $all[] = $col;
        }

        return $all;
    }

    public function validate(): void
    {
        parent::validate();

        if (trim($this->resourceClass) === '') {
            throw new InvalidArgumentException("widget `{$this->id}`: no resource class configured.");
        }
        if ($this->limit < self::MIN_LIMIT || $this->limit > self::MAX_LIMIT) {
            throw new InvalidArgumentException(
                sprintf(
                    'widget `%s`: shows %d records; the limit is %d to %d.',
                    $this->id,
                    $this->limit,
                    self::MIN_LIMIT,
                    self::MAX_LIMIT,
                ),
            );
        }

        $columns = $this->getColumns();
        if ($columns === []) {
            throw new InvalidArgumentException("widget `{$this->id}` has no column.");
        }
        foreach ($columns as $column) {
            self::resolveColumnSchema($column);
        }
    }

    public function toSchema(?string $resourceSlug = null): SchemaTableWidget
    {
        $schemaColumns = [];
        foreach ($this->getColumns() as $column) {
            $schemaColumns[] = self::resolveColumnSchema($column);
        }

        return new SchemaTableWidget(
            id: $this->id,
            resource: $resourceSlug ?? $this->resourceClass,
            columns: $schemaColumns,
            title: ($this->title !== null && $this->title !== '') ? $this->title : null,
            span: $this->span,
        );
    }

    private static function assertColumnObject(object $column): void
    {
        if (! ($column instanceof SchemaColumn) && ! method_exists($column, 'toSchema')) {
            throw new InvalidArgumentException(
                sprintf('Expected a %s or column builder with toSchema(), got %s.', SchemaColumn::class, $column::class),
            );
        }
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
}
