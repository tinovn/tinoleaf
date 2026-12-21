<?php

declare(strict_types=1);

namespace Tinoleaf\Tables\Filters;

use InvalidArgumentException;
use Tinoleaf\Check\PanelChecker;
use Tinoleaf\Console\Support\Lang;
use Tinoleaf\Console\Support\SensitiveFields;
use Tinoleaf\Console\Support\SensitiveReason;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\DateFormat;
use Tinoleaf\Schema\FilterFieldKind;
use Tinoleaf\Schema\FilterFieldSpec;
use Tinoleaf\Support\BelongsToSpec;
use Tinoleaf\Support\Label;

/**
 * Builder for an explicit field in `Table::advancedFilters()` / `Table::advancedFilterField()` (`schema/v1` `1.15`).
 */
final class AdvancedFilterField
{
    private ?string $label = null;

    private ?string $currency = null;

    /** @var list<Choice> */
    private array $options = [];

    private ?BelongsToSpec $relationship = null;

    private ?DateFormat $temporalFormat = null;

    private function __construct(
        private readonly string $column,
        private readonly FilterFieldKind $kind,
    ) {
        if (trim($column) === '') {
            throw new InvalidArgumentException('Tinoleaf advanced filter column name cannot be empty.');
        }
    }

    public static function text(string $column): self
    {
        return new self($column, FilterFieldKind::Text);
    }

    public static function belongsTo(string $foreignKey, string $targetModelOrRelation, string $titleColumn = 'name'): self
    {
        if (trim($targetModelOrRelation) === '' || trim($titleColumn) === '') {
            throw new InvalidArgumentException('Tinoleaf belongsTo advanced filter target and titleColumn cannot be empty.');
        }

        $self = new self($foreignKey, FilterFieldKind::Text);
        $self->relationship = new BelongsToSpec($targetModelOrRelation, $titleColumn);

        return $self;
    }

    public static function number(string $column): self
    {
        return new self($column, FilterFieldKind::Number);
    }

    public static function money(string $column, string $currency = 'VND'): self
    {
        $self = new self($column, FilterFieldKind::Money);
        $self->currency = $currency;

        return $self;
    }

    public static function date(string $column): self
    {
        return new self($column, FilterFieldKind::Date);
    }

    public static function select(string $column): self
    {
        return new self($column, FilterFieldKind::Select);
    }

    public static function boolean(string $column): self
    {
        return new self($column, FilterFieldKind::Boolean);
    }

    public function label(string $label): self
    {
        $this->label = $label;

        return $this;
    }

    public function currency(string $currency): self
    {
        if ($this->kind === FilterFieldKind::Money) {
            $this->currency = $currency;
        }

        return $this;
    }

    public function option(string $value, string $label): self
    {
        if ($this->kind === FilterFieldKind::Select) {
            $this->options[] = new Choice(value: $value, label: $label);
        }

        return $this;
    }

    /**
     * @param  array<int|string, Choice|string>  $choices
     */
    public function options(array $choices): self
    {
        if ($this->kind !== FilterFieldKind::Select) {
            return $this;
        }

        $this->options = [];
        foreach ($choices as $value => $choice) {
            if ($choice instanceof Choice) {
                $this->options[] = $choice;

                continue;
            }
            $this->options[] = new Choice(value: (string) $value, label: $choice);
        }

        return $this;
    }

    /** Marks a `date()` filter field as a pure calendar `DATE` (`YYYY-MM-DD`). */
    public function pureDate(): self
    {
        if ($this->kind === FilterFieldKind::Date) {
            $this->temporalFormat = DateFormat::Date;
        }

        return $this;
    }

    /** Marks a `date()` filter field as a `DATETIME`/`TIMESTAMP` evaluated in `panel.timezone`. */
    public function datetime(): self
    {
        if ($this->kind === FilterFieldKind::Date) {
            $this->temporalFormat = DateFormat::Datetime;
        }

        return $this;
    }

    public function getColumn(): string
    {
        return $this->column;
    }

    public function getName(): string
    {
        return $this->column;
    }

    public function getKind(): FilterFieldKind
    {
        return $this->kind;
    }

    public function getLabel(): string
    {
        return $this->label ?? Label::fromColumn($this->column);
    }

    public function getCurrency(): ?string
    {
        return $this->currency;
    }

    /** @return list<Choice> */
    public function getOptions(): array
    {
        return $this->options;
    }

    public function getRelationship(): ?BelongsToSpec
    {
        return $this->relationship;
    }

    public function getTemporalFormat(): ?DateFormat
    {
        return $this->temporalFormat;
    }

    public function validate(string $where = ''): void
    {
        $prefix = $where !== '' ? "{$where}: " : '';
        if (! PanelChecker::isPlainIdentifier($this->column)) {
            throw new InvalidArgumentException(
                sprintf('%sadvanced filter `%s` must use a plain identifier (letters, digits, `_`).', $prefix, $this->column),
            );
        }
        if (trim($this->getLabel()) === '') {
            throw new InvalidArgumentException(
                sprintf('%sadvanced filter `%s` label cannot be empty.', $prefix, $this->column),
            );
        }
        if ($this->column === 'deleted_at') {
            throw new InvalidArgumentException(
                sprintf('%sadvanced filter `deleted_at` cannot target `deleted_at`; use `?trashed=` instead.', $prefix),
            );
        }
        $reason = SensitiveFields::forbiddenInGlobalSearch($this->column);
        if ($reason !== SensitiveReason::None) {
            throw new InvalidArgumentException(
                sprintf(
                    '%ssensitive column `%s` (%s) cannot be exposed in `advanced_filters`.',
                    $prefix,
                    $this->column,
                    $reason->text(Lang::En),
                ),
            );
        }
        if ($this->relationship !== null && ! PanelChecker::isPlainIdentifier($this->relationship->titleColumn)) {
            throw new InvalidArgumentException(
                sprintf(
                    '%sadvanced filter `%s` relationship title `%s` must use a plain identifier.',
                    $prefix,
                    $this->column,
                    $this->relationship->titleColumn,
                ),
            );
        }
        if ($this->kind === FilterFieldKind::Select) {
            if ($this->options === []) {
                throw new InvalidArgumentException(
                    sprintf('%sselect advanced filter `%s` needs at least one option via ->options(..).', $prefix, $this->column),
                );
            }
            $seen = [];
            foreach ($this->options as $opt) {
                if (trim($opt->label) === '') {
                    throw new InvalidArgumentException(
                        sprintf('%sselect advanced filter `%s` option `%s` cannot have an empty label.', $prefix, $this->column, $opt->value),
                    );
                }
                if (isset($seen[$opt->value])) {
                    throw new InvalidArgumentException(
                        sprintf('%sselect advanced filter `%s` has duplicate option value `%s`.', $prefix, $this->column, $opt->value),
                    );
                }
                $seen[$opt->value] = true;
            }
        }
        if ($this->kind === FilterFieldKind::Money && $this->currency !== null && preg_match('/\A[A-Z]{3}\z/', $this->currency) !== 1) {
            throw new InvalidArgumentException(
                sprintf(
                    '%smoney advanced filter `%s` currency `%s` must be a 3-letter uppercase ISO 4217 code such as `VND`.',
                    $prefix,
                    $this->column,
                    $this->currency,
                ),
            );
        }
    }

    public function toSchema(): FilterFieldSpec
    {
        return new FilterFieldSpec(
            name: $this->column,
            label: $this->getLabel(),
            kind: $this->kind,
            currency: $this->kind === FilterFieldKind::Money ? $this->currency : null,
            options: $this->kind === FilterFieldKind::Select ? $this->options : [],
        );
    }
}
