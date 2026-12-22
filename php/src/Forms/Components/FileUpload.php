<?php

declare(strict_types=1);

namespace Tinoleaf\Forms\Components;

use InvalidArgumentException;
use Tinoleaf\Schema\FileUploadField;

/**
 * File or image upload form field backed by private staging endpoints.
 *
 * Refuses SVG, HTML, XML, JavaScript, PHP, shell and executable MIME types immediately.
 */
final class FileUpload extends Field
{
    public const string DEFAULT_DISK = 'local';

    public const int DEFAULT_MAX_KB = 5120;

    public const int MAX_KB = 20480;

    public const int MAX_FILES = 20;

    public const int MAX_IMAGE_SIDE = 8192;

    /** @var list<string> */
    public const array RASTER_IMAGE_TYPES = [
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/gif',
    ];

    /** @var array<string, string> */
    public const array ALLOWED_TYPES = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
        'image/gif' => 'gif',
        'application/pdf' => 'pdf',
        'application/zip' => 'zip',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document' => 'docx',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' => 'xlsx',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation' => 'pptx',
    ];

    /** @var list<string> */
    public const array REFUSED_TYPES = [
        'image/svg+xml',
        'text/html',
        'application/xhtml+xml',
        'text/javascript',
        'application/javascript',
        'text/xml',
        'application/xml',
        'application/x-httpd-php',
        'application/x-sh',
        'application/x-msdownload',
    ];

    private bool $image = false;

    private bool $multiple = false;

    private ?int $maxFiles = null;

    private int $maxKb = self::DEFAULT_MAX_KB;

    /** @var list<string> */
    private array $acceptedTypes = [];

    private string $disk = self::DEFAULT_DISK;

    private ?string $directory = null;

    private bool $constraintsHint = true;

    public static function make(string $name): self
    {
        return new self($name);
    }

    /** Returns the refusal reason for a disallowed MIME type, or null when allowed. */
    public static function refusedReason(string $mime): ?string
    {
        if (in_array($mime, self::REFUSED_TYPES, true)) {
            return "`{$mime}` can run script in the browser and is never accepted";
        }
        if (! array_key_exists($mime, self::ALLOWED_TYPES)) {
            return "`{$mime}` cannot be recognised from a file's first bytes; use one of ".implode(', ', array_keys(self::ALLOWED_TYPES));
        }

        return null;
    }

    /** Reports whether a storage folder stays inside its disk (lowercase letters, digits, -, _ and single /). */
    public static function isValidDirectory(string $directory): bool
    {
        return $directory !== '' && preg_match('/\A[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\z/', $directory) === 1;
    }

    public function image(bool $image = true): self
    {
        if ($image) {
            foreach ($this->acceptedTypes as $mime) {
                if (! in_array($mime, self::RASTER_IMAGE_TYPES, true)) {
                    throw new InvalidArgumentException(
                        "FileUpload `{$this->name}` is image() but accepts `{$mime}`; an image field takes only ".implode(', ', self::RASTER_IMAGE_TYPES).'.'
                    );
                }
            }
        }
        $this->image = $image;

        return $this;
    }

    public function multiple(bool $multiple = true): self
    {
        $this->multiple = $multiple;

        return $this;
    }

    public function maxFiles(int $n): self
    {
        if ($n < 1 || $n > self::MAX_FILES) {
            throw new InvalidArgumentException("FileUpload `{$this->name}` maxFiles({$n}) must be 1 to ".self::MAX_FILES.'.');
        }
        $this->maxFiles = $n;

        return $this;
    }

    public function maxKb(int $kb): self
    {
        if ($kb < 1 || $kb > self::MAX_KB) {
            throw new InvalidArgumentException("FileUpload `{$this->name}` maxKb({$kb}) must be 1 to ".self::MAX_KB.'.');
        }
        $this->maxKb = $kb;

        return $this;
    }

    public function acceptedTypes(string ...$mimes): self
    {
        foreach ($mimes as $mime) {
            $reason = self::refusedReason($mime);
            if ($reason !== null) {
                throw new InvalidArgumentException("FileUpload `{$this->name}` acceptedTypes: {$reason}.");
            }
            if ($this->image && ! in_array($mime, self::RASTER_IMAGE_TYPES, true)) {
                throw new InvalidArgumentException(
                    "FileUpload `{$this->name}` is image() but accepts `{$mime}`; an image field takes only ".implode(', ', self::RASTER_IMAGE_TYPES).'.'
                );
            }
            if (! in_array($mime, $this->acceptedTypes, true)) {
                $this->acceptedTypes[] = $mime;
            }
        }

        return $this;
    }

    public function disk(string $disk): self
    {
        if (trim($disk) === '') {
            throw new InvalidArgumentException("FileUpload `{$this->name}` disk(\"\") needs the name of a disk.");
        }
        $this->disk = $disk;

        return $this;
    }

    public function directory(string $dir): self
    {
        if (! self::isValidDirectory($dir)) {
            throw new InvalidArgumentException(
                "FileUpload `{$this->name}` directory(\"{$dir}\") must use lowercase letters, digits, `-`, `_` and single `/`, such as `products/covers`."
            );
        }
        $this->directory = $dir;

        return $this;
    }

    public function constraintsHint(bool $enabled = true): self
    {
        $this->constraintsHint = $enabled;

        return $this;
    }

    public function hasConstraintsHint(): bool
    {
        return $this->constraintsHint;
    }

    public function keepOnCreateAnother(bool $keep = true): static
    {
        throw new InvalidArgumentException("Field `{$this->name}` cannot use keep_on_create_another().");
    }

    public function isImage(): bool
    {
        return $this->image;
    }

    public function isMultiple(): bool
    {
        return $this->multiple;
    }

    public function getMaxFiles(): ?int
    {
        return $this->maxFiles;
    }

    public function getMaxKb(): int
    {
        return $this->maxKb;
    }

    /** @return list<string> */
    public function getAcceptedTypes(): array
    {
        if ($this->acceptedTypes === [] && $this->image) {
            return self::RASTER_IMAGE_TYPES;
        }

        return $this->acceptedTypes;
    }

    public function getDisk(): string
    {
        return $this->disk;
    }

    public function getDirectory(): ?string
    {
        return $this->directory;
    }

    public function resolveDirectory(string $resourceSlug): string
    {
        return $this->directory ?? "tinoleaf/{$resourceSlug}/{$this->name}";
    }

    public function validate(): void
    {
        if ($this->maxFiles !== null && ! $this->multiple) {
            throw new InvalidArgumentException("FileUpload `{$this->name}` has maxFiles without multiple(); add ->multiple().");
        }
        $types = $this->getAcceptedTypes();
        if ($types === []) {
            throw new InvalidArgumentException("FileUpload `{$this->name}` accepts no type; add ->image() or ->acceptedTypes(...).");
        }
        foreach ($types as $mime) {
            $reason = self::refusedReason($mime);
            if ($reason !== null) {
                throw new InvalidArgumentException("FileUpload `{$this->name}` acceptedTypes: {$reason}.");
            }
            if ($this->image && ! in_array($mime, self::RASTER_IMAGE_TYPES, true)) {
                throw new InvalidArgumentException(
                    "FileUpload `{$this->name}` is image() but accepts `{$mime}`; an image field takes only ".implode(', ', self::RASTER_IMAGE_TYPES).'.'
                );
            }
        }
    }

    public function toSchema(): FileUploadField
    {
        $this->validate();

        return new FileUploadField(
            name: $this->name,
            label: $this->getLabel(),
            max_kb: $this->maxKb,
            accept: $this->getAcceptedTypes(),
            required: $this->required,
            disabled: $this->disabled,
            disabled_when: $this->disabledWhen?->toSchema(),
            visible_when: $this->visibleWhen?->toSchema(),
            hint: $this->optionalText($this->hint),
            span: $this->span,
            image: $this->image,
            multiple: $this->multiple,
            max_files: $this->maxFiles,
            no_constraints_hint: ! $this->constraintsHint,
        );
    }
}
