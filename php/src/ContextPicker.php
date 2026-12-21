<?php

declare(strict_types=1);

namespace Tinoleaf;

use Tinoleaf\Schema\ContextPickerRef;

/**
 * Configures the working-context picker displayed in the top bar's left slot (schema v1.13).
 */
final readonly class ContextPicker
{
    private function __construct(
        private string $label,
        private string $endpoint,
    ) {}

    public static function make(string $label, string $endpoint): self
    {
        return new self($label, $endpoint);
    }

    public function getLabel(): string
    {
        return $this->label;
    }

    public function getEndpoint(): string
    {
        return $this->endpoint;
    }

    public function toSchema(): ContextPickerRef
    {
        return new ContextPickerRef(
            label: $this->label,
            endpoint: $this->endpoint,
        );
    }
}
