<?php

declare(strict_types=1);

namespace Tinoleaf\Forms;

use InvalidArgumentException;
use Tinoleaf\Forms\Components\CheckboxList;
use Tinoleaf\Forms\Components\DatePicker;
use Tinoleaf\Forms\Components\DateTimePicker;
use Tinoleaf\Forms\Components\Field;
use Tinoleaf\Forms\Components\MoneyInput;
use Tinoleaf\Forms\Components\MultiSelect;
use Tinoleaf\Forms\Components\NumberInput;
use Tinoleaf\Forms\Components\Radio;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\TagsInput;
use Tinoleaf\Forms\Components\Textarea;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Components\Toggle;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Schema\VnTextFormat;
use Tinoleaf\Support\I18n;
use Tinoleaf\Support\Values;
use Tinoleaf\Support\VnRules;

/**
 * Validates one visible, unlocked non-repeater sub-field inside a `Repeater` item (`http-contract.md` §4,
 * matching `go/repeater_validate.go`).
 */
final class RepeaterValidator
{
    /**
     * @return array{value: mixed, keep: bool, error: ?string}
     */
    public static function validateSubField(
        Locale $locale,
        Field $subField,
        mixed $rawValue,
        bool $present,
    ): array {
        $required = $subField->isRequired();

        return match (true) {
            $subField instanceof TextInput => self::validateText(
                $locale,
                $required,
                $subField->getMaxLength(),
                $rawValue,
                $present,
                $subField->getLabel(),
                $subField->getVnFormat(),
                $subField->isPhoneE164(),
            ),
            $subField instanceof Textarea => self::validateText($locale, $required, $subField->getMaxLength(), $rawValue, $present),
            $subField instanceof Select,
            $subField instanceof Radio => self::validateChoice($locale, $required, $subField->getStaticChoices(), $rawValue, $present),
            $subField instanceof DatePicker => self::validateDate($locale, $required, $rawValue, $present),
            $subField instanceof DateTimePicker => self::validateDatetime($locale, $required, $rawValue, $present),
            $subField instanceof NumberInput => self::validateNumber($locale, $required, $subField->getMin(), $subField->getMax(), $rawValue, $present),
            $subField instanceof MoneyInput => self::validateMoney($locale, $required, $subField->getMin(), $subField->getMax(), $rawValue, $present),
            $subField instanceof Toggle => self::validateToggle($locale, $required, $rawValue, $present),
            $subField instanceof TagsInput => self::validateTags($locale, $required, $subField->getMaxItems(), $subField->getMaxTagLength(), $rawValue, $present),
            $subField instanceof CheckboxList,
            $subField instanceof MultiSelect => self::validateStringChoices($locale, $required, $subField->getStaticChoices(), $subField->getMaxItems(), $rawValue, $present),
            default => ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_expected_string', $locale)],
        };
    }

    /**
     * @return array{value: mixed, keep: bool, error: ?string}
     */
    private static function validateText(
        Locale $locale,
        bool $required,
        ?int $maxLength,
        mixed $rawValue,
        bool $present,
        string $label = '',
        ?VnTextFormat $vnFormat = null,
        bool $phoneE164 = false,
    ): array {
        if (! $present || $rawValue === null) {
            if ($required) {
                return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_required_field', $locale)];
            }

            return ['value' => null, 'keep' => $present, 'error' => null];
        }

        if (! is_string($rawValue)) {
            return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_expected_string', $locale)];
        }

        if ($vnFormat !== null) {
            if (mb_trim($rawValue) === '') {
                if ($required) {
                    return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_required_field', $locale)];
                }

                return ['value' => null, 'keep' => true, 'error' => null];
            }

            try {
                $rawValue = VnRules::normalize($vnFormat, $phoneE164, $rawValue);
            } catch (InvalidArgumentException) {
                return ['value' => null, 'keep' => false, 'error' => VnRules::errorMessage($locale, $vnFormat, $label)];
            }
        } elseif ($required && mb_trim($rawValue) === '') {
            return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_required_field', $locale)];
        }

        if ($maxLength !== null && $maxLength > 0 && mb_strlen($rawValue, 'UTF-8') > $maxLength) {
            return ['value' => null, 'keep' => false, 'error' => I18n::repeaterMaxLength($locale, $maxLength)];
        }

        return ['value' => $rawValue, 'keep' => true, 'error' => null];
    }

    /**
     * @param  list<string>  $choices
     * @return array{value: mixed, keep: bool, error: ?string}
     */
    private static function validateChoice(
        Locale $locale,
        bool $required,
        array $choices,
        mixed $rawValue,
        bool $present,
    ): array {
        if (! $present || $rawValue === null) {
            if ($required) {
                return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_required_field', $locale)];
            }

            return ['value' => null, 'keep' => $present, 'error' => null];
        }

        if (! is_string($rawValue)) {
            return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_expected_string', $locale)];
        }

        if (mb_trim($rawValue) === '') {
            if ($required) {
                return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_required_field', $locale)];
            }

            return ['value' => null, 'keep' => true, 'error' => null];
        }

        if ($choices !== [] && ! in_array($rawValue, $choices, true)) {
            return ['value' => null, 'keep' => false, 'error' => I18n::get('choice_not_allowed', $locale)];
        }

        return ['value' => $rawValue, 'keep' => true, 'error' => null];
    }

    /**
     * @return array{value: mixed, keep: bool, error: ?string}
     */
    private static function validateDate(
        Locale $locale,
        bool $required,
        mixed $rawValue,
        bool $present,
    ): array {
        if (! $present || $rawValue === null) {
            if ($required) {
                return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_required_field', $locale)];
            }

            return ['value' => null, 'keep' => $present, 'error' => null];
        }

        if (! is_string($rawValue)) {
            return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_expected_string', $locale)];
        }

        if (mb_trim($rawValue) === '') {
            if ($required) {
                return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_required_field', $locale)];
            }

            return ['value' => null, 'keep' => true, 'error' => null];
        }

        if (
            strlen($rawValue) !== 10
            || preg_match('/\A(\d{4})-(\d{2})-(\d{2})\z/', $rawValue, $m) !== 1
            || ! checkdate((int) $m[2], (int) $m[3], (int) $m[1])
        ) {
            return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_invalid_date', $locale)];
        }

        return ['value' => $rawValue, 'keep' => true, 'error' => null];
    }

    /**
     * @return array{value: mixed, keep: bool, error: ?string}
     */
    private static function validateDatetime(
        Locale $locale,
        bool $required,
        mixed $rawValue,
        bool $present,
    ): array {
        if (! $present || $rawValue === null) {
            if ($required) {
                return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_required_field', $locale)];
            }

            return ['value' => null, 'keep' => $present, 'error' => null];
        }

        if (! is_string($rawValue)) {
            return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_expected_string', $locale)];
        }

        if (mb_trim($rawValue) === '') {
            if ($required) {
                return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_required_field', $locale)];
            }

            return ['value' => null, 'keep' => true, 'error' => null];
        }

        if (! self::isValidRfc3339($rawValue)) {
            return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_invalid_datetime', $locale)];
        }

        return ['value' => $rawValue, 'keep' => true, 'error' => null];
    }

    /**
     * @return array{value: mixed, keep: bool, error: ?string}
     */
    private static function validateNumber(
        Locale $locale,
        bool $required,
        int|float|null $min,
        int|float|null $max,
        mixed $rawValue,
        bool $present,
    ): array {
        if (! $present || $rawValue === null) {
            if ($required) {
                return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_required_field', $locale)];
            }

            return ['value' => null, 'keep' => $present, 'error' => null];
        }

        if ((! is_int($rawValue) && ! is_float($rawValue)) || ! is_finite((float) $rawValue)) {
            return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_expected_number', $locale)];
        }

        if ($min !== null && $rawValue < $min) {
            return ['value' => null, 'keep' => false, 'error' => I18n::repeaterNumberMin($locale, $min)];
        }

        if ($max !== null && $rawValue > $max) {
            return ['value' => null, 'keep' => false, 'error' => I18n::repeaterNumberMax($locale, $max)];
        }

        return ['value' => $rawValue, 'keep' => true, 'error' => null];
    }

    /**
     * @return array{value: mixed, keep: bool, error: ?string}
     */
    private static function validateMoney(
        Locale $locale,
        bool $required,
        int $min,
        ?int $max,
        mixed $rawValue,
        bool $present,
    ): array {
        if (! $present || $rawValue === null) {
            if ($required) {
                return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_required_field', $locale)];
            }

            return ['value' => null, 'keep' => $present, 'error' => null];
        }

        if (! is_int($rawValue) && ! is_float($rawValue)) {
            return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_expected_number', $locale)];
        }

        if (is_float($rawValue)) {
            if (! is_finite($rawValue) || floor($rawValue) !== $rawValue || $rawValue < -Values::MAX_SAFE_INTEGER || $rawValue > Values::MAX_SAFE_INTEGER) {
                return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_expected_integer', $locale)];
            }
            $intVal = (int) $rawValue;
        } else {
            if ($rawValue < -Values::MAX_SAFE_INTEGER || $rawValue > Values::MAX_SAFE_INTEGER) {
                return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_expected_integer', $locale)];
            }
            $intVal = $rawValue;
        }

        if ($intVal < $min) {
            return ['value' => null, 'keep' => false, 'error' => I18n::repeaterNumberMin($locale, $min)];
        }

        if ($max !== null && $intVal > $max) {
            return ['value' => null, 'keep' => false, 'error' => I18n::repeaterNumberMax($locale, $max)];
        }

        return ['value' => $intVal, 'keep' => true, 'error' => null];
    }

    /**
     * @return array{value: mixed, keep: bool, error: ?string}
     */
    private static function validateToggle(
        Locale $locale,
        bool $required,
        mixed $rawValue,
        bool $present,
    ): array {
        if (! $present || $rawValue === null) {
            if ($required) {
                return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_required_field', $locale)];
            }

            return ['value' => null, 'keep' => $present, 'error' => null];
        }

        if (! is_bool($rawValue)) {
            return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_expected_bool', $locale)];
        }

        return ['value' => $rawValue, 'keep' => true, 'error' => null];
    }

    /**
     * @return array{value: mixed, keep: bool, error: ?string}
     */
    private static function validateTags(
        Locale $locale,
        bool $required,
        ?int $maxItems,
        ?int $maxTagLength,
        mixed $rawValue,
        bool $present,
    ): array {
        if (! $present) {
            if ($required) {
                return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_required_field', $locale)];
            }

            return ['value' => null, 'keep' => false, 'error' => null];
        }

        $tags = self::parseStrictStringArray($rawValue);
        if ($tags === null) {
            return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_expected_string_array', $locale)];
        }

        if ($required && $tags === []) {
            return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_required_field', $locale)];
        }

        $limit = Values::MAX_ARRAY_ITEMS;
        if ($maxItems !== null && $maxItems > 0 && $maxItems < $limit) {
            $limit = $maxItems;
        }
        if (count($tags) > $limit) {
            return ['value' => null, 'keep' => false, 'error' => I18n::repeaterMaxTags($locale, $limit)];
        }

        if ($maxTagLength !== null && $maxTagLength > 0) {
            foreach ($tags as $tag) {
                if (mb_strlen($tag, 'UTF-8') > $maxTagLength) {
                    return ['value' => null, 'keep' => false, 'error' => I18n::repeaterMaxTagLength($locale, $maxTagLength)];
                }
            }
        }

        return ['value' => $tags, 'keep' => true, 'error' => null];
    }

    /**
     * @param  list<string>  $choices
     * @return array{value: mixed, keep: bool, error: ?string}
     */
    private static function validateStringChoices(
        Locale $locale,
        bool $required,
        array $choices,
        ?int $maxItems,
        mixed $rawValue,
        bool $present,
    ): array {
        if (! $present) {
            if ($required) {
                return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_required_field', $locale)];
            }

            return ['value' => null, 'keep' => false, 'error' => null];
        }

        $vals = self::parseStrictStringArray($rawValue);
        if ($vals === null) {
            return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_expected_string_array', $locale)];
        }

        if ($required && $vals === []) {
            return ['value' => null, 'keep' => false, 'error' => I18n::get('repeater_required_field', $locale)];
        }

        $limit = Values::MAX_ARRAY_ITEMS;
        if ($maxItems !== null && $maxItems > 0 && $maxItems < $limit) {
            $limit = $maxItems;
        }
        if (count($vals) > $limit) {
            return ['value' => null, 'keep' => false, 'error' => I18n::repeaterMaxTags($locale, $limit)];
        }

        if ($choices !== []) {
            foreach ($vals as $val) {
                if (! in_array($val, $choices, true)) {
                    return ['value' => null, 'keep' => false, 'error' => I18n::get('choice_not_allowed', $locale)];
                }
            }
        }

        return ['value' => $vals, 'keep' => true, 'error' => null];
    }

    /**
     * @return list<string>|null
     */
    private static function parseStrictStringArray(mixed $rawValue): ?array
    {
        if (! is_array($rawValue) || ($rawValue !== [] && ! array_is_list($rawValue))) {
            return null;
        }

        $out = [];
        foreach ($rawValue as $elem) {
            if (! is_string($elem)) {
                return null;
            }
            $out[] = $elem;
        }

        return $out;
    }

    private static function isValidRfc3339(string $value): bool
    {
        if (
            preg_match(
                '/\A(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:[Zz]|[+-](\d{2}):(\d{2}))\z/',
                $value,
                $m,
            ) !== 1
        ) {
            return false;
        }

        if (! checkdate((int) $m[2], (int) $m[3], (int) $m[1])) {
            return false;
        }

        $hour = (int) $m[4];
        $min = (int) $m[5];
        $sec = (int) $m[6];
        if ($hour > 23 || $min > 59 || $sec > 59) {
            return false;
        }

        if (isset($m[7], $m[8]) && $m[7] !== '') {
            if ((int) $m[7] > 23 || (int) $m[8] > 59) {
                return false;
            }
        }

        return true;
    }
}
