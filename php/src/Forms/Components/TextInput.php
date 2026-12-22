<?php

declare(strict_types=1);

namespace Tinoleaf\Forms\Components;

use InvalidArgumentException;
use Tinoleaf\Schema\TextField;
use Tinoleaf\Schema\TextInputType;
use Tinoleaf\Schema\VnTextFormat;

/**
 * Single-line text form field.
 */
final class TextInput extends Field
{
    private ?TextInputType $input = null;

    private ?int $maxLength = null;

    private bool $mono = false;

    private ?string $suffix = null;

    private ?string $default = null;

    private ?VnTextFormat $vnFormat = null;

    private bool $phoneE164 = false;

    private bool $characterCount = true;

    public static function make(string $name): self
    {
        return new self($name);
    }

    public function email(): self
    {
        $this->input = TextInputType::Email;

        return $this;
    }

    public function tel(): self
    {
        $this->input = TextInputType::Tel;

        return $this;
    }

    public function url(): self
    {
        $this->input = TextInputType::Url;

        return $this;
    }

    public function maxLength(int $length): self
    {
        if ($length < 1) {
            throw new InvalidArgumentException("TextInput `{$this->name}` maxLength({$length}) must be at least 1.");
        }
        $this->maxLength = $length;

        return $this;
    }

    public function characterCount(bool $enabled = true): self
    {
        $this->characterCount = $enabled;

        return $this;
    }

    public function hasCharacterCount(): bool
    {
        return $this->characterCount;
    }

    public function mono(bool $mono = true): self
    {
        $this->mono = $mono;

        return $this;
    }

    public function suffix(string $suffix): self
    {
        $this->suffix = $suffix;

        return $this;
    }

    public function default(string $value): self
    {
        $this->default = $value;

        return $this;
    }

    /** Validates and normalizes a Vietnamese tax code (10/13-digit enterprise or 12-digit personal ID). */
    public function vnTaxCode(): self
    {
        $this->vnFormat = VnTextFormat::TaxCode;

        return $this;
    }

    /** Validates and normalizes an enterprise-only Vietnamese tax code (10-digit or 13-digit branch). */
    public function vnEnterpriseTaxCode(): self
    {
        $this->vnFormat = VnTextFormat::EnterpriseTaxCode;

        return $this;
    }

    /** Validates and normalizes a 12-digit Vietnamese citizen ID (Căn cước / CCCD). */
    public function vnIdCard(): self
    {
        $this->vnFormat = VnTextFormat::Cccd;

        return $this;
    }

    /** Validates and normalizes a Vietnamese mobile phone number (`0xxxxxxxxx` by default). */
    public function vnPhone(): self
    {
        $this->vnFormat = VnTextFormat::Phone;

        return $this;
    }

    /** Validates and normalizes a Vietnamese mobile or fixed landline phone number. */
    public function vnPhoneWithLandline(): self
    {
        $this->vnFormat = VnTextFormat::PhoneWithLandline;

        return $this;
    }

    /** Stores validated phone numbers in international E.164 format (`+84...`); requires `vnPhone()` or `vnPhoneWithLandline()`. */
    public function vnPhoneE164(bool $e164 = true): self
    {
        $this->phoneE164 = $e164;

        return $this;
    }

    public function getInputType(): ?TextInputType
    {
        return $this->input;
    }

    public function getMaxLength(): ?int
    {
        return $this->maxLength;
    }

    public function isMono(): bool
    {
        return $this->mono;
    }

    public function getSuffix(): ?string
    {
        return $this->suffix;
    }

    public function getDefault(): ?string
    {
        return $this->default;
    }

    public function getVnFormat(): ?VnTextFormat
    {
        return $this->vnFormat;
    }

    public function isPhoneE164(): bool
    {
        return $this->phoneE164;
    }

    public function validate(): void
    {
        if (
            $this->phoneE164
            && $this->vnFormat !== VnTextFormat::Phone
            && $this->vnFormat !== VnTextFormat::PhoneWithLandline
        ) {
            throw new InvalidArgumentException(
                "text field `{$this->name}` uses ->vnPhoneE164() without ->vnPhone() or ->vnPhoneWithLandline(); add ->vnPhone() or remove ->vnPhoneE164().",
            );
        }
    }

    public function fieldValidationRules(): array
    {
        $rules = ['string'];
        if ($this->maxLength !== null) {
            $rules[] = 'max:'.$this->maxLength;
        }

        return $rules;
    }

    public function toSchema(): TextField
    {
        $this->validate();

        return new TextField(
            name: $this->name,
            label: $this->getLabel(),
            required: $this->required,
            disabled: $this->disabled,
            disabled_when: $this->disabledWhen?->toSchema(),
            visible_when: $this->visibleWhen?->toSchema(),
            hint: $this->optionalText($this->hint),
            placeholder: $this->optionalText($this->placeholder),
            span: $this->span,
            default: $this->default,
            input: $this->input,
            max_length: $this->maxLength,
            mono: $this->mono,
            suffix: $this->optionalText($this->suffix),
            vn_format: $this->vnFormat,
            phone_e164: $this->phoneE164,
            no_character_count: ! $this->characterCount,
            keep_on_create_another: $this->keepOnCreateAnother,
        );
    }
}
