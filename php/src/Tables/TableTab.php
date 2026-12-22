<?php

declare(strict_types=1);

namespace Tinoleaf\Tables;

use Closure;
use InvalidArgumentException;
use Tinoleaf\Check\PanelChecker;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\TableTabSpec;

/**
 * Developer-defined preset filter tab in a table's shortcuts bar (schema/v1 1.16).
 */
final class TableTab
{
    private ?Closure $query = null;

    private ?Icon $icon = null;

    private bool $badge = false;

    private ?Color $badgeColor = null;

    private function __construct(
        private readonly string $slug,
        private readonly string $label,
        private readonly bool $isAll,
    ) {}

    /**
     * Declares the unfiltered "All" preset tab (`slug: "all"`, `is_all: true`).
     */
    public static function all(string $label): self
    {
        return new self(slug: 'all', label: $label, isAll: true);
    }

    /**
     * Declares a preset filter tab with URL slug (`?tab=<slug>`) and visible label.
     * Non-all tabs must provide a narrowing callback via `->query(..)`.
     */
    public static function make(string $slug, string $label): self
    {
        return new self(slug: $slug, label: $label, isAll: false);
    }

    /**
     * Sets the server-side query narrowing callback (`fn (Builder $q, Authenticatable $user): Builder`)
     * applied inside `RecordScope::narrow($query, ...)`.
     */
    public function query(Closure $callback): self
    {
        $this->query = $callback;

        return $this;
    }

    public function icon(?Icon $icon): self
    {
        $this->icon = $icon;

        return $this;
    }

    public function badge(bool $enabled = true): self
    {
        $this->badge = $enabled;

        return $this;
    }

    public function badgeColor(?Color $color): self
    {
        $this->badgeColor = $color;

        return $this;
    }

    public function getSlug(): string
    {
        return $this->slug;
    }

    public function getLabel(): string
    {
        return $this->label;
    }

    public function isAll(): bool
    {
        return $this->isAll;
    }

    public function hasBadge(): bool
    {
        return $this->badge;
    }

    public function getIcon(): ?Icon
    {
        return $this->icon;
    }

    public function getBadgeColor(): ?Color
    {
        return $this->badgeColor;
    }

    public function hasQuery(): bool
    {
        return $this->query !== null;
    }

    public function getQuery(): ?Closure
    {
        return $this->query;
    }

    public function validate(string $prefix): void
    {
        if (! PanelChecker::isValidSlug($this->slug)) {
            throw new InvalidArgumentException(
                "{$prefix}tab slug `{$this->slug}` must use lowercase letters, digits, and `-` (1 to 64 chars).",
            );
        }

        if (trim($this->label) === '') {
            throw new InvalidArgumentException(
                "{$prefix}tab `{$this->slug}` label cannot be empty.",
            );
        }

        if ($this->isAll) {
            if ($this->query !== null) {
                throw new InvalidArgumentException(
                    "{$prefix}tab `{$this->slug}` is marked as `all` and must not also declare ->query(..).",
                );
            }
        } elseif ($this->query === null) {
            throw new InvalidArgumentException(
                "{$prefix}tab `{$this->slug}` needs ->query(fn (Builder \$q, Authenticatable \$user) => ...) (or use TableTab::all(..) for the unfiltered tab).",
            );
        }
    }

    public function toSchema(): TableTabSpec
    {
        return new TableTabSpec(
            slug: $this->slug,
            label: $this->label,
            icon: $this->icon,
            badge: $this->badge,
            badge_color: $this->badgeColor,
            is_all: $this->isAll,
        );
    }
}
