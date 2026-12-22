<?php

declare(strict_types=1);

namespace Tinoleaf;

use Tinoleaf\Schema\Appearance as SchemaAppearance;
use Tinoleaf\Schema\Corners;
use Tinoleaf\Schema\Palette;
use Tinoleaf\Schema\PanelFont;

/**
 * Configures a panel's default palette, font, corner style, and optional user customization drawer (schema v1.18).
 */
final class Appearance
{
    private ?Palette $palette = null;

    private ?PanelFont $font = null;

    private ?Corners $corners = null;

    private bool $userChoice = false;

    private function __construct() {}

    public static function make(): self
    {
        return new self;
    }

    public function palette(Palette $palette): self
    {
        $this->palette = $palette;

        return $this;
    }

    public function font(PanelFont $font): self
    {
        $this->font = $font;

        return $this;
    }

    public function corners(Corners $corners): self
    {
        $this->corners = $corners;

        return $this;
    }

    public function userChoice(bool $enabled = true): self
    {
        $this->userChoice = $enabled;

        return $this;
    }

    public function getPalette(): ?Palette
    {
        return $this->palette;
    }

    public function getFont(): ?PanelFont
    {
        return $this->font;
    }

    public function getCorners(): ?Corners
    {
        return $this->corners;
    }

    public function hasUserChoice(): bool
    {
        return $this->userChoice;
    }

    public function isEmpty(): bool
    {
        return $this->palette === null
            && $this->font === null
            && $this->corners === null
            && ! $this->userChoice;
    }

    public function toSchema(): ?SchemaAppearance
    {
        if ($this->isEmpty()) {
            return null;
        }

        return new SchemaAppearance(
            palette: $this->palette,
            font: $this->font,
            corners: $this->corners,
            user_choice: $this->userChoice,
        );
    }
}
