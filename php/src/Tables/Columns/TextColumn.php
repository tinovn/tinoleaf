<?php

declare(strict_types=1);

namespace Tinoleaf\Tables\Columns;

use Closure;
use InvalidArgumentException;
use Tinoleaf\Schema\EditableCellKind;
use Tinoleaf\Schema\EditableCellSpec;
use Tinoleaf\Schema\TextColumn as SchemaTextColumn;
use Tinoleaf\Schema\TextLink;
use Tinoleaf\Support\BelongsToSpec;
use Tinoleaf\Support\UrlRule;
use Tinoleaf\Support\VnRules;

/** Displays a model attribute (or related record title) as text in a table cell. */
final class TextColumn extends Column
{
    private ?string $description = null;

    private bool $mono = false;

    private bool $copyable = false;

    private ?int $limit = null;

    private ?int $lines = null;

    private ?int $minWidth = null;

    private ?BelongsToSpec $relationship = null;

    private ?Closure $urlResolver = null;

    private bool $download = false;

    private bool $external = false;

    private bool $externalHttp = false;

    /** @var 'none'|'custom'|'vn_id'|'vn_phone' */
    private string $maskMode = 'none';

    private int $maskKeepStart = 0;

    private int $maskKeepEnd = 0;

    public static function make(string $column): self
    {
        return new self($column);
    }

    /** Includes this column in the table search box (accent- and case-insensitive). */
    public function searchable(bool $searchable = true): self
    {
        $this->searchable = $searchable;

        return $this;
    }

    /** Shows another column of the same row as a second line under the primary value. */
    public function description(string $descriptionColumn): self
    {
        if (trim($descriptionColumn) === '') {
            throw new InvalidArgumentException('Tinoleaf description column name cannot be empty.');
        }

        $this->description = $descriptionColumn;

        return $this;
    }

    /** Renders the value in a monospace font (for codes such as SKUs). */
    public function mono(bool $mono = true): self
    {
        $this->mono = $mono;

        return $this;
    }

    /** Adds a copy button beside the cell value. */
    public function copyable(bool $copyable = true): self
    {
        $this->copyable = $copyable;

        return $this;
    }

    /** Shows at most $chars characters (1..500, checked at boot) with an ellipsis; row data stays full. */
    public function limit(int $chars): self
    {
        $this->limit = $chars;

        return $this;
    }

    /**
     * Wraps the text by words up to $lines lines (2..4, checked at boot), then an ellipsis; hovering, tapping, or
     * focusing shows the full text. Without it a column keeps to one line; the cards of a phone show the whole text.
     */
    public function lines(int $lines): self
    {
        $this->lines = $lines;

        return $this;
    }

    /**
     * Keeps the text at least $pixels wide (80..600, checked at boot) in a table, without the image before it; the
     * second line of description() gets the same room. For a column whose second line is longer than the text above it,
     * such as an email address under a name. The cards of a phone ignore it.
     */
    public function minWidth(int $pixels): self
    {
        $this->minWidth = $pixels;

        return $this;
    }

    /** Displays the title column of a related record instead of the foreign key. */
    public function relationship(string $modelOrRelation, string $titleColumn = 'name'): self
    {
        $this->relationship = BelongsToSpec::make($modelOrRelation, $titleColumn);

        return $this;
    }

    /**
     * Displays the title column of a related belongs_to record instead of the foreign key, and enables
     * scoped sorting and accent-insensitive searching when combined with ->sortable() / ->searchable().
     */
    public function belongsTo(string $modelOrRelation, string $titleColumn = 'name'): self
    {
        return $this->relationship($modelOrRelation, $titleColumn);
    }

    /** Links each cell to a safe relative URL built from the row record (emitted in Row._urls). */
    public function url(Closure $resolver): self
    {
        $this->urlResolver = $resolver;

        return $this;
    }

    /** Marks the cell link as a file download (link: "download"); requires url() to be set. */
    public function download(bool $download = true): self
    {
        $this->download = $download;
        if ($download) {
            $this->external = false;
        }

        return $this;
    }

    /**
     * Lets url() open another site: each cell becomes a link in a new tab, marked as leaving the panel. Only complete
     * https:// addresses pass; anything else (http://, javascript:, an address with a user name or password, a broken
     * one) stays plain text and is logged once per request. Replaces download().
     */
    public function externalUrl(): self
    {
        $this->download = false;
        $this->external = true;
        $this->externalHttp = false;

        return $this;
    }

    /** The same as externalUrl(), and plain http:// addresses pass too. */
    public function externalUrlWithHttp(): self
    {
        $this->externalUrl();
        $this->externalHttp = true;

        return $this;
    }

    /** Masks the cell value on the server, keeping $keepStart leading and $keepEnd trailing characters. */
    public function mask(int $keepStart, int $keepEnd): self
    {
        if ($keepStart < 0 || $keepEnd < 0) {
            throw new InvalidArgumentException("TextColumn `{$this->column}` mask({$keepStart}, {$keepEnd}) lengths must be non-negative.");
        }
        $this->maskMode = 'custom';
        $this->maskKeepStart = $keepStart;
        $this->maskKeepEnd = $keepEnd;

        return $this;
    }

    /** Masks a Vietnamese citizen ID on the server, keeping only the last 4 digits (`********1234`). */
    public function maskVnId(): self
    {
        $this->maskMode = 'vn_id';
        $this->maskKeepStart = 0;
        $this->maskKeepEnd = 4;

        return $this;
    }

    /** Masks a Vietnamese phone number on the server (`090***4567` / `+8490***4567`). */
    public function maskVnPhone(): self
    {
        $this->maskMode = 'vn_phone';
        $this->maskKeepStart = 0;
        $this->maskKeepEnd = 0;

        return $this;
    }

    public function name(): string
    {
        return $this->relationship !== null
            ? $this->relationship->rowKey($this->column)
            : $this->column;
    }

    public function isMono(): bool
    {
        return $this->mono;
    }

    public function isCopyable(): bool
    {
        return $this->copyable;
    }

    public function getDescriptionColumn(): ?string
    {
        return $this->description;
    }

    public function getLimit(): ?int
    {
        return $this->limit;
    }

    public function getLines(): ?int
    {
        return $this->lines;
    }

    public function getMinWidth(): ?int
    {
        return $this->minWidth;
    }

    public function getRelationship(): ?BelongsToSpec
    {
        return $this->relationship;
    }

    public function getUrlResolver(): ?Closure
    {
        return $this->urlResolver;
    }

    public function isDownload(): bool
    {
        return $this->download;
    }

    public function isExternal(): bool
    {
        return $this->external;
    }

    /** Whether the link of this node may open $url: same-origin, or another site after externalUrl(). */
    public function allowsUrl(string $url): bool
    {
        return $this->external ? UrlRule::isSafeExternal($url, $this->externalHttp) : UrlRule::isSafeRelative($url);
    }

    /**
     * What the log says about a dropped address. One of another site may hold a password and stays out of it.
     *
     * @return array<string, string>
     */
    public function droppedUrlContext(string $url): array
    {
        return $this->external
            ? ['rule' => $this->externalHttp
                ? 'externalUrlWithHttp() opens only complete https:// or http:// addresses without user info'
                : 'externalUrl() opens only complete https:// addresses without user info; externalUrlWithHttp() also opens http:// ones']
            : ['url' => $url, 'rule' => 'URLs must start with "/"; externalUrl() opens another site'];
    }

    public function isMasked(): bool
    {
        return $this->maskMode !== 'none';
    }

    public function isMaskVnId(): bool
    {
        return $this->maskMode === 'vn_id';
    }

    public function applyMask(string $raw): string
    {
        return match ($this->maskMode) {
            'custom' => VnRules::maskText($raw, $this->maskKeepStart, $this->maskKeepEnd),
            'vn_id' => VnRules::maskVnId($raw),
            'vn_phone' => VnRules::maskVnPhone($raw),
            default => $raw,
        };
    }

    /** Evaluates the URL callback for $record without safety filtering; returns null when unset or empty. */
    public function resolveUrl(object $record): ?string
    {
        if ($this->urlResolver === null) {
            return null;
        }

        $url = ($this->urlResolver)($record);
        if (! is_string($url) || $url === '') {
            return null;
        }

        return $url;
    }

    /** Evaluates the URL callback for $record and returns it only when allowsUrl() accepts it. */
    public function resolveSafeUrl(object $record): ?string
    {
        $url = $this->resolveUrl($record);
        if ($url === null || ! $this->allowsUrl($url)) {
            return null;
        }

        return $url;
    }

    public function toSchema(bool $allowRelationSortAndSearch = true): SchemaTextColumn
    {
        $link = null;
        if ($this->urlResolver !== null) {
            $link = match (true) {
                $this->external => TextLink::External,
                $this->download => TextLink::Download,
                default => TextLink::Page,
            };
        }

        $sortable = $this->sortable && ($this->relationship === null || $allowRelationSortAndSearch);
        $searchable = $this->searchable && ($this->relationship === null || $allowRelationSortAndSearch);

        return new SchemaTextColumn(
            name: $this->name(),
            label: $this->resolvedLabel(),
            sortable: $sortable,
            searchable: $searchable,
            hide_below: $this->hideBelow,
            description: $this->description,
            mono: $this->mono,
            copyable: $this->copyable,
            limit: $this->limit,
            link: $link,
            editable: $this->resolvedEditable ?? ($this->editable
                ? new EditableCellSpec(kind: EditableCellKind::Text)
                : null),
            masked: $this->isMasked(),
            lines: $this->lines,
            min_width: $this->minWidth,
        );
    }
}
