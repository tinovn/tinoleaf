<?php

declare(strict_types=1);

namespace Tinoleaf\Auth;

use Illuminate\Mail\Mailable;
use Illuminate\Support\HtmlString;

/**
 * The default "reset your password" email: plain text only, in the panel's language
 * (`I18n::passwordResetMail`). A Mailable rather than `Mail::raw`, so `Mail::fake()` records it.
 */
final class PasswordResetMail extends Mailable
{
    public function __construct(
        public readonly string $resetSubject,
        public readonly string $resetText,
    ) {}

    public function build(): self
    {
        return $this->subject($this->resetSubject);
    }

    /**
     * Only a text part, sent as it is: an Htmlable view is not rendered through Blade.
     *
     * @return array<string, HtmlString>
     */
    protected function buildView(): array
    {
        return ['text' => new HtmlString($this->resetText)];
    }
}
