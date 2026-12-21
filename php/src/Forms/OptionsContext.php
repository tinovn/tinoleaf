<?php

declare(strict_types=1);

namespace Tinoleaf\Forms;

use Illuminate\Contracts\Auth\Authenticatable;
use Tinoleaf\Schema\Locale;

/**
 * Inputs passed to a Select or MultiSelect optionsUsing() callback.
 */
final readonly class OptionsContext
{
    /**
     * @param  array<string, mixed>  $form
     * @param  array<string, mixed>|null  $item
     * @param  list<int>  $itemIndex
     */
    public function __construct(
        public Authenticatable $user,
        public Locale $locale,
        public ?string $record = null,
        public array $form = [],
        public ?array $item = null,
        public array $itemIndex = [],
        public string $q = '',
    ) {}
}
