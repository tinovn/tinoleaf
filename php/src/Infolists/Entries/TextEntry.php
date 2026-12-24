<?php

declare(strict_types=1);

namespace Tinoleaf\Infolists\Entries;

use Closure;
use Tinoleaf\Schema\TextEntry as SchemaTextEntry;
use Tinoleaf\Schema\TextLink;
use Tinoleaf\Support\BelongsToSpec;
use Tinoleaf\Support\UrlRule;

/** Displays a read-only text attribute (or related record title) on a record view page. */
final class TextEntry extends Entry
{
    private bool $mono = false;

    private bool $copyable = false;

    private ?string $placeholder = null;

    private ?BelongsToSpec $relationship = null;

    private ?Closure $urlResolver = null;

    private bool $download = false;

    private bool $external = false;

    private bool $externalHttp = false;

    public static function make(string $column): self
    {
        return new self($column);
    }

    /** Renders the value in a monospace font (for codes and phone numbers). */
    public function mono(bool $mono = true): self
    {
        $this->mono = $mono;

        return $this;
    }

    /** Adds a copy button beside the value. */
    public function copyable(bool $copyable = true): self
    {
        $this->copyable = $copyable;

        return $this;
    }

    /** Sets the muted text shown when the value is null or empty. */
    public function placeholder(string $text): self
    {
        $this->placeholder = $text !== '' ? $text : null;

        return $this;
    }

    /** Displays the title column of a related record instead of the foreign key. */
    public function relationship(string $modelOrRelation, string $titleColumn = 'name'): self
    {
        $this->relationship = new BelongsToSpec($modelOrRelation, $titleColumn);

        return $this;
    }

    /** Links this entry to a safe relative URL built from the record (emitted in InfolistRecord._urls). */
    public function url(Closure $resolver): self
    {
        $this->urlResolver = $resolver;

        return $this;
    }

    /** Marks the entry link as a file download (link: "download"); requires url() to be set. */
    public function download(bool $download = true): self
    {
        $this->download = $download;
        if ($download) {
            $this->external = false;
        }

        return $this;
    }

    /**
     * Lets url() open another site: the value becomes a link in a new tab, marked as leaving the panel. Only complete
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

    public function getPlaceholder(): ?string
    {
        return $this->placeholder;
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

    public function toSchema(): SchemaTextEntry
    {
        $link = null;
        if ($this->urlResolver !== null) {
            $link = match (true) {
                $this->external => TextLink::External,
                $this->download => TextLink::Download,
                default => TextLink::Page,
            };
        }

        return new SchemaTextEntry(
            name: $this->name(),
            label: $this->resolvedLabel(),
            mono: $this->mono,
            copyable: $this->copyable,
            span: $this->span,
            placeholder: $this->placeholder,
            link: $link,
        );
    }
}
