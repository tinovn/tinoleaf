<?php

declare(strict_types=1);

namespace Tinoleaf;

use Tinoleaf\Schema\LoginHero as SchemaLoginHero;

/**
 * Configures custom same-origin artwork and optional copy for the sign-in page hero (schema v1.13).
 */
final class LoginHero
{
    private string $label = '';

    private bool $labelSet = false;

    private string $title = '';

    private bool $titleSet = false;

    private string $text = '';

    private bool $textSet = false;

    private function __construct(
        private readonly string $imageUrl,
    ) {}

    public static function make(string $imageUrl): self
    {
        return new self($imageUrl);
    }

    public function label(string $label): self
    {
        $this->label = $label;
        $this->labelSet = true;

        return $this;
    }

    public function title(string $title): self
    {
        $this->title = $title;
        $this->titleSet = true;

        return $this;
    }

    public function text(string $text): self
    {
        $this->text = $text;
        $this->textSet = true;

        return $this;
    }

    public function getImageUrl(): string
    {
        return $this->imageUrl;
    }

    public function hasLabel(): bool
    {
        return $this->labelSet;
    }

    public function getLabel(): string
    {
        return $this->label;
    }

    public function hasTitle(): bool
    {
        return $this->titleSet;
    }

    public function getTitle(): string
    {
        return $this->title;
    }

    public function hasText(): bool
    {
        return $this->textSet;
    }

    public function getText(): string
    {
        return $this->text;
    }

    public function toSchema(): SchemaLoginHero
    {
        return new SchemaLoginHero(
            image_url: $this->imageUrl,
            label: $this->labelSet ? $this->label : null,
            title: $this->titleSet ? $this->title : null,
            text: $this->textSet ? $this->text : null,
        );
    }
}
