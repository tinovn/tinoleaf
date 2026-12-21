<?php

declare(strict_types=1);

namespace Tinoleaf\Pages;

use Closure;
use Illuminate\Contracts\Auth\Authenticatable;
use Tinoleaf\Actions\HeaderAction;
use Tinoleaf\Database\RecordScope;
use Tinoleaf\Panel;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Widgets\Widget;

/**
 * Fluent builder for a standalone custom panel page (schema v1.14 `kind: "custom"`) served under
 * `{path}/{slug}` and composed of header actions, widget groups, resource-backed `PageTable`s,
 * and standalone `PageForm`s.
 */
final class CustomPage
{
    private Icon $icon = Icon::Doc;

    private ?string $description = null;

    private bool $descriptionSet = false;

    private bool $hiddenInNavigation = false;

    /** @var Closure|array{0: class-string|object, 1: string}|null */
    private Closure|array|null $canAccess = null;

    /** @var Closure|array{0: class-string|object, 1: string}|null */
    private Closure|array|null $navigationBadge = null;

    /** @var list<HeaderAction> */
    private array $headerActions = [];

    /**
     * @var list<array{
     *     type: 'widgets'|'table'|'form',
     *     id: string,
     *     title?: ?string,
     *     titleSet?: bool,
     *     widgets?: list<Widget>,
     *     table?: PageTable,
     *     form?: PageForm
     * }>
     */
    private array $blocks = [];

    private function __construct(
        private readonly string $slug,
        private readonly string $title,
    ) {}

    public static function make(string $slug, string $title): self
    {
        return new self($slug, $title);
    }

    public function icon(Icon $icon): self
    {
        $this->icon = $icon;

        return $this;
    }

    public function description(string $description): self
    {
        $this->description = $description;
        $this->descriptionSet = true;

        return $this;
    }

    public function hiddenInNavigation(bool $hidden = true): self
    {
        $this->hiddenInNavigation = $hidden;

        return $this;
    }

    /** @param  Closure|array{0: class-string|object, 1: string}  $callback */
    public function canAccess(Closure|array $callback): self
    {
        $this->canAccess = $callback;

        return $this;
    }

    /** @param  Closure|array{0: class-string|object, 1: string}  $callback */
    public function navigationBadge(Closure|array $callback): self
    {
        $this->navigationBadge = $callback;

        return $this;
    }

    public function headerAction(HeaderAction $action): self
    {
        $this->headerActions[] = $action;

        return $this;
    }

    /** @param  list<HeaderAction>  $actions */
    public function headerActions(array $actions): self
    {
        foreach ($actions as $action) {
            $this->headerAction($action);
        }

        return $this;
    }

    /** @param  list<Widget>  $widgets */
    public function widgets(string $id, array $widgets, ?string $title = null): self
    {
        $this->blocks[] = [
            'type' => 'widgets',
            'id' => $id,
            'title' => $title,
            'titleSet' => $title !== null,
            'widgets' => $widgets,
        ];

        return $this;
    }

    /** @param  list<Widget>  $widgets */
    public function widgetsTitled(string $id, string $title, array $widgets): self
    {
        return $this->widgets($id, $widgets, $title);
    }

    public function table(PageTable $table): self
    {
        $this->blocks[] = [
            'type' => 'table',
            'id' => $table->getId(),
            'table' => $table,
        ];

        return $this;
    }

    public function form(PageForm $form): self
    {
        $this->blocks[] = [
            'type' => 'form',
            'id' => $form->getId(),
            'form' => $form,
        ];

        return $this;
    }

    public function getSlug(): string
    {
        return $this->slug;
    }

    public function getTitle(): string
    {
        return $this->title;
    }

    public function getIcon(): Icon
    {
        return $this->icon;
    }

    public function hasDescription(): bool
    {
        return $this->descriptionSet;
    }

    public function getDescription(): ?string
    {
        return $this->description;
    }

    public function isHiddenInNavigation(): bool
    {
        return $this->hiddenInNavigation;
    }

    public function hasCanAccess(): bool
    {
        return $this->canAccess !== null;
    }

    /** @return Closure|array{0: class-string|object, 1: string}|null */
    public function getCanAccess(): Closure|array|null
    {
        return $this->canAccess;
    }

    /** @return Closure|array{0: class-string|object, 1: string}|null */
    public function getNavigationBadgeCallback(): Closure|array|null
    {
        return $this->navigationBadge;
    }

    /** @return list<HeaderAction> */
    public function getHeaderActions(): array
    {
        return $this->headerActions;
    }

    /**
     * @return list<array{
     *     type: 'widgets'|'table'|'form',
     *     id: string,
     *     title?: ?string,
     *     titleSet?: bool,
     *     widgets?: list<Widget>,
     *     table?: PageTable,
     *     form?: PageForm
     * }>
     */
    public function getBlocks(): array
    {
        return $this->blocks;
    }

    public function allows(Authenticatable $user): bool
    {
        if ($this->canAccess === null) {
            return false;
        }

        return RecordScope::evalAbility($this->canAccess, $user);
    }

    public function resolveNavigationBadge(Authenticatable $user): ?int
    {
        if ($this->navigationBadge === null) {
            return null;
        }

        $value = Panel::invokeCallback($this->navigationBadge, $user);
        if (is_int($value)) {
            return $value > 0 ? $value : null;
        }
        if (is_string($value) && preg_match('/\A[0-9]+\z/', $value) === 1) {
            $parsed = (int) $value;

            return $parsed > 0 ? $parsed : null;
        }

        return null;
    }

    public function findWidget(string $id): ?Widget
    {
        foreach ($this->blocks as $block) {
            if ($block['type'] !== 'widgets') {
                continue;
            }
            foreach ($block['widgets'] ?? [] as $widget) {
                if ($widget->getId() === $id) {
                    return $widget;
                }
            }
        }

        return null;
    }

    public function findTable(string $id): ?PageTable
    {
        foreach ($this->blocks as $block) {
            if ($block['type'] === 'table' && isset($block['table']) && $block['table']->getId() === $id) {
                return $block['table'];
            }
        }

        return null;
    }

    public function findForm(string $id): ?PageForm
    {
        foreach ($this->blocks as $block) {
            if ($block['type'] === 'form' && isset($block['form']) && $block['form']->getId() === $id) {
                return $block['form'];
            }
        }

        return null;
    }

    public function findHeaderAction(string $name): ?HeaderAction
    {
        foreach ($this->headerActions as $action) {
            if ($action->getName() === $name) {
                return $action;
            }
        }

        return null;
    }
}
