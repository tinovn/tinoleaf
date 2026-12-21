<?php

declare(strict_types=1);

namespace Tinoleaf\Support;

use Symfony\Component\HttpFoundation\Response;
use Tinoleaf\Forms\Components\Field;
use Tinoleaf\Schema\Field as SchemaField;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Schema\ValidationError;

/**
 * Translates default English framework validation messages into Vietnamese using declared form or
 * action-dialog field labels while leaving custom rule messages and `Locale::En` untouched.
 */
final class ValidationText
{
    /**
     * Default English validation templates paired with Vietnamese translations, ordered from most
     * specific to most general (matching `go/validation_text.go`).
     *
     * @var list<array{0: string, 1: string}>
     */
    private const array TEMPLATES = [
        // 0 placeholders.
        ['The password is incorrect.', 'Mật khẩu không đúng.'],

        // 1 placeholder (or repeated :attribute).
        ['The :attribute field is required.', 'Nhập :attribute.'],
        ['The :attribute has already been taken.', ':Attribute đã có, hãy dùng giá trị khác.'],
        ['The selected :attribute is invalid.', 'Giá trị đã chọn của :attribute không hợp lệ.'],
        ['The :attribute field is invalid.', ':Attribute không hợp lệ.'],
        ['The :attribute field must be a string.', ':Attribute phải là chuỗi ký tự.'],
        ['The :attribute field must be a number.', ':Attribute phải là số.'],
        ['The :attribute field must be a finite number.', ':Attribute phải là số hữu hạn.'],
        ['The :attribute field must be an integer.', ':Attribute phải là số nguyên.'],
        ['The :attribute field must be true or false.', ':Attribute phải là đúng hoặc sai.'],
        ['The :attribute field must be an array.', ':Attribute phải là mảng.'],
        ['The :attribute field must be a list.', ':Attribute phải là danh sách.'],
        ['The :attribute field must be a single character.', ':Attribute phải là một ký tự duy nhất.'],
        ['The :attribute field must be a valid email address.', ':Attribute chưa đúng dạng email.'],
        ['The :attribute field must be a valid URL.', ':Attribute chưa đúng dạng URL.'],
        ['The :attribute field must be a valid date.', ':Attribute chưa đúng dạng ngày.'],
        ['The :attribute field must be a valid timezone.', ':Attribute chưa đúng dạng múi giờ.'],
        ['The :attribute field must be a valid hexadecimal color.', ':Attribute chưa đúng dạng mã màu thập lục phân.'],
        ['The :attribute field must be a valid IP address.', ':Attribute chưa đúng dạng địa chỉ IP.'],
        ['The :attribute field must be a valid IPv4 address.', ':Attribute chưa đúng dạng địa chỉ IPv4.'],
        ['The :attribute field must be a valid IPv6 address.', ':Attribute chưa đúng dạng địa chỉ IPv6.'],
        ['The :attribute field must be a valid MAC address.', ':Attribute chưa đúng dạng địa chỉ MAC.'],
        ['The :attribute field must be a valid JSON string.', ':Attribute phải là chuỗi JSON hợp lệ.'],
        ['The :attribute field must be a valid Base64 string.', ':Attribute phải là chuỗi Base64 hợp lệ.'],
        ['The :attribute field must be a valid UUID.', ':Attribute chưa đúng dạng UUID.'],
        ['The :attribute field must be a valid ULID.', ':Attribute chưa đúng dạng ULID.'],
        ['The :attribute field format is invalid.', ':Attribute chưa đúng định dạng.'],
        ['The :attribute field must only contain letters.', ':Attribute chỉ được chứa chữ cái.'],
        ['The :attribute field must only contain letters and numbers.', ':Attribute chỉ được chứa chữ cái và chữ số.'],
        ['The :attribute field must only contain letters, numbers, dashes, and underscores.', ':Attribute chỉ được chứa chữ cái, chữ số, dấu gạch ngang và dấu gạch dưới.'],
        ['The :attribute field must only contain single-byte alphanumeric characters and symbols.', ':Attribute chỉ được chứa ký tự chữ, số và ký hiệu ASCII một byte.'],
        ['The :attribute field must be lowercase.', ':Attribute phải là chữ thường.'],
        ['The :attribute field must be uppercase.', ':Attribute phải là chữ hoa.'],
        ['The :attribute field must be accepted.', 'Cần chấp nhận :attribute.'],
        ['The :attribute field must be declined.', 'Cần từ chối :attribute.'],
        ['The :attribute field must have a value.', ':Attribute không được để trống.'],
        ['The :attribute field must be present.', ':Attribute phải có trong dữ liệu gửi lên.'],
        ['The :attribute field must be missing.', ':Attribute không được có trong dữ liệu gửi lên.'],
        ['The :attribute field is prohibited.', ':Attribute không được phép nhập.'],
        ['The :attribute field confirmation does not match.', 'Xác nhận :attribute không khớp.'],
        ['The :attribute field has a duplicate value.', ':Attribute có giá trị bị trùng.'],
        ['The :attribute field is missing a required value.', ':Attribute đang thiếu giá trị bắt buộc.'],
        ['The :attribute field contains an unauthorized value.', ':Attribute chứa giá trị không có quyền dùng.'],
        ['The :attribute field must be a file.', ':Attribute phải là tệp.'],
        ['The :attribute field must be an image.', ':Attribute phải là ảnh.'],
        ['The :attribute field has invalid image dimensions.', ':Attribute có kích thước ảnh không hợp lệ.'],
        ['The :attribute failed to upload.', 'Tải lên :attribute thất bại.'],
        ['The :attribute field must be a date after or equal to today.', ':Attribute phải là ngày từ hôm nay trở đi.'],
        ['The :attribute field must be a date after today.', ':Attribute phải là ngày sau hôm nay.'],
        ['The :attribute field must be a date before or equal to today.', ':Attribute phải là ngày từ hôm nay trở về trước.'],
        ['The :attribute field must be a date before today.', ':Attribute phải là ngày trước hôm nay.'],
        ['The :attribute field must contain at least one letter.', ':Attribute cần có ít nhất một chữ cái.'],
        ['The :attribute field must contain at least one uppercase and one lowercase letter.', ':Attribute cần có ít nhất một chữ hoa và một chữ thường.'],
        ['The :attribute field must contain at least one number.', ':Attribute cần có ít nhất một chữ số.'],
        ['The :attribute field must contain at least one symbol.', ':Attribute cần có ít nhất một ký tự đặc biệt.'],
        ['The given :attribute has appeared in a data leak. Please choose a different :attribute.', ':Attribute này từng xuất hiện trong vụ lộ dữ liệu, hãy chọn :attribute khác.'],

        // Size, min, max, between, digits, decimal, multiple_of (specific before general).
        ['The :attribute field must be at least :min characters.', ':Attribute cần ít nhất :min ký tự.'],
        ['The :attribute field must be at least :min kilobytes.', ':Attribute cần có dung lượng ít nhất :min kilobyte.'],
        ['The :attribute field must be at least :min.', ':Attribute phải lớn hơn hoặc bằng :min.'],
        ['The :attribute field must have at least :min items.', ':Attribute cần ít nhất :min mục.'],
        ['The :attribute field must have at least :min digits.', ':Attribute cần ít nhất :min chữ số.'],
        ['The :attribute field must not be greater than :max characters.', ':Attribute dài tối đa :max ký tự.'],
        ['The :attribute field must not be greater than :max kilobytes.', ':Attribute có dung lượng tối đa :max kilobyte.'],
        ['The :attribute field must not be greater than :max bytes.', ':Attribute dài tối đa :max byte.'],
        ['The :attribute field must not be greater than :max.', ':Attribute không được lớn hơn :max.'],
        ['The :attribute field must not have more than :max digits.', ':Attribute có tối đa :max chữ số.'],
        ['The :attribute field must not have more than :max items.', ':Attribute có tối đa :max mục.'],
        ['The :attribute field must be between :min and :max characters.', ':Attribute phải dài từ :min đến :max ký tự.'],
        ['The :attribute field must be between :min and :max kilobytes.', ':Attribute phải có dung lượng từ :min đến :max kilobyte.'],
        ['The :attribute field must be between :min and :max digits.', ':Attribute phải có từ :min đến :max chữ số.'],
        ['The :attribute field must be between :min and :max.', ':Attribute phải nằm trong khoảng từ :min đến :max.'],
        ['The :attribute field must have between :min and :max items.', ':Attribute phải có từ :min đến :max mục.'],
        ['The :attribute field must be :digits digits.', ':Attribute phải có đúng :digits chữ số.'],
        ['The :attribute field must be :size characters.', ':Attribute phải có đúng :size ký tự.'],
        ['The :attribute field must be :size kilobytes.', ':Attribute phải có dung lượng đúng :size kilobyte.'],
        ['The :attribute field must contain :size items.', ':Attribute phải có đúng :size mục.'],
        ['The :attribute field must be :size.', ':Attribute phải bằng :size.'],
        ['The :attribute field must have :decimal decimal places.', ':Attribute phải có :decimal chữ số thập phân.'],
        ['The :attribute field must be a multiple of :value.', ':Attribute phải là bội số của :value.'],

        // Comparisons (gt, gte, lt, lte, date_format, same, different).
        ['The :attribute field must be greater than or equal to :value characters.', ':Attribute phải có từ :value ký tự trở lên.'],
        ['The :attribute field must be greater than or equal to :value kilobytes.', ':Attribute phải có dung lượng từ :value kilobyte trở lên.'],
        ['The :attribute field must be greater than or equal to :value.', ':Attribute phải lớn hơn hoặc bằng :value.'],
        ['The :attribute field must be greater than :value characters.', ':Attribute phải dài hơn :value ký tự.'],
        ['The :attribute field must be greater than :value kilobytes.', ':Attribute phải có dung lượng lớn hơn :value kilobyte.'],
        ['The :attribute field must be greater than :value.', ':Attribute phải lớn hơn :value.'],
        ['The :attribute field must have more than :value items.', ':Attribute phải có nhiều hơn :value mục.'],
        ['The :attribute field must have :value items or more.', ':Attribute phải có từ :value mục trở lên.'],
        ['The :attribute field must be less than or equal to :value characters.', ':Attribute dài tối đa :value ký tự.'],
        ['The :attribute field must be less than or equal to :value kilobytes.', ':Attribute có dung lượng tối đa :value kilobyte.'],
        ['The :attribute field must be less than or equal to :value.', ':Attribute phải nhỏ hơn hoặc bằng :value.'],
        ['The :attribute field must be less than :value characters.', ':Attribute phải ngắn hơn :value ký tự.'],
        ['The :attribute field must be less than :value kilobytes.', ':Attribute phải có dung lượng nhỏ hơn :value kilobyte.'],
        ['The :attribute field must be less than :value.', ':Attribute phải nhỏ hơn :value.'],
        ['The :attribute field must have less than :value items.', ':Attribute phải có ít hơn :value mục.'],
        ['The :attribute field must match the format :format.', ':Attribute phải đúng định dạng :format.'],
        ['The :attribute field must match :other.', ':Attribute phải khớp với :other.'],
        ['The :attribute field and :other must be different.', ':Attribute và :other phải khác nhau.'],

        // Dates (with :date).
        ['The :attribute field must be a date after or equal to :date.', ':Attribute phải là ngày bằng hoặc sau :date.'],
        ['The :attribute field must be a date after :date.', ':Attribute phải là ngày sau :date.'],
        ['The :attribute field must be a date before or equal to :date.', ':Attribute phải là ngày bằng hoặc trước :date.'],
        ['The :attribute field must be a date before :date.', ':Attribute phải là ngày trước :date.'],
        ['The :attribute field must be a date equal to :date.', ':Attribute phải là ngày :date.'],

        // Text, keys, collections, files, encoding.
        ['The :attribute field must start with one of the following: :values.', ':Attribute phải bắt đầu bằng một trong các giá trị: :values.'],
        ['The :attribute field must end with one of the following: :values.', ':Attribute phải kết thúc bằng một trong các giá trị: :values.'],
        ['The :attribute field must not start with one of the following: :values.', ':Attribute không được bắt đầu bằng một trong các giá trị: :values.'],
        ['The :attribute field must not end with one of the following: :values.', ':Attribute không được kết thúc bằng một trong các giá trị: :values.'],
        ['The :attribute field must not contain any of the following: :values.', ':Attribute không được chứa bất kỳ giá trị nào sau đây: :values.'],
        ['The :attribute field must only contain the following keys: :values.', ':Attribute chỉ được chứa các khoá: :values.'],
        ['The :attribute field must contain entries for: :values.', ':Attribute phải có đủ các khoá: :values.'],
        ['The :attribute field must contain at least one of the following keys: :values.', ':Attribute phải có ít nhất một trong các khoá: :values.'],
        ['The :attribute field must exist in :other.', ':Attribute phải tồn tại trong :other.'],
        ['The :attribute field must be a file of type: :values.', ':Attribute phải là tệp thuộc loại: :values.'],
        ['The :attribute field must have one of the following extensions: :values.', ':Attribute phải có phần mở rộng thuộc: :values.'],
        ['The :attribute field must be encoded in :encoding.', ':Attribute phải được mã hoá theo chuẩn :encoding.'],

        // Conditional presence / required / prohibited / accepted / declined (specific before :other is :value).
        ['The :attribute field is required when :values is not present.', 'Nhập :attribute khi không có :values.'],
        ['The :attribute field is required when none of :values are present.', 'Nhập :attribute khi không có bất kỳ mục nào trong :values.'],
        ['The :attribute field is required when :other is accepted.', 'Nhập :attribute khi :other được chấp nhận.'],
        ['The :attribute field is required when :other is declined.', 'Nhập :attribute khi :other bị từ chối.'],
        ['The :attribute field is required when :values are present.', 'Nhập :attribute khi có đủ :values.'],
        ['The :attribute field is required when :values is present.', 'Nhập :attribute khi có :values.'],
        ['The :attribute field is required unless :other is in :values.', 'Nhập :attribute trừ khi :other thuộc :values.'],
        ['The :attribute field is required when :other is :value.', 'Nhập :attribute khi :other là :value.'],
        ['The :attribute field is prohibited when :other is accepted.', ':Attribute không được phép nhập khi :other được chấp nhận.'],
        ['The :attribute field is prohibited when :other is declined.', ':Attribute không được phép nhập khi :other bị từ chối.'],
        ['The :attribute field is prohibited unless :other is in :values.', ':Attribute không được phép nhập trừ khi :other thuộc :values.'],
        ['The :attribute field is prohibited when :other is :value.', ':Attribute không được phép nhập khi :other là :value.'],
        ['The :attribute field prohibits :other from being present.', ':Attribute không cho phép gửi kèm :other.'],
        ['The :attribute field must be accepted when :other is :value.', 'Cần chấp nhận :attribute khi :other là :value.'],
        ['The :attribute field must be declined when :other is :value.', 'Cần từ chối :attribute khi :other là :value.'],
        ['The :attribute field must be present when :values are present.', ':Attribute phải có trong dữ liệu gửi lên khi có đủ :values.'],
        ['The :attribute field must be present when :values is present.', ':Attribute phải có trong dữ liệu gửi lên khi có :values.'],
        ['The :attribute field must be present unless :other is :value.', ':Attribute phải có trong dữ liệu gửi lên trừ khi :other là :value.'],
        ['The :attribute field must be present when :other is :value.', ':Attribute phải có trong dữ liệu gửi lên khi :other là :value.'],
        ['The :attribute field must be missing when :values are present.', ':Attribute không được có trong dữ liệu gửi lên khi có đủ :values.'],
        ['The :attribute field must be missing when :values is present.', ':Attribute không được có trong dữ liệu gửi lên khi có :values.'],
        ['The :attribute field must be missing unless :other is :value.', ':Attribute không được có trong dữ liệu gửi lên trừ khi :other là :value.'],
        ['The :attribute field must be missing when :other is :value.', ':Attribute không được có trong dữ liệu gửi lên khi :other là :value.'],
    ];

    /**
     * Translates a single framework default validation message into `$locale`.
     * Custom rule messages and `Locale::En` pass through unchanged.
     */
    public static function message(Locale $locale, string $label, string $text): string
    {
        if ($locale === Locale::En) {
            return $text;
        }

        $trimmedLabel = mb_trim($label);
        foreach (self::TEMPLATES as [$en, $vi]) {
            $captures = self::matchTemplate($en, $text);
            if ($captures !== null) {
                return self::renderVietnamese($vi, $trimmedLabel, $captures);
            }
        }

        return $text;
    }

    /**
     * Builds a `name => label` lookup map from declared form or action-dialog fields.
     *
     * @param  iterable<object>  $fields
     * @return array<string, string>
     */
    public static function fieldLabels(iterable $fields): array
    {
        $labels = [];
        foreach ($fields as $field) {
            if ($field instanceof Field) {
                $lbl = $field->getLabel();
                if ($lbl !== '') {
                    $labels[$field->getName()] = $lbl;
                }

                continue;
            }

            if ($field instanceof SchemaField || method_exists($field, 'toSchema')) {
                $node = $field instanceof SchemaField ? $field : $field->toSchema();
                if (is_object($node)) {
                    $vars = get_object_vars($node);
                    $name = isset($vars['name']) && is_string($vars['name']) ? $vars['name'] : '';
                    $lbl = isset($vars['label']) && is_string($vars['label']) ? $vars['label'] : '';
                    if ($name !== '' && $lbl !== '') {
                        $labels[$name] = $lbl;
                    }
                }
            }
        }

        return $labels;
    }

    /**
     * Resolves the display label for an error key: exact match, `data.<field>` when `$stripDataPrefix`
     * is enabled (for action dialogs), then the root segment before the first `.`.
     *
     * @param  array<string, string>  $labels
     */
    public static function lookupLabel(array $labels, string $key, bool $stripDataPrefix = false): string
    {
        if ($labels === []) {
            return '';
        }
        if (isset($labels[$key])) {
            return $labels[$key];
        }

        if ($stripDataPrefix && str_starts_with($key, 'data.')) {
            $inner = substr($key, 5);
            if (isset($labels[$inner])) {
                return $labels[$inner];
            }
            $dotPos = strpos($inner, '.');
            if ($dotPos !== false) {
                $innerRoot = substr($inner, 0, $dotPos);
                if (isset($labels[$innerRoot])) {
                    return $labels[$innerRoot];
                }
            }
        }

        $dotPos = strpos($key, '.');
        if ($dotPos !== false) {
            $root = substr($key, 0, $dotPos);

            return $labels[$root] ?? '';
        }

        return '';
    }

    /**
     * Translates an error bag (`field => list<string>`) into `$locale`.
     *
     * @param  array<string, array<int, string>|string>  $errors
     * @param  array<string, string>  $labels
     * @return array<string, list<string>>
     */
    public static function translateErrors(
        Locale $locale,
        array $errors,
        array $labels = [],
        bool $stripDataPrefix = false,
    ): array {
        $out = [];
        foreach ($errors as $field => $messages) {
            $list = is_array($messages) ? array_values($messages) : [$messages];
            if ($list === []) {
                continue;
            }
            if ($locale === Locale::En) {
                $out[(string) $field] = array_map(strval(...), $list);

                continue;
            }

            $label = self::lookupLabel($labels, (string) $field, $stripDataPrefix);
            $translated = [];
            foreach ($list as $msg) {
                $translated[] = self::message($locale, $label, (string) $msg);
            }
            $out[(string) $field] = $translated;
        }

        return $out;
    }

    /**
     * Summarizes a translated error bag into the top-level `ValidationError.message` string.
     *
     * @param  array<string, list<string>>  $errors
     */
    public static function summarize(array $errors): string
    {
        $first = null;
        $total = 0;
        foreach ($errors as $messages) {
            foreach ($messages as $msg) {
                if ($first === null) {
                    $first = $msg;
                }
                $total++;
            }
        }

        if ($first === null) {
            return 'The given data was invalid.';
        }
        if ($total === 1) {
            return $first;
        }
        $more = $total - 1;

        return $more === 1
            ? "{$first} (and 1 more error)"
            : sprintf('%s (and %d more errors)', $first, $more);
    }

    /**
     * Builds a `$defs/ValidationError` DTO from raw errors.
     *
     * @param  array<string, array<int, string>|string>  $errors
     * @param  array<string, string>  $labels
     */
    public static function validationError(
        Locale $locale,
        array $errors,
        array $labels = [],
        bool $stripDataPrefix = false,
    ): ValidationError {
        $translated = self::translateErrors($locale, $errors, $labels, $stripDataPrefix);

        return new ValidationError(
            message: self::summarize($translated),
            errors: $translated,
        );
    }

    /**
     * Builds a `422` JSON HTTP response encoded through `Tinoleaf\Schema\Json::encode`.
     *
     * @param  array<string, array<int, string>|string>  $errors
     * @param  array<string, string>  $labels
     */
    public static function response(
        Locale $locale,
        array $errors,
        array $labels = [],
        bool $stripDataPrefix = false,
    ): Response {
        $dto = self::validationError($locale, $errors, $labels, $stripDataPrefix);

        return new Response(
            Json::encode($dto),
            422,
            ['Content-Type' => 'application/json'],
        );
    }

    /**
     * Builds an identity `attribute => attribute` map for `Validator::make` so Laravel preserves raw
     * attribute names (`sku`, `data.reason`, `options.0`) instead of replacing underscores with spaces.
     *
     * @param  array<string, mixed>  $data
     * @param  array<string, mixed>  $rules
     * @return array<string, string>
     */
    public static function identityAttributes(array $data, array $rules): array
    {
        $attrs = [];
        foreach (array_keys($rules) as $ruleKey) {
            if (! str_contains($ruleKey, '*')) {
                $attrs[$ruleKey] = $ruleKey;
            }
        }
        self::collectDataKeys($data, '', $attrs);

        return $attrs;
    }

    /**
     * @param  array<string, mixed>  $data
     * @param  array<string, string>  $attrs
     */
    private static function collectDataKeys(array $data, string $prefix, array &$attrs): void
    {
        foreach ($data as $k => $v) {
            $path = $prefix === '' ? (string) $k : $prefix.'.'.$k;
            $attrs[$path] = $path;
            if (is_array($v)) {
                self::collectDataKeys($v, $path, $attrs);
            }
        }
    }

    /**
     * @return list<array{name: string, value: string}>|null
     */
    private static function matchTemplate(string $template, string $text): ?array
    {
        [$literals, $names] = self::splitTemplate($template);
        $count = count($names);
        if ($count === 0) {
            return $text === $literals[0] ? [] : null;
        }

        $prefix = $literals[0];
        $suffix = $literals[$count];
        if (! str_starts_with($text, $prefix)) {
            return null;
        }

        $rest = substr($text, strlen($prefix));
        if ($suffix !== '') {
            if (! str_ends_with($rest, $suffix)) {
                return null;
            }
            $inner = substr($rest, 0, strlen($rest) - strlen($suffix));
        } else {
            $inner = $rest;
        }

        if ($inner === '') {
            return null;
        }

        $captures = [];
        $pos = 0;
        $innerLen = strlen($inner);

        for ($i = 1; $i < $count; $i++) {
            if ($pos >= $innerLen) {
                return null;
            }
            $firstChar = mb_substr(substr($inner, $pos), 0, 1, 'UTF-8');
            if ($firstChar === '') {
                return null;
            }
            $searchFrom = $pos + strlen($firstChar);
            $foundAt = strpos($inner, $literals[$i], $searchFrom);
            if ($foundAt === false) {
                return null;
            }
            $captures[] = [
                'name' => $names[$i - 1],
                'value' => substr($inner, $pos, $foundAt - $pos),
            ];
            $pos = $foundAt + strlen($literals[$i]);
        }

        if ($pos >= $innerLen) {
            return null;
        }

        $captures[] = [
            'name' => $names[$count - 1],
            'value' => substr($inner, $pos),
        ];

        $seen = [];
        foreach ($captures as $cap) {
            $capName = $cap['name'];
            $capValue = $cap['value'];
            if (isset($seen[$capName]) && $seen[$capName] !== $capValue) {
                return null;
            }
            $seen[$capName] = $capValue;

            if (! self::captureFitsPlaceholder($template, $capName, $capValue)) {
                return null;
            }
        }

        return $captures;
    }

    /**
     * @return array{0: list<string>, 1: list<string>}
     */
    private static function splitTemplate(string $template): array
    {
        $literals = [];
        $names = [];
        $litStart = 0;
        $len = strlen($template);
        $i = 0;

        while ($i < $len) {
            if ($template[$i] === ':') {
                $end = $i + 1;
                while ($end < $len && self::isAsciiIdent($template[$end])) {
                    $end++;
                }
                if ($end > $i + 1) {
                    $literals[] = substr($template, $litStart, $i - $litStart);
                    $names[] = substr($template, $i + 1, $end - ($i + 1));
                    $litStart = $end;
                    $i = $end;

                    continue;
                }
            }
            $i++;
        }

        $literals[] = substr($template, $litStart);

        return [$literals, $names];
    }

    private static function isAsciiIdent(string $ch): bool
    {
        $ord = ord($ch);

        return ($ord >= 97 && $ord <= 122) || ($ord >= 65 && $ord <= 90) || $ch === '_';
    }

    private static function captureFitsPlaceholder(string $template, string $name, string $value): bool
    {
        return match ($name) {
            'digits' => preg_match('/\A[0-9]+\z/', $value) === 1,
            'decimal' => preg_match('/\A[0-9]+(?:-[0-9]+)?\z/', $value) === 1,
            'size' => self::isNumberText($value),
            'min', 'max' => $template === 'The :attribute field must not have more than :max items.'
                || self::isNumberText($value),
            'value' => $template !== 'The :attribute field must be a multiple of :value.'
                || self::isNumberText($value),
            default => true,
        };
    }

    private static function isNumberText(string $s): bool
    {
        if ($s === '') {
            return false;
        }
        if ($s[0] === '+' || $s[0] === '-') {
            $s = substr($s, 1);
        }

        $mantissa = $s;
        $hasExp = false;
        $exp = '';
        $expPos = strcspn($s, 'eE');
        if ($expPos < strlen($s)) {
            $mantissa = substr($s, 0, $expPos);
            $exp = substr($s, $expPos + 1);
            $hasExp = true;
        }

        $dotPos = strpos($mantissa, '.');
        if ($dotPos !== false) {
            $integer = substr($mantissa, 0, $dotPos);
            $fraction = substr($mantissa, $dotPos + 1);
            $hasDot = true;
        } else {
            $integer = $mantissa;
            $fraction = '';
            $hasDot = false;
        }

        if (
            ($integer === '' && $fraction === '')
            || ($integer !== '' && preg_match('/\A[0-9]+\z/', $integer) !== 1)
            || ($hasDot && $fraction !== '' && preg_match('/\A[0-9]+\z/', $fraction) !== 1)
        ) {
            return false;
        }

        if ($hasExp) {
            if ($exp !== '' && ($exp[0] === '+' || $exp[0] === '-')) {
                $exp = substr($exp, 1);
            }
            if (preg_match('/\A[0-9]+\z/', $exp) !== 1) {
                return false;
            }
        }

        return true;
    }

    /**
     * Substitutes placeholders in `$vi` in one left-to-right pass so captured values are never re-scanned.
     *
     * @param  list<array{name: string, value: string}>  $captures
     */
    private static function renderVietnamese(string $vi, string $label, array $captures): string
    {
        $captureMap = [];
        foreach ($captures as $cap) {
            if (! isset($captureMap[$cap['name']])) {
                $captureMap[$cap['name']] = $cap['value'];
            }
        }

        $out = '';
        $rest = $vi;
        while (true) {
            $colon = strpos($rest, ':');
            if ($colon === false) {
                return $out.$rest;
            }

            $out .= substr($rest, 0, $colon);
            $rest = substr($rest, $colon + 1);
            $end = 0;
            $restLen = strlen($rest);
            while ($end < $restLen && self::isAsciiIdent($rest[$end])) {
                $end++;
            }

            $name = substr($rest, 0, $end);
            if ($name === 'Attribute') {
                $attr = $label !== '' ? $label : ($captureMap['attribute'] ?? '');
                $out .= self::upperFirstRune($attr);
            } elseif ($name === 'attribute') {
                $attr = $label !== '' ? $label : ($captureMap['attribute'] ?? '');
                $out .= self::lowerFirstUnlessAcronym($attr);
            } elseif (array_key_exists($name, $captureMap)) {
                $out .= $captureMap[$name];
            } else {
                $out .= ':'.$name;
            }

            $rest = substr($rest, $end);
        }
    }

    private static function upperFirstRune(string $s): string
    {
        if ($s === '') {
            return '';
        }
        $first = mb_substr($s, 0, 1, 'UTF-8');

        return mb_strtoupper($first, 'UTF-8').mb_substr($s, 1, null, 'UTF-8');
    }

    private static function lowerFirstUnlessAcronym(string $s): string
    {
        if (mb_strlen($s, 'UTF-8') < 2) {
            return $s;
        }
        $first = mb_substr($s, 0, 1, 'UTF-8');
        $second = mb_substr($s, 1, 1, 'UTF-8');

        if (preg_match('/^\p{Lu}$/u', $first) === 1 && preg_match('/^\p{Ll}$/u', $second) === 1) {
            return mb_strtolower($first, 'UTF-8').mb_substr($s, 1, null, 'UTF-8');
        }

        return $s;
    }
}
