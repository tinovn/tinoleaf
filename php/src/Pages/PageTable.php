<?php

declare(strict_types=1);

namespace Tinoleaf\Pages;

use Closure;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Tinoleaf\Panel;
use Tinoleaf\Schema\CustomPageTableBlock;
use Tinoleaf\Tables\Table;

/**
 * Declares a read-only embedded table block on a `CustomPage`, backed by a registered `Resource`'s
 * `query($user)` and `canViewAny($user)` policy, optionally narrowed further by `narrow(...)`.
 */
final class PageTable
{
    private ?string $description = null;

    private bool $descriptionSet = false;

    private ?Closure $narrow = null;

    private ?Closure $tableBuilder = null;

    /**
     * @param  class-string<\Tinoleaf\Resource>|string  $resourceClass
     */
    private function __construct(
        private readonly string $id,
        private readonly string $title,
        private readonly string $resourceClass,
    ) {}

    /**
     * @param  class-string<\Tinoleaf\Resource>|string  $resourceClass
     */
    public static function make(string $id, string $title, string $resourceClass): self
    {
        return new self($id, $title, $resourceClass);
    }

    public function description(string $description): self
    {
        $this->description = $description;
        $this->descriptionSet = true;

        return $this;
    }

    /**
     * Adds an AND-grouped narrowing query callback (`fn (Builder $q, Authenticatable $user): Builder`)
     * executed inside `RecordScope::narrow(...)` after `Resource::query($user)` and live soft-delete filtering.
     */
    public function narrow(Closure $narrow): self
    {
        $this->narrow = $narrow;

        return $this;
    }

    /**
     * Configures the read-only table columns, filters, default sort, page size, and `viewAction()` / `editAction()`.
     */
    public function table(Closure $tableBuilder): self
    {
        $this->tableBuilder = $tableBuilder;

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

    /**
     * @return class-string<\Tinoleaf\Resource>|string
     */
    public function getResourceClass(): string
    {
        return $this->resourceClass;
    }

    public function getNarrow(): ?Closure
    {
        return $this->narrow;
    }

    public function getTableBuilder(): ?Closure
    {
        return $this->tableBuilder;
    }

    public function buildTable(): Table
    {
        if ($this->tableBuilder === null) {
            return Table::make();
        }

        $built = ($this->tableBuilder)(Table::make());

        return $built instanceof Table ? $built : Table::make();
    }

    /**
     * @param  ?class-string<Model>  $ownerModelClass
     */
    public function toSchema(
        string $resourceSlug,
        ?Panel $panel = null,
        ?Authenticatable $user = null,
        ?string $ownerModelClass = null,
    ): CustomPageTableBlock {
        $built = $this->buildTable()->withoutQuickView()->toSchema(
            softDeletes: false,
            includeCsvExport: false,
            includeCsvImport: false,
            panel: $panel,
            user: $user,
            ownerModelClass: $ownerModelClass,
            includePersisted: $panel !== null && $panel->hasTablePreferences(),
        );

        return new CustomPageTableBlock(
            id: $this->id,
            title: $this->title,
            resource: $resourceSlug,
            table: $built,
            description: ($this->description !== null && $this->description !== '') ? $this->description : null,
        );
    }
}
